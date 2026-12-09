"use client"

import { Moon, Sun } from "lucide-react"
import { useTranslations } from "next-intl"
import { cn } from "@/lib/utils"
import { SITE_THEME_COOKIE, type SiteTheme } from "./site-theme"

const ONE_YEAR = 60 * 60 * 24 * 365

/**
 * Flips the public site between light and dark. It writes the choice to the
 * `.wesal-site` element and a cookie, so no reload is needed and the next
 * page is served in the same theme. Both icons render and CSS shows the one
 * that fits, so server and client markup match.
 */
export function ThemeSwitch({ className }: { className?: string }) {
  const t = useTranslations("site.nav")

  const toggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    const site = event.currentTarget.closest<HTMLElement>(".wesal-site")
    if (!site) {
      return
    }
    const isLight =
      site.dataset.theme === "light" ||
      (site.dataset.theme === "system" &&
        window.matchMedia("(prefers-color-scheme: light)").matches)
    const next: SiteTheme = isLight ? "dark" : "light"
    site.dataset.theme = next
    // biome-ignore lint/suspicious/noDocumentCookie: a plain preference cookie read by the server on the next request.
    document.cookie = `${SITE_THEME_COOKIE}=${next}; path=/; max-age=${ONE_YEAR}; samesite=lax`
  }

  return (
    <button
      aria-label={t("toggleTheme")}
      className={cn(
        "grid size-9 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:text-foreground",
        className,
      )}
      onClick={toggle}
      title={t("toggleTheme")}
      type="button"
    >
      <Sun aria-hidden className="site-dark:block hidden size-4" />
      <Moon aria-hidden className="site-light:block hidden size-4" />
    </button>
  )
}
