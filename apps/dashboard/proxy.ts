/**
 * Next.js 16's name for middleware: an early redirect to /login for signed-out visitors.
 *
 * NOT the security boundary. Every page, action and route still calls `requireUserId()`, because a
 * missed path here would go unnoticed.
 */
export { auth as proxy } from "@/auth";

export const config = {
  matcher: ["/projects/:path*", "/account"],
};
