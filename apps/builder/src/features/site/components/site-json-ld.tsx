import { WESAL_ONE_PLANS } from "@chatbotx.io/business"
import { getTranslations } from "next-intl/server"
import {
  activeSocialLinks,
  SUPPORT_EMAIL,
  SUPPORT_WHATSAPP,
} from "@/features/site/data"
import { siteConfig } from "@/lib/site-config"

/**
 * schema.org description of the company and the product, rendered on every
 * public page. Search engines and AI assistants read this to answer "what is
 * Wesal One" with facts instead of guesses.
 */
export async function SiteJsonLd() {
  const t = await getTranslations("site")
  const paidPrices = WESAL_ONE_PLANS.map((plan) => plan.priceMonthlyUsd).filter(
    (price): price is number => typeof price === "number",
  )

  const graph = [
    {
      "@type": "Organization",
      "@id": `${siteConfig.url}/#organization`,
      name: "Wesal One",
      alternateName: "وصال ون",
      url: siteConfig.url,
      logo: `${siteConfig.url}/assets/wesal/wesal-logo.png`,
      description: t("meta.homeDescription"),
      email: SUPPORT_EMAIL,
      address: {
        "@type": "PostalAddress",
        addressLocality: "Sana'a",
        addressCountry: "YE",
      },
      sameAs: activeSocialLinks()
        .filter(([network]) => network !== "whatsapp")
        .map(([, url]) => url),
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: SUPPORT_EMAIL,
        telephone: `+${SUPPORT_WHATSAPP}`,
        availableLanguage: ["Arabic", "English"],
      },
    },
    {
      "@type": "SoftwareApplication",
      name: "Wesal One",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: siteConfig.url,
      description: t("meta.homeDescription"),
      publisher: { "@id": `${siteConfig.url}/#organization` },
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "USD",
        lowPrice: Math.min(...paidPrices),
        highPrice: Math.max(...paidPrices),
      },
    },
    {
      "@type": "WebSite",
      name: "Wesal One",
      url: siteConfig.url,
      inLanguage: ["ar", "en"],
      publisher: { "@id": `${siteConfig.url}/#organization` },
    },
  ]

  return <JsonLd data={{ "@context": "https://schema.org", "@graph": graph }} />
}

export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD must be inline; `<` is escaped so the payload cannot close the tag
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
      type="application/ld+json"
    />
  )
}
