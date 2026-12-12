"use server"

import { cookies, headers } from "next/headers"
import {
  defaultLocale,
  isLocale,
  LOCALE_COOKIE,
  type Locale,
  parseLocale,
  resolveLocale,
} from "@/i18n/config"

// The locale lives in a cookie. `?lang=` writes that cookie in the middleware
// (see applyLocaleOverride in proxy.ts), which is what makes a locale
// shareable in a link.
const COOKIE_NAME = LOCALE_COOKIE

/**
 * The public marketing pages: the only place the browser's language is
 * honoured. Everywhere else (sign-in, sign-up, the dashboard) a merchant with
 * an English phone or browser used to land on English the first time; there
 * it is Arabic until they pick a language with the switcher.
 */
const BROWSER_LANGUAGE_PATHS = [
  "/about",
  "/contact",
  "/cookies",
  "/data-deletion",
  "/delete-account",
  "/features",
  "/pricing",
  "/privacy",
  "/sectors",
  "/terms",
  "/trust",
]

const followsBrowserLanguage = (url: string | null): boolean => {
  if (!url) {
    return false
  }
  let pathname: string
  try {
    pathname = new URL(url).pathname
  } catch {
    return false
  }
  return (
    pathname === "/" ||
    BROWSER_LANGUAGE_PATHS.some(
      (path) => pathname === path || pathname.startsWith(`${path}/`),
    )
  )
}

/**
 * A visitor who has never chosen a language used to get Arabic no matter where
 * they were: `Accept-Language` was never read. That is right for the merchants
 * this platform serves and wrong for everyone reviewing it from outside —
 * Google rejected a startup-credit application saying it could not identify the
 * product, having been served a page it could not read.
 *
 * Order now: an explicit choice (the cookie, written by `?lang=` or the
 * language switcher) always wins; then, on the public marketing pages only,
 * the browser's own preference; then Arabic. An Arabic browser still lands on Arabic, and one click on
 * the switcher pins any choice for good.
 */
export async function getUserLocale() {
  const chosen = parseLocale((await cookies()).get(COOKIE_NAME)?.value)
  if (chosen) {
    return chosen
  }

  const headerList = await headers()
  if (!followsBrowserLanguage(headerList.get("x-url"))) {
    return defaultLocale
  }

  const acceptLanguage = headerList.get("accept-language")
  if (!acceptLanguage) {
    return defaultLocale
  }

  // "ar-YE,ar;q=0.9,en;q=0.8" → "ar-YE". `resolveLocale` maps the tag onto a
  // locale we actually ship and falls back to Arabic when it cannot.
  const preferred = acceptLanguage.split(",")[0]?.split(";")[0]?.trim()
  return resolveLocale(preferred)
}

export async function setUserLocale(locale: Locale) {
  // Server actions are public endpoints: re-validate at runtime.
  if (!isLocale(locale)) {
    return
  }
  ;(await cookies()).set(COOKIE_NAME, locale)
}
