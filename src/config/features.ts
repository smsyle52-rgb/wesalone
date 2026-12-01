/**
 * Client-side feature flags. No env override wiring exists yet — `app.config.ts`'s `extra` shape
 * has no `features` key, so this is a hardcoded constant until that's worth adding.
 *
 * Block/unblock, delete and sequence enrollment are all served by the public `/v1` API now, so
 * every flag is on. The flags stay as a kill-switch for the UI entry points.
 */
/**
 * `socialSignIn`: Google/Facebook sign-in cannot finish in the app yet — the OAuth flow runs in an
 * isolated browser session and no bearer token is handed back (see social-buttons.tsx). Hidden
 * until the backend relays a token to the app.
 */
export const FEATURES = {
  socialSignIn: false,
  sendSequence: true,
  blockContact: true,
  deleteContact: true,
} as const;
