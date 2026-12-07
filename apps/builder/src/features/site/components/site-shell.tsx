import type { ReactNode } from "react"
import { env } from "@/env"
import { BrandLogo } from "./brand-logo"
import { CookieConsent } from "./cookie-consent"
import { SiteFooter } from "./site-footer"
import { SiteJsonLd } from "./site-json-ld"
import { SiteNavbar } from "./site-navbar"

/** Frame for every public page: navbar, footer, cookie banner, schema.org. */
export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <div className="wesal-site flex min-h-dvh flex-col overflow-x-clip">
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
