"use client"

import { Globe } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { LOCALE_QUERY_PARAM } from "@/i18n/config"
import { cn } from "@/lib/utils"

/**
 * Toggles between Arabic and English by reloading the page with `?lang=`,
 * which the middleware turns into the locale cookie. Rewriting the parameter
 * (rather than only setting the cookie) matters: a page opened from a
 * `?lang=en` link would otherwise send that parameter again on refresh and
 * the middleware would put English straight back.
 */
export function LanguageSwitch({ className }: { className?: string }) {
  const t = useTranslations("site.nav")
  const locale = useLocale()

  return (
    <button
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-muted-foreground text-sm transition-colors hover:text-foreground disabled:opacity-60",
        className,
      )}
      onClick={() => {
        const url = new URL(window.location.href)
        url.searchParams.set(LOCALE_QUERY_PARAM, locale === "ar" ? "en" : "ar")
        window.location.assign(url.toString())
      }}
      type="button"
    >
      <Globe aria-hidden className="size-4" />
      {t("language")}
    </button>
  )
}
