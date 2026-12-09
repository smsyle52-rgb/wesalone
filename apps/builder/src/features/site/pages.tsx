import {
  Check,
  Clock,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
} from "lucide-react"
import Image from "next/image"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { AuroraBackground } from "@/components/velora/aurora-background"
import { BlurFade } from "@/components/velora/blur-fade"
import { SpotlightCard } from "@/components/velora/spotlight-card"
import { SiteLink } from "@/features/site/components/site-link"
import { ContactForm } from "./components/contact-form"
import { Section } from "./components/section-heading"
import {
  AiSection,
  FinalCta,
  ForwardArrow,
  IntegrationsSection,
  PricingPlans,
  SectorCards,
  StepsSection,
  sectorIcons,
  TeamSection,
  WhatsappSection,
} from "./components/sections"
import { SiteShell } from "./components/site-shell"
import {
  type ContentPageKey,
  type ContentSection,
  FOUNDER,
  isSectorSlug,
  REGISTERED_BUSINESSES,
  SECTOR_SLUGS,
  SECTORS,
  type SectorCopy,
  SUPPORT_EMAIL,
  whatsappUrl,
} from "./data"

function PageHero({
  eyebrow,
  title,
  intro,
  updated,
}: {
  eyebrow: string
  title: string
  intro: string
  updated?: string
}) {
  return (
    <section className="relative isolate overflow-hidden border-border border-b">
      <AuroraBackground intensity="subtle" />
      <div className="relative mx-auto max-w-4xl px-5 py-20 text-center lg:py-24">
        <p className="font-semibold text-brand text-sm">{eyebrow}</p>
        <h1 className="mt-4 text-balance font-bold text-4xl leading-tight sm:text-5xl">
          {title}
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground leading-8">
          {intro}
        </p>
        {updated && (
          <p className="mt-6 text-muted-foreground text-xs">{updated}</p>
        )}
      </div>
    </section>
  )
}

const datedPages = new Set<ContentPageKey>([
  "privacy",
  "terms",
  "cookies",
  "dataDeletion",
  "trust",
])

/** About, trust, channels and the legal pages: a hero and titled sections. */
export async function ContentPage({ page }: { page: ContentPageKey }) {
  const t = await getTranslations("site.pages")
  const sections = t.raw(`${page}.sections`) as ContentSection[]

  return (
    <SiteShell>
      <PageHero
        eyebrow={t(`${page}.eyebrow`)}
        intro={t(`${page}.intro`)}
        title={t(`${page}.title`)}
        updated={datedPages.has(page) ? t("updated") : undefined}
      />
      <article className="mx-auto max-w-3xl space-y-6 px-5 py-16">
        {sections.map((section, index) => (
          <BlurFade delay={Math.min(index, 4) * 0.04} key={section.title}>
            <section className="rounded-2xl border border-border bg-card/40 p-6 sm:p-8">
              <h2 className="font-semibold text-xl">{section.title}</h2>
              {section.body.map((paragraph) => (
                <p
                  className="mt-3 text-muted-foreground leading-8"
                  key={paragraph}
                >
                  {paragraph}
                </p>
              ))}
              {section.bullets && (
                <ul className="mt-4 space-y-2">
                  {section.bullets.map((bullet) => (
                    <li className="flex gap-2 leading-7" key={bullet}>
                      <Check
                        aria-hidden
                        className="mt-1.5 size-4 shrink-0 text-brand"
                      />
                      {bullet}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </BlurFade>
        ))}
        {page === "about" && <AboutDetails />}
      </article>
      {page === "about" || page === "channels" ? <FinalCta /> : null}
    </SiteShell>
  )
}

/** Founder card, company facts and the confirmed business count on About. */
async function AboutDetails() {
  const t = await getTranslations("site.pages.about")
  const tc = await getTranslations("site.pages.contact")
  const facts = [
    { label: t("entity.nameLabel"), value: t("entity.nameValue") },
    { label: t("entity.locationLabel"), value: tc("addressValue") },
    {
      label: t("entity.emailLabel"),
      value: SUPPORT_EMAIL,
      href: `mailto:${SUPPORT_EMAIL}`,
      ltr: true,
    },
    ...(REGISTERED_BUSINESSES === null
      ? []
      : [
          {
            label: t("entity.businessesLabel"),
            value: `+${REGISTERED_BUSINESSES}`,
            ltr: true,
          },
        ]),
  ]

  return (
    <>
      {REGISTERED_BUSINESSES !== null && (
        <p className="text-center text-muted-foreground leading-8">
          {t("storyCount", { count: REGISTERED_BUSINESSES })}
        </p>
      )}
      <section className="rounded-2xl border border-border bg-card/40 p-6 sm:p-8">
        <h2 className="font-semibold text-xl">{t("founder.title")}</h2>
        <div className="mt-5 flex flex-col items-center gap-5 text-center sm:flex-row sm:items-start sm:text-start">
          {FOUNDER.photo ? (
            <Image
              alt={t("founder.name")}
              className="size-28 shrink-0 rounded-full object-cover"
              height={112}
              src={FOUNDER.photo}
              width={112}
            />
          ) : (
            <span
              aria-hidden
              className="flex size-28 shrink-0 items-center justify-center rounded-full bg-brand/15 font-bold text-3xl text-brand"
            >
              {FOUNDER.initials}
            </span>
          )}
          <div>
            <p className="font-semibold text-lg">{t("founder.name")}</p>
            <p className="text-muted-foreground text-sm" dir="ltr">
              {FOUNDER.name}
            </p>
            <p className="mt-1 text-brand text-sm">{t("founder.role")}</p>
            <p className="mt-3 text-muted-foreground leading-8">
              {t("founder.bio")}
            </p>
            {FOUNDER.linkedin && (
              <a
                className="mt-4 inline-flex items-center gap-2 font-medium text-brand text-sm hover:underline"
                href={FOUNDER.linkedin}
                rel="noopener"
                target="_blank"
              >
                <ExternalLink aria-hidden className="size-4" />
                {t("founder.linkedin")}
              </a>
            )}
          </div>
        </div>
      </section>
      <section className="rounded-2xl border border-border bg-card/40 p-6 sm:p-8">
        <h2 className="font-semibold text-xl">{t("entity.title")}</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt className="text-muted-foreground text-sm">{fact.label}</dt>
              <dd
                className="mt-1 font-medium"
                dir={fact.ltr ? "ltr" : undefined}
              >
                {"href" in fact ? (
                  <a className="hover:text-brand" href={fact.href}>
                    {fact.value}
                  </a>
                ) : (
                  fact.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  )
}

export async function FeaturesPage() {
  const t = await getTranslations("site.pages.features")
  return (
    <SiteShell>
      <PageHero eyebrow={t("eyebrow")} intro={t("intro")} title={t("title")} />
      <AiSection />
      <WhatsappSection />
      <TeamSection />
      <IntegrationsSection />
      <StepsSection />
      <FinalCta />
    </SiteShell>
  )
}

export async function SectorsIndexPage() {
  const t = await getTranslations("site.pages.sectors")
  return (
    <SiteShell>
      <PageHero eyebrow={t("eyebrow")} intro={t("intro")} title={t("title")} />
      <SectorCards heading={false} />
      <FinalCta />
    </SiteShell>
  )
}

export async function getSectorCopy(slug: string) {
  if (!isSectorSlug(slug)) {
    return null
  }
  const t = await getTranslations("site.sectors.items")
  return t.raw(SECTORS[slug]) as SectorCopy
}

export async function SectorPage({ slug }: { slug: string }) {
  const sector = await getSectorCopy(slug)
  if (!(sector && isSectorSlug(slug))) {
    notFound()
  }
  const t = await getTranslations("site.sectors")
  const Icon = sectorIcons[slug]
  const others = SECTOR_SLUGS.filter((other) => other !== slug)

  return (
    <SiteShell>
      <section className="relative isolate overflow-hidden border-border border-b">
        <AuroraBackground intensity="subtle" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 lg:grid-cols-2 lg:px-8">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-4 py-1.5 text-brand text-sm">
              <Icon aria-hidden className="size-4" />
              {sector.name}
            </span>
            <h1 className="mt-6 text-balance font-bold text-4xl leading-tight sm:text-5xl">
              {sector.title}
            </h1>
            <p className="mt-6 text-lg text-muted-foreground leading-8">
              {sector.intro}
            </p>
            <SiteLink
              className="mt-8 inline-flex rounded-full bg-brand px-7 py-3.5 font-semibold text-brand-foreground"
              href="/auth/sign-up"
            >
              {t("ctaTitle")}
            </SiteLink>
          </div>
          <div className="rounded-3xl border border-border bg-[#0b141a] p-5 shadow-2xl">
            <p className="mb-4 text-[#8696a0] text-sm">
              {t("conversationTitle")}
            </p>
            <div className="flex flex-col gap-2.5">
              {sector.conversation.map((message, index) => (
                <BlurFade delay={0.2 + index * 0.25} key={message.text}>
                  <p
                    className={
                      message.from === "agent"
                        ? "me-auto max-w-[85%] rounded-xl bg-[#005c4b] px-3.5 py-2 text-white leading-6"
                        : "ms-auto max-w-[85%] rounded-xl bg-[#202c33] px-3.5 py-2 text-white leading-6"
                    }
                  >
                    {message.text}
                  </p>
                </BlurFade>
              ))}
            </div>
          </div>
        </div>
      </section>

      <Section>
        <div className="grid gap-6 lg:grid-cols-2">
          <SpotlightCard className="p-8">
            <h2 className="font-semibold text-2xl">{t("useCasesTitle")}</h2>
            <ul className="mt-6 space-y-4">
              {sector.useCases.map((item) => (
                <li className="flex gap-3 leading-7" key={item}>
                  <Check
                    aria-hidden
                    className="mt-1 size-5 shrink-0 site-dark:text-emerald-400 text-emerald-700"
                  />
                  {item}
                </li>
              ))}
            </ul>
          </SpotlightCard>
          <SpotlightCard className="p-8">
            <h2 className="font-semibold text-2xl">{t("featuresTitle")}</h2>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">
              {sector.features.map((item) => (
                <li
                  className="rounded-xl border border-border bg-background/40 p-4 font-medium"
                  key={item}
                >
                  {item}
                </li>
              ))}
            </ul>
          </SpotlightCard>
        </div>
      </Section>

      <Section className="pt-0">
        <h2 className="font-semibold text-2xl">{t("otherSectors")}</h2>
        <div className="mt-6 flex flex-wrap gap-3">
          {others.map((other) => (
            <SiteLink
              className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm hover:border-brand/60"
              href={`/sectors/${other}`}
              key={other}
            >
              {t(`items.${SECTORS[other]}.name`)}
              <ForwardArrow className="size-3.5" />
            </SiteLink>
          ))}
        </div>
      </Section>
      <FinalCta />
    </SiteShell>
  )
}

export async function PricingPage() {
  const t = await getTranslations("site.pages.pricing")
  return (
    <SiteShell>
      <PageHero eyebrow={t("eyebrow")} intro={t("intro")} title={t("title")} />
      <Section>
        <PricingPlans />
      </Section>
      <FinalCta />
    </SiteShell>
  )
}

export async function ContactPage() {
  const t = await getTranslations("site.pages.contact")
  const cards = [
    {
      icon: MessageCircle,
      title: t("whatsappTitle"),
      value: t("whatsappValue"),
      action: t("whatsappAction"),
      href: whatsappUrl(),
      ltr: true,
    },
    {
      icon: Mail,
      title: t("emailTitle"),
      value: t("emailValue"),
      action: t("emailAction"),
      href: `mailto:${SUPPORT_EMAIL}`,
      ltr: true,
    },
    {
      icon: Clock,
      title: t("hoursTitle"),
      value: t("hoursValue"),
    },
    {
      icon: MapPin,
      title: t("addressTitle"),
      value: t("addressValue"),
    },
  ]
  return (
    <SiteShell>
      <PageHero eyebrow={t("eyebrow")} intro={t("intro")} title={t("title")} />
      <Section>
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => (
            <SpotlightCard className="flex flex-col p-8" key={card.title}>
              <card.icon aria-hidden className="size-7 text-brand" />
              <h2 className="mt-5 font-semibold text-lg">{card.title}</h2>
              <p
                className="mt-2 flex-1 text-muted-foreground leading-7"
                dir={card.ltr ? "ltr" : undefined}
              >
                {card.value}
              </p>
              {card.href && (
                <a
                  className="mt-6 rounded-full bg-brand px-5 py-2.5 text-center font-semibold text-brand-foreground text-sm"
                  href={card.href}
                  rel="noopener"
                  target={card.href.startsWith("http") ? "_blank" : undefined}
                >
                  {card.action}
                </a>
              )}
            </SpotlightCard>
          ))}
        </div>
        <div className="mx-auto mt-12 max-w-2xl">
          <ContactForm />
        </div>
      </Section>
    </SiteShell>
  )
}
