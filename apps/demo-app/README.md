# DevLens demo app

A small registration app with intentional bugs, instrumented with both DevLens SDKs. The hosted copy is at [demo.devlenshq.dev](https://demo.devlenshq.dev), and the end-to-end tests drive this app.

## Run it

1. Create the demo project: `pnpm --filter dashboard db:seed`. It prints both keys once.
2. Copy the `apps/demo-app` block of [`.env.example`](../../.env.example) to `apps/demo-app/.env` and add the keys. The app uses its own database, `demo`.
3. Create its table: `pnpm --filter demo-app exec prisma migrate deploy`.
4. Start the dashboard, then `pnpm --filter demo-app dev`, and open http://localhost:3001.

## Failure scenarios

| Do this | See this in DevLens |
|---|---|
| Register twice with the same email | A trace from `Submit registration` to `DemoUser.create`, which failed with `P2002` at `services/registration.ts:14` |
| Click **Generate report** | A 500 caused by a `TypeError` in `services/report.ts` |
| Click **Register twice concurrently** | Two separate traces, with no spans mixed up |
| Stop the server, then submit the form | A trace with browser spans only, holding the network error |

The `DemoUser.create` query must stay on line 14: tests and the sample trace on the landing page point at it.
