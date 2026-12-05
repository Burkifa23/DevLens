import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";
import { verifyCredentials } from "@/lib/credentials";
import { fetchGitHubEmails, findOrCreateGitHubUser, pickVerifiedEmail } from "@/lib/github-login";
import { clientIp } from "@/lib/login-guard";
import { sessionIsCurrent } from "@/lib/session-version";

/** Thrown when an email or IP has failed too many logins (lib/login-guard.ts); the form says so. */
export class LoginRateLimited extends CredentialsSignin {
  code = "rate_limited";
}

/**
 * GitHub login is offered only when its OAuth app is configured (AUTH_GITHUB_ID /
 * AUTH_GITHUB_SECRET).
 */
export const githubLoginEnabled = Boolean(
  process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET,
);

/**
 * Auth.js setup for the dashboard.
 *
 * - **Email + password** (`verifyCredentials`): bcrypt, one answer for any wrong email or
 *   password, and brute-force limits per email and per IP.
 * - **GitHub** (when configured): linked to a DevLens account only through GitHub's *verified*
 *   primary email; a new email gets a new account without a password. Joining an account whose
 *   email was never confirmed first removes its password and ends its sessions
 *   (`findOrCreateGitHubUser`), so nobody can sign up with someone else's address and wait.
 * - **Sessions** are signed JWT cookies (no session table) that last 7 days and are refreshed
 *   daily while in use. Each carries the user's `sessionVersion`, checked on every request, so
 *   "Log out everywhere" (which bumps it) ends every session on every device.
 *
 * `auth()` reads the session (server components, actions, `proxy.ts`); `signIn` / `signOut` are
 * called from server actions; `handlers` serve `/api/auth/*`.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  // Seconds: a session lasts 7 days, and its cookie is re-issued at most once a day while in use.
  session: { strategy: "jwt", maxAge: 7 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
  pages: { signIn: "/login", error: "/login" },
  // Railway runs the app behind its own proxy, so trust its Host header.
  trustHost: true,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      /**
       * The user when email + password match; null (one generic error) otherwise; throws when
       * rate-limited.
       */
      async authorize(raw, request) {
        const result = await verifyCredentials(raw, clientIp(request?.headers));
        if (result === "rate-limited") throw new LoginRateLimited();
        return result;
      },
    }),
    ...(githubLoginEnabled ? [GitHub] : []),
  ],
  callbacks: {
    /** GitHub: allow the login only with a verified primary email, and remember it for `jwt`. */
    async signIn({ user, account }) {
      if (account?.provider !== "github") return true;
      // The profile's public email may be missing or unverified, so ask GitHub for the account's
      // email list and keep only a verified primary one.
      const emails = account.access_token ? await fetchGitHubEmails(account.access_token) : null;
      const email = emails ? pickVerifiedEmail(emails) : null;
      if (!email) return false; // shown on /login as "AccessDenied"
      user.email = email;
      return true;
    },
    /**
     * On login, puts the DevLens user id and session version in the cookie (for GitHub, after
     * finding or creating the account). On every later request, checks the version is still
     * current; if not (log out everywhere, or a deleted user), returning null ends the session.
     */
    async jwt({ token, user, account }) {
      // `user` and `account` are only present at login; later requests only have the token.
      if (account?.provider === "github" && user?.email) {
        const dbUser = await findOrCreateGitHubUser(user.email);
        return { ...token, sub: dbUser.id, email: dbUser.email, sv: dbUser.sessionVersion };
      }
      if (user)
        return {
          ...token,
          sub: user.id,
          sv: (user as { sessionVersion?: number }).sessionVersion ?? 0,
        };
      // Every later request: an old sessionVersion means "Log out everywhere" was used (or the user
      // was deleted), and returning null ends this session.
      if (
        !token.sub ||
        !(await sessionIsCurrent(token.sub, typeof token.sv === "number" ? token.sv : -1))
      )
        return null;
      return token;
    },
    /** Exposes the user id (stored as the JWT `sub`) on `session.user.id`. */
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
    /** Used by `proxy.ts`: signed-out visitors of protected paths are sent to /login. */
    authorized({ auth }) {
      return !!auth?.user;
    },
  },
});
