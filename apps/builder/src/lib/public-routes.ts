/**
 * Paths the proxy middleware lets through without a session.
 *
 * Kept in its own module so the list can be tested without importing the
 * middleware's server-only auth dependencies.
 */

// Checked BEFORE PUBLIC_ROUTES, and the only way to keep an authenticated page
// underneath a public one. `/channels` is the marketing page and must stay
// reachable signed out, but segment matching then opens everything below it —
// including `/channels/create`, the channel-connect flow. That flow was listed
// as public on 14 Aug 2026 among a batch of marketing pages, so a merchant
// arriving without a valid session cookie (expired, or returning from Meta's
// window in a browser that dropped it) reached the page itself, which answers
// `notFound()` — a "page not found" screen in the middle of onboarding, where
// every other private page redirects to sign-in and comes back.
export const PROTECTED_ROUTES = ["/channels/create"]

export const PUBLIC_ROUTES = [
  // Wesal One marketing site.
  "/about",
  "/channels",
  "/features",
  "/data-deletion",
  // Meta's app settings point at /privacy and /terms, and it requires both to
  // be reachable without a login — behind the session gate they answer 307 to
  // the sign-in page, which is grounds for rejecting the app on review. /contact
  // belongs here for a plainer reason: the people who need it are the ones who
  // do not have an account yet.
  "/privacy",
  "/terms",
  "/contact",
  // Public site pages (features/site): the cookie policy must be readable
  // before anyone accepts or rejects cookies, and the trust center and
  // industry pages are for visitors without an account.
  "/cookies",
  "/trust",
  "/sectors",
  // Crawler files. Behind the session gate a visitor without cookies got the
  // sign-in page's HTML instead of robots.txt and the sitemap.
  "/robots.txt",
  "/sitemap.xml",
  "/llms.txt",
  // Wesal: staff open it on their phone to install the app (PWA).
  "/install",
  "/login",
  "/pricing",
  "/signup",
  "/integrations",
  // Durable connect links: the link token is the credential; no builder session.
  "/connect-link",
  "/r",
  "/l",
  "/dynamic-images",
  "/go",
  "/media/attachment",
  "/media/avatar",
  "/media/destination-avatar",
  "/media/post-author-avatar",
  "/minigames",
  // Public leaderboard page; the personal bar is attributed only via a signed token.
  "/leaderboards",
  // Short personal tool links (`/lb/`, `/mg/`, `/ma/`, `/ap/`, `/sp/<code>`):
  // each redirects to the tool's public page with a token minted from the code.
  "/lb",
  "/mg",
  "/ma",
  "/ap",
  "/sp",
  // Public Mini App runner; submissions are attributed only via a signed token.
  "/mini-apps",
  // Invitation codes are enrollment capabilities; accepting still requires a session.
  "/invitations",
  "/auth",
  "/api",
  "/.well-known",
  // Like "/api": the RPC handler runs the full router, where every procedure
  // carries its own auth middleware and answers an unauthenticated call with
  // a 401. Redirecting here instead would hand the typed client the sign-in
  // page's HTML, which it cannot tell from a failed call.
  "/rpc",
  "/ws",
  "/mcp",
  "/storage",
  "/checkout",
  "/unsubscribe",
  "/email-topic",
  "/extensions",
  "/booking",
  // Web shop; the cart and orders are attributed only via a signed shop token.
  "/shop",
  "/portal/redeem",
  "/webchat",
  // Bot simulator preview: frames a website with the webchat widget for demos.
  "/bs",
  "/t/",
  // The tenant's public template store; templates open on /t/template.
  "/store",
  // The neutral `ConnectSession` completion page — the person finishing an
  // API/MCP-started OAuth connect is never necessarily a builder user or a
  // member of the workspace that started it. `sessionId` itself is the
  // capability token (see `app/connect/[sessionId]/page.tsx`'s doc comment).
  "/connect",
  "/account/delete",
  // Static info page for app-store data-deletion disclosures; no session data.
  "/delete-account",
]

const matchesRoute = (pathname: string, route: string) => {
  const base = route.endsWith("/") ? route.slice(0, -1) : route
  return pathname === base || pathname.startsWith(`${base}/`)
}

/**
 * Whether the middleware lets a request through without a session.
 *
 * Matching is by path SEGMENT, never by bare `startsWith`: a plain prefix test
 * opens far more than the entry names — "/t" would also match "/templates",
 * "/r" would open "/register" and "/reports", and "/rpc" would match a future
 * "/rpcadmin". A trailing slash on an entry is therefore cosmetic here, and an
 * entry still opens everything nested under it, so the list is pinned by a
 * test.
 */
export function isPublicRoute(pathname: string) {
  // The Wesal One landing page.
  if (pathname === "/") {
    return true
  }
  if (PROTECTED_ROUTES.some((route) => matchesRoute(pathname, route))) {
    return false
  }
  return PUBLIC_ROUTES.some((route) => matchesRoute(pathname, route))
}

/**
 * Every top-level segment the app serves a page or route under: the folders
 * of `src/app` (and of its route groups, whose folders sit at the top level of
 * the URL). A test pins this list to the folders on disk.
 */
export const APP_TOP_LEVEL_SEGMENTS = [
  ".well-known",
  "about",
  "account",
  "admin",
  "ap",
  "api",
  "auth",
  "booking",
  "bs",
  "channels",
  "connect",
  "connect-link",
  "contact",
  "cookies",
  "data-deletion",
  "delete-account",
  "developer",
  "dynamic-images",
  "email-topic",
  "extensions",
  "features",
  "go",
  "install",
  "integrations",
  "invitations",
  "l",
  "lb",
  "leaderboards",
  "login",
  "ma",
  "manage",
  "media",
  "mg",
  "mini-apps",
  "minigames",
  "oauth",
  "pricing",
  "privacy",
  "r",
  "rpc",
  "sectors",
  "shop",
  "signup",
  "sp",
  "space",
  "store",
  "t",
  "terms",
  "trust",
  "unsubscribe",
  "webchat",
]

const appTopLevelSegments = new Set<string>(APP_TOP_LEVEL_SEGMENTS)

/**
 * Whether no page can live at this path, because its first segment is not one
 * the app serves. The middleware lets such a path through without a session so
 * Next answers it with the not-found page and a real 404; sending the visitor
 * to sign in first told crawlers every mistyped link was a login page. Files
 * in `public/` (llms.txt, images) pass the same way and are served as files.
 */
export function isUnknownRoute(pathname: string) {
  const segment = pathname.split("/")[1] ?? ""
  return segment !== "" && !appTopLevelSegments.has(segment)
}
