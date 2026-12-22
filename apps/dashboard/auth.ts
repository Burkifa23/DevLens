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
 * Auth.js setup: email and password, plus GitHub when configured.
 * - GitHub accounts are matched only by GitHub's *verified* primary email. If that DevLens account
 *   never confirmed its email, its password is removed and its sessions end, so nobody can sign up
 *   with someone else's address and wait.
 * - Sessions are JWT cookies carrying the user's `sessionVersion`, checked on every request, so
 *   "Log out everywhere" can revoke them.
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
     * On login, stores the user id and session version in the cookie. On later requests, returns
     * null to end the session if that version is no longer current.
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
