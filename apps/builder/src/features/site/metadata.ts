import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { siteConfig } from "@/lib/site-config"

const metaKeys = {
  home: ["homeTitle", "homeDescription"],
  features: ["featuresTitle", "featuresDescription"],
  sectors: ["sectorsTitle", "sectorsDescription"],
  pricing: ["pricingTitle", "pricingDescription"],
  about: ["aboutTitle", "aboutDescription"],
  trust: ["trustTitle", "trustDescription"],
  contact: ["contactTitle", "contactDescription"],
  privacy: ["privacyTitle", "privacyDescription"],
  terms: ["termsTitle", "termsDescription"],
  cookies: ["cookiesTitle", "cookiesDescription"],
  dataDeletion: ["dataDeletionTitle", "dataDeletionDescription"],
  channels: ["channelsTitle", "channelsDescription"],
} as const

export type SitePageKey = keyof typeof metaKeys

/**
 * Title, description, canonical URL and the Arabic/English alternates for a
 * public page. Arabic is served at the bare URL and English behind `?lang=en`
 * (the middleware turns that into the locale cookie), so a crawler can find
 * both versions.
 */
export async function buildSiteMetadata(
  page: SitePageKey,
  path: string,
  override?: { title: string; description: string },
): Promise<Metadata> {
  const t = await getTranslations("site.meta")
  const [titleKey, descriptionKey] = metaKeys[page]
  const title = override?.title ?? t(titleKey)
  const description = override?.description ?? t(descriptionKey)
  const url = `${siteConfig.url}${path === "/" ? "" : path}`

  return {
    title,
    description,
    alternates: {
      canonical: path,
      languages: {
        ar: path,
        en: `${path}?lang=en`,
        "x-default": path,
      },
    },
    openGraph: {
      title,
      description,
      url,
      siteName: "Wesal One",
      type: "website",
      images: [{ url: "/brand/favicon/web-app-manifest-512x512.png" }],
    },
    twitter: { card: "summary", title, description },
  }
}
