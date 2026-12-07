import {
  getPublicHostFromRequest,
  getPublicOriginFromRequest,
  getPublicProtocolFromRequest,
} from "@chatbotx.io/utils"
import { getSessionCookie } from "better-auth/cookies"
import { headers } from "next/headers"
import { type NextRequest, NextResponse } from "next/server"
import { LOCALE_COOKIE, LOCALE_QUERY_PARAM, parseLocale } from "@/i18n/config"
import { auth } from "@/lib/auth/auth"
import { httpLogger } from "./lib/log"

// Checked BEFORE publicRoutes, and the only way to keep an authenticated page
// underneath a public one. `/channels` is the marketing page and must stay
// reachable signed out, but segment matching then opens everything below it —
// including `/channels/create`, the channel-connect flow. That flow was listed
// as public on 14 Aug 2026 among a batch of marketing pages, so a merchant
// arriving without a valid session cookie (expired, or returning from Meta's
// window in a browser that dropped it) reached the page itself, which answers
// `notFound()` — a "page not found" screen in the middle of onboarding, where
// every other private page redirects to sign-in and comes back.
const protectedRoutes = ["/channels/create"]

const publicRoutes = [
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
  // New public site pages (features/site): the cookie policy must be readable
  // before anyone accepts or rejects cookies, and the trust center and
  // industry pages are for visitors without an account.
  "/cookies",
  "/trust",
  "/sectors",
  "/integrations",
  "/login",
  "/pricing",
  "/signup",
  "/r",
  "/l",
  "/dynamic-images",
  "/minigames",
  "/auth",
  "/api",
  "/ws",
  "/storage",
  "/checkout",
  "/unsubscribe",
  "/email-topic",
  "/extensions",
  "/booking",
  "/portal/redeem",
  "/webchat",
  // Trailing slash is deliberate: `isPublicRoute` below is a bare
  // unanchored `startsWith`, so "/t" (no slash) would also match
  // "/templates" and make the authenticated template list world-readable.
  "/t/",
]
const signinPath = "/auth/sign-in"

async function _logRequest(request: NextRequest) {
  try {
    // biome-ignore lint/suspicious/noExplicitAny: safe to use any
    const headers = Object.fromEntries(request.headers as any)
    const body = await request.clone().json()
    httpLogger.info(
      {
        headers,
        body,
      },
      `LOG ${request.method} ${request.url}`,
    )
  } catch {
    // Body might be empty or not JSON
    httpLogger.info(
      {
        headers,
      },
      `LOG ${request.method} ${request.url} (Empty or not JSON)`,
    )
  }
}

export async function proxy(request: NextRequest) {
  // await logRequest(request)

  const { pathname, search } = request.nextUrl

  if (isPublicRoute(pathname)) {
    return attachProxyUrl(request)
  }

  const cookies = getSessionCookie(request)
  if (!cookies) {
    return NextResponse.redirect(buildSigninUrl(request, pathname, search))
  }

  // Verify the session is valid
  const session = await auth.api.getSession({
    headers: await headers(),
  })
  if (!session) {
    return NextResponse.redirect(buildSigninUrl(request, pathname, search))
  }

  return attachProxyUrl(request)
}

/**
 * `?lang=en` pins the UI language and remembers the choice.
 *
 * The locale otherwise lives only in the NEXT_LOCALE cookie, so a link cannot
 * carry it: every visitor lands on the Arabic default and has to find the
 * switcher. That leaves no URL you can hand to someone who does not read
 * Arabic — a reviewer, a partner — and have the page open in a language they
 * understand.
 *
 * Only an explicit `?lang` does anything here. Visitors who do not pass one,
 * and anyone who has already chosen a language, are unaffected — in
 * particular this does NOT sniff Accept-Language, which would have flipped
 * Arabic-speaking merchants on English-language browsers to English.
 */
function applyLocaleOverride(
  request: NextRequest,
  response: NextResponse,
): void {
  const requested = parseLocale(
    request.nextUrl.searchParams.get(LOCALE_QUERY_PARAM),
  )
  if (!requested || request.cookies.get(LOCALE_COOKIE)?.value === requested) {
    return
  }

  response.cookies.set(LOCALE_COOKIE, requested, {
    path: "/",
    sameSite: "lax",
  })
}

function attachProxyUrl(request: NextRequest): NextResponse {
  const originUrl = new URL(request.url)
  originUrl.host = getPublicHostFromRequest(request)
  originUrl.protocol = getPublicProtocolFromRequest(request)
  originUrl.port = ""

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set("x-url", originUrl.toString())
  requestHeaders.set("x-domain", originUrl.hostname)

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })
  applyLocaleOverride(request, response)

  return response
}

function buildSigninUrl(
  request: NextRequest,
  pathname: string,
  search: string,
): URL {
  const publicOrigin = getPublicOriginFromRequest(request)
  const signinUrl = new URL(signinPath, publicOrigin)
  signinUrl.searchParams.set(
    "callbackURL",
    `${publicOrigin}${pathname}${search}`,
  )
  return signinUrl
}

/** Exported for tests — the auth gate depends on this matching exactly. */
export function isPublicRoute(pathname: string) {
  if (pathname === "/") {
    return true
  }
  for (const route of protectedRoutes) {
    if (pathname === route || pathname.startsWith(`${route}/`)) {
      return false
    }
  }
  for (const route of publicRoutes) {
    // Match whole path segments only. A bare startsWith() let the short-link
    // prefixes "/r" and "/l" open up every path beginning with those letters —
    // "/register" and "/login" were already reaching the app unauthenticated
    // (they 404 today only because no such page exists). Any future /reports
    // or /leads page would have been served with no auth check at all.
    if (pathname === route || pathname.startsWith(`${route}/`)) {
      return true
    }
  }
  return false
}

export const config = {
  matcher: [
    // `pricing` used to sit in this exclusion list, inherited from upstream.
    // Skipping the middleware also skipped `?lang=`, so /pricing?lang=en served
    // Arabic while every other public page honoured the parameter — and that
    // link is what we hand to reviewers who cannot read Arabic. It is in
    // publicRoutes, so running the middleware here costs no auth redirect.
    "/((?!webchat|zalo_verifier|chat-widget|assets|ws|storage|_next/static|_next/image|favicon.ico|avatars|.*.svg|brand|openapi.json|dynamic-image/|mini-game/).*)",
    "/api/presigned-upload",
  ],
}
