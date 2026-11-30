import { isLocale, type Locale, locales } from "@chatbotx.io/utils/ui-locale"

// The catalog list and its guard live in @chatbotx.io/utils (upstream), so the
// worker and business code agree with the UI on what a locale is. Wesal One's
// default (Arabic), its narrowed picker and its own resolver stay here.
export { isLocale, type Locale, locales } from "@chatbotx.io/utils/ui-locale"

/**
 * The locales Wesal One offers in its own UI.
 *
 * `locales` above stays whole on purpose: it is the set of catalogs that ship,
 * and every one of them is still a valid value for an existing cookie or a
 * workspace row set before this narrowing. Trimming that list instead would
 * turn stored values invalid and delete the upstream catalog files, which then
 * conflicts on every sync from ChatbotX. This list only decides what a person
 * is offered to pick.
 */
export const selectableLocales = [
  "ar",
  "en",
] as const satisfies readonly Locale[]

export const defaultLocale: Locale = "ar"
export const LOCALE_COOKIE = "NEXT_LOCALE"
export const LOCALE_QUERY_PARAM = "lang"

export const localeMeta: Record<
  Locale,
  { nativeLabel: string; dir: "ltr" | "rtl" }
> = {
  ar: { nativeLabel: "العربية", dir: "rtl" },
  az: { nativeLabel: "Azərbaycanca", dir: "ltr" },
  da: { nativeLabel: "Dansk", dir: "ltr" },
  de: { nativeLabel: "Deutsch", dir: "ltr" },
  en: { nativeLabel: "English", dir: "ltr" },
  es: { nativeLabel: "Español", dir: "ltr" },
  fi: { nativeLabel: "Suomi", dir: "ltr" },
  fr: { nativeLabel: "Français", dir: "ltr" },
  he: { nativeLabel: "עברית", dir: "rtl" },
  id: { nativeLabel: "Bahasa Indonesia", dir: "ltr" },
  it: { nativeLabel: "Italiano", dir: "ltr" },
  ja: { nativeLabel: "日本語", dir: "ltr" },
  nl: { nativeLabel: "Nederlands", dir: "ltr" },
  "pt-BR": { nativeLabel: "Português (Brasil)", dir: "ltr" },
  "pt-PT": { nativeLabel: "Português (Portugal)", dir: "ltr" },
  ro: { nativeLabel: "Română", dir: "ltr" },
  sv: { nativeLabel: "Svenska", dir: "ltr" },
  tr: { nativeLabel: "Türkçe", dir: "ltr" },
  vi: { nativeLabel: "Tiếng Việt", dir: "ltr" },
  "zh-CN": { nativeLabel: "简体中文", dir: "ltr" },
  "zh-TW": { nativeLabel: "繁體中文", dir: "ltr" },
}

export function parseLocale(value: string | null | undefined): Locale | null {
  if (!value) {
    return null
  }

  const normalizedValue = value.trim()
  return isLocale(normalizedValue) ? normalizedValue : null
}

function matchesLocaleTag(normalizedValue: string, localeTag: string) {
  return (
    normalizedValue === localeTag || normalizedValue.startsWith(`${localeTag}-`)
  )
}

export function resolveLocale(value: string | undefined): Locale {
  if (!value) {
    return defaultLocale
  }

  const normalizedValue = value.trim()
  if (isLocale(normalizedValue)) {
    return normalizedValue
  }

  const normalizedLower = normalizedValue.toLowerCase()
  const language = normalizedLower.split("-")[0]
  if (!language) {
    return defaultLocale
  }
  if (language === "pt") {
    return "pt-BR"
  }
  if (
    ["zh-hant", "zh-hk", "zh-mo", "zh-tw"].some((localeTag) =>
      matchesLocaleTag(normalizedLower, localeTag),
    )
  ) {
    return "zh-TW"
  }
  if (
    ["zh-cn", "zh-hans"].some((localeTag) =>
      matchesLocaleTag(normalizedLower, localeTag),
    )
  ) {
    return "zh-CN"
  }
  if (language === "zh") {
    return "zh-CN"
  }

  return (
    locales.find((locale) => locale.toLowerCase().split("-")[0] === language) ??
    defaultLocale
  )
}
