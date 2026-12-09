import {
  SiFacebook,
  SiInstagram,
  SiWhatsapp,
} from "@icons-pack/react-simple-icons"
import { BadgeCheck, Mail, MapPin, MessageCircle } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { SiteLink } from "@/features/site/components/site-link"
import {
  activeSocialLinks,
  SECTOR_SLUGS,
  SECTORS,
  SUPPORT_EMAIL,
  whatsappUrl,
} from "@/features/site/data"
import { BrandLogo } from "./brand-logo"
import { CookieSettingsButton } from "./cookie-consent"

const socialIcons = {
  facebook: SiFacebook,
  instagram: SiInstagram,
  whatsapp: SiWhatsapp,
} as const

export async function SiteFooter() {
  const t = await getTranslations("site")

  const product = [
    { href: "/features", label: t("nav.features") },
    { href: "/channels", label: t("footer.channels") },
    { href: "/pricing", label: t("nav.pricing") },
    { href: "/auth/sign-up", label: t("nav.start") },
  ]
  const company = [
    { href: "/about", label: t("nav.about") },
    { href: "/trust", label: t("nav.trust") },
    { href: "/contact", label: t("nav.contact") },
  ]
  const legal = [
    { href: "/privacy", label: t("footer.privacy") },
    { href: "/terms", label: t("footer.terms") },
    { href: "/cookies", label: t("footer.cookies") },
    { href: "/data-deletion", label: t("footer.dataDeletion") },
  ]

  return (
    <footer className="border-border border-t bg-muted/40">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-6 lg:px-8">
        <div className="space-y-4 lg:col-span-2">
          <BrandLogo />
          <p className="max-w-xs text-muted-foreground text-sm leading-6">
            {t("footer.tagline")}
          </p>
          <p className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-3 py-1 text-brand text-xs">
            <BadgeCheck aria-hidden className="size-4" />
            {t("footer.metaBadge")}
          </p>
          <div className="flex flex-col gap-2 text-muted-foreground text-sm">
            <a
              className="inline-flex items-center gap-2 hover:text-foreground"
              href={whatsappUrl()}
              rel="noopener"
              target="_blank"
            >
              <MessageCircle aria-hidden className="size-4" />
              <span dir="ltr">{t("pages.contact.whatsappValue")}</span>
            </a>
            <a
              className="inline-flex items-center gap-2 hover:text-foreground"
              href={`mailto:${SUPPORT_EMAIL}`}
            >
              <Mail aria-hidden className="size-4" />
              {SUPPORT_EMAIL}
            </a>
            <span className="inline-flex items-center gap-2">
              <MapPin aria-hidden className="size-4" />
              {t("pages.contact.addressValue")}
            </span>
          </div>
          <div>
            <p className="mb-3 font-semibold text-sm">{t("footer.followUs")}</p>
            <ul className="flex items-center gap-3">
              {activeSocialLinks().map(([network, url]) => {
                const Icon = socialIcons[network]
                return (
                  <li key={network}>
                    <a
                      aria-label={t(`footer.${network}`)}
                      className="flex size-10 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:border-brand/60 hover:text-foreground"
                      href={url}
                      rel="noopener"
                      target="_blank"
                    >
                      <Icon aria-hidden className="size-4" />
                    </a>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
        <FooterColumn links={product} title={t("footer.product")} />
        <FooterColumn
          links={SECTOR_SLUGS.map((slug) => ({
            href: `/sectors/${slug}`,
            label: t(`sectors.items.${SECTORS[slug]}.name`),
          }))}
          title={t("footer.sectors")}
        />
        <FooterColumn links={company} title={t("footer.company")} />
        <div>
          <FooterColumn links={legal} title={t("footer.legal")} />
          <div className="mt-3 text-muted-foreground text-sm">
            <CookieSettingsButton label={t("footer.cookieSettings")} />
          </div>
        </div>
      </div>
      <div className="border-border border-t">
        <p className="mx-auto max-w-7xl px-5 py-6 text-muted-foreground text-xs lg:px-8">
          {t("footer.rights")}
        </p>
      </div>
    </footer>
  )
}

function FooterColumn({
  title,
  links,
}: {
  title: string
  links: { href: string; label: string }[]
}) {
  return (
    <div>
      <h3 className="mb-4 font-semibold text-sm">{title}</h3>
      <ul className="space-y-3 text-muted-foreground text-sm">
        {links.map((link) => (
          <li key={link.href}>
            <SiteLink className="hover:text-foreground" href={link.href}>
              {link.label}
            </SiteLink>
          </li>
        ))}
      </ul>
    </div>
  )
}
