/**
 * What Forgot password always says, for every address: registered, unknown or rate-limited alike,
 * so the page never reveals who has an account. Its own module so the client form can import it
 * without pulling in the server-side flows.
 */
export const FORGOT_PASSWORD_ANSWER =
  "If an account uses that address, we've sent a link. It works for one hour.";
