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

/** The 1200x630 share card (public/brand/og-image.jpg). */
const OG_IMAGE = {
  url: "/brand/og-image.jpg",
  width: 1200,
  height: 630,
  alt: "وصال ون — Wesal One",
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
    // Without a base, Next resolves relative image URLs against the server's
    // own address and og:image comes out as http://localhost:3000/....
    metadataBase: new URL(siteConfig.url),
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
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [OG_IMAGE.url],
    },
  }
}
