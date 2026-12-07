import { cookies } from "next/headers"
import type { ReactNode } from "react"
import { ScrollProgress } from "@/components/velora/scroll-progress"
import { env } from "@/env"
import { BrandLogo } from "./brand-logo"
import { CookieConsent } from "./cookie-consent"
import { SiteFooter } from "./site-footer"
import { SiteJsonLd } from "./site-json-ld"
import { SiteNavbar } from "./site-navbar"
import { parseSiteTheme, SITE_THEME_COOKIE } from "./site-theme"

/** Frame for every public page: navbar, footer, cookie banner, schema.org. */
export async function SiteShell({ children }: { children: ReactNode }) {
  const theme = parseSiteTheme((await cookies()).get(SITE_THEME_COOKIE)?.value)

  return (
    <div
      className="wesal-site flex min-h-dvh flex-col overflow-x-clip"
      data-theme={theme}
    >
      <ScrollProgress />
      <SiteJsonLd />
      <SiteNavbar logo={<BrandLogo />} />
      <main className="flex-1">{children}</main>
      <SiteFooter />
      <CookieConsent
        gaId={env.NEXT_PUBLIC_GA_ID}
        pixelId={env.NEXT_PUBLIC_META_PIXEL_ID}
      />
    </div>
  )
}
