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
import { isPublicRoute, isUnknownRoute } from "@/lib/public-routes"
import { httpLogger } from "./lib/log"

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

  if (isPublicRoute(pathname) || isUnknownRoute(pathname)) {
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

export const config = {
  matcher: [
    // `pricing` used to sit in this exclusion list, inherited from upstream.
    // Skipping the middleware also skipped `?lang=`, so /pricing?lang=en served
    // Arabic while every other public page honoured the parameter — and that
    // link is what we hand to reviewers who cannot read Arabic. It is in
    // publicRoutes, so running the middleware here costs no auth redirect.
    "/((?!wesal-sw.js|webchat|zalo_verifier|chat-widget|assets|ws|storage|_next/static|_next/image|favicon.ico|avatars|.*.svg|brand|openapi.json|dynamic-image/|media/attachment/|media/avatar/|mini-game/).*)",
    "/api/presigned-upload",
  ],
}
