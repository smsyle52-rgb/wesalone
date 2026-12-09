import type { AbstractIntlMessages } from "next-intl"

/**
 * The messages a public site page sends to the browser.
 *
 * The root layout's NextIntlClientProvider otherwise inherits the whole
 * catalog — every dashboard string, ~900 KB — and serializes it into the HTML
 * of every page, so the landing page weighed over 1 MB. The site's client
 * components only read `site.*`; the root bridges read the few keys below.
 */
const SITE_CLIENT_KEYS = [
  ["site"],
  ["fields", "optionalHint"],
  ["messages", "noResults"],
  ["analytics", "pagination"],
] as const

const isMessages = (value: unknown): value is AbstractIntlMessages =>
  typeof value === "object" && value !== null

export function pickSiteClientMessages(
  messages: AbstractIntlMessages,
): AbstractIntlMessages {
  const picked: AbstractIntlMessages = {}
  for (const path of SITE_CLIENT_KEYS) {
    let source: unknown = messages
    let target = picked
    path.forEach((key, index) => {
      source = isMessages(source) ? source[key] : undefined
      if (source === undefined) {
        return
      }
      if (index === path.length - 1) {
        target[key] = source as AbstractIntlMessages[string]
        return
      }
      const next = target[key]
      target[key] = isMessages(next) ? next : {}
      target = target[key] as AbstractIntlMessages
    })
  }
  return picked
}
