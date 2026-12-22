import {
  endSpan,
  prismaMessage,
  safely,
  spanContext,
  startSpan,
  type ActiveSpan,
} from "./context.ts";
import { sourceFromStack } from "./stack.ts";

/** What Prisma passes to a `$allOperations` query hook. */
type QueryParams = {
  model: string;
  operation: string;
  args: unknown;
  query: (args: unknown) => Promise<unknown>;
};

/**
 * The only part of a Prisma client the SDK needs. Prisma 7 generates a client type per app, so
 * there is no single type to depend on.
 */
export type PrismaClientLike = { $extends(extension: never): unknown };

/**
 * Returns a Prisma client whose queries are recorded as `database` spans. Only the model and
 * operation are stored, never the arguments, which hold user data. Errors are rethrown unchanged.
 *
 * @example export const prisma = instrumentPrisma(new PrismaClient({ adapter }));
 */
export function instrumentPrisma<T extends PrismaClientLike>(client: T): T {
  const extension = {
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }: QueryParams) {
          let active: ActiveSpan | undefined;
          try {
            // The current request or function span (from AsyncLocalStorage) becomes the parent.
            active = startSpan(`${model}.${operation}`, "database", spanContext.getStore());
          } catch {
            active = undefined;
          }
          // Capture failed: run the query untraced rather than break the app.
          if (!active) return query(args);
          const running = active;
          // Only the model and operation: `args` holds user data (emails, passwords), so it's never
          // kept.
          const attributes = { model, operation };

          let result: unknown;
          try {
            result = await query(args);
          } catch (err) {
            safely(() =>
              endSpan(running, {
                status: "error",
                errorMessage: prismaMessage(err),
                source: err instanceof Error ? sourceFromStack(err.stack) : undefined,
                attributes,
              }),
            );
            // Rethrown unchanged, so the app can still handle it (P2002 becomes a 409).
            throw err;
          }
          safely(() => endSpan(running, { status: "ok", attributes }));
          return result;
        },
      },
    },
  };
  // Called as a method so Prisma's `$extends` keeps its `this`.
  return (client as unknown as { $extends(ext: typeof extension): T }).$extends(extension);
}
