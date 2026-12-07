import { WESAL_ONE_PLANS } from "@chatbotx.io/business"
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BarChart3,
  Bot,
  BrainCircuit,
  Building2,
  Car,
  Check,
  Cloud,
  EyeOff,
  FileStack,
  GitBranch,
  GraduationCap,
  Hand,
  Home,
  Inbox,
  KeyRound,
  Layers,
  Lock,
  type LucideIcon,
  Megaphone,
  MessageSquareQuote,
  Mic,
  PlugZap,
  QrCode,
  Repeat,
  Route,
  Scissors,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Stethoscope,
  Store,
  UserCheck,
  Users,
  UtensilsCrossed,
  Wrench,
} from "lucide-react"
import Link from "next/link"
import { getLocale, getTranslations } from "next-intl/server"
import { AnimatedGradientText } from "@/components/velora/animated-gradient-text"
import { BlurFade } from "@/components/velora/blur-fade"
import { BorderBeam } from "@/components/velora/border-beam"
import { GlowingEffect } from "@/components/velora/glowing-effect"
import { Marquee } from "@/components/velora/marquee"
import { Meteors } from "@/components/velora/meteors"
import { NumberTicker } from "@/components/velora/number-ticker"
import { SpotlightCard } from "@/components/velora/spotlight-card"
import { TextReveal } from "@/components/velora/text-reveal"
import { Timeline } from "@/components/velora/timeline"
import {
  SECTOR_SLUGS,
  SECTORS,
  type SectorSlug,
  type TitledItem,
  whatsappUrl,
} from "@/features/site/data"
import { cn } from "@/lib/utils"
import { IntegrationsBento } from "./integrations-bento"
import { LiveFeed, type LiveFeedItem } from "./live-feed"
import { Section, SectionHeading } from "./section-heading"
import { ShimmerLink } from "./shimmer-link"
import { JsonLd } from "./site-json-ld"

export const sectorIcons: Record<SectorSlug, LucideIcon> = {
  clinics: Stethoscope,
  education: GraduationCap,
  ecommerce: ShoppingBag,
  "real-estate": Home,
  restaurants: UtensilsCrossed,
  beauty: Scissors,
  automotive: Car,
  services: Building2,
}

/** Arrow that points "forward" in the current reading direction. */
export async function ForwardArrow({ className }: { className?: string }) {
  const locale = await getLocale()
  const Icon = locale === "ar" ? ArrowLeft : ArrowRight
  return <Icon aria-hidden className={cn("size-4", className)} />
}

function FeatureCards({
  items,
  icons,
}: {
  items: TitledItem[]
  icons: LucideIcon[]
}) {
  return (
    <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item, index) => {
        const Icon = icons[index % icons.length] ?? Sparkles
        return (
          <BlurFade delay={index * 0.05} key={item.title}>
            <SpotlightCard className="h-full p-6">
              <GlowingEffect />
              <span className="grid size-11 place-items-center rounded-xl bg-brand/15 text-brand transition-transform duration-300 group-hover/spotlight:-translate-y-0.5 group-hover/spotlight:scale-110">
                <Icon aria-hidden className="size-5" />
              </span>
              <h3 className="mt-5 font-semibold text-lg">{item.title}</h3>
              <p className="mt-2 text-muted-foreground leading-7">
                {item.description}
              </p>
            </SpotlightCard>
          </BlurFade>
        )
      })}
    </div>
  )
}

export async function StatsBar() {
  const t = await getTranslations("site.stats")
  const stats = [
    { value: 500, prefix: "+", label: t("companiesLabel") },
    { value: 3, label: t("channelsLabel") },
    { value: 8, label: t("sectorsLabel") },
  ]
  return (
    <div className="mx-auto grid max-w-5xl grid-cols-2 gap-6 px-5 lg:grid-cols-4">
      {stats.map((stat) => (
        <div className="text-center" key={stat.label}>
          <p className="font-bold text-4xl tabular-nums" dir="ltr">
            <NumberTicker prefix={stat.prefix} value={stat.value} />
          </p>
          <p className="mt-2 text-muted-foreground text-sm">{stat.label}</p>
        </div>
      ))}
      <div className="text-center">
        <p className="font-bold text-4xl" dir="ltr">
          {t("alwaysOnValue")}
        </p>
        <p className="mt-2 text-muted-foreground text-sm">
          {t("alwaysOnLabel")}
        </p>
      </div>
    </div>
  )
}

export async function ChannelsMarquee() {
  const t = await getTranslations("site")
  const names = [
    "WhatsApp",
    "Messenger",
    "Instagram",
    ...(t.raw("integrations.items") as string[]),
  ]
  return (
    <div className="mx-auto max-w-6xl px-5">
      <p className="mb-6 text-center text-muted-foreground text-sm">
        {t("logos.title")}
      </p>
      <Marquee fade pauseOnHover>
        {names.map((name) => (
          <span
            className="mx-2 rounded-full border border-border bg-card/50 px-5 py-2 font-medium text-sm"
            dir="ltr"
            key={name}
          >
            {name}
          </span>
        ))}
      </Marquee>
    </div>
  )
}

export async function StepsSection() {
  const t = await getTranslations("site.steps")
  const items = t.raw("items") as TitledItem[]
  const icons = [PlugZap, FileStack, Route, Bot]
  return (
    <Section id="how-it-works">
      <SectionHeading eyebrow={t("eyebrow")} title={t("title")} />
      <ol className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        {items.map((item, index) => {
          const Icon = icons[index] ?? Sparkles
          return (
            <li key={item.title}>
              <BlurFade delay={index * 0.08}>
                <div className="relative h-full rounded-2xl border border-border bg-card/50 p-6">
                  <GlowingEffect />
                  <AnimatedGradientText className="absolute end-5 top-4 font-bold text-5xl tabular-nums opacity-40">
                    {index + 1}
                  </AnimatedGradientText>
                  <Icon aria-hidden className="size-6 text-brand" />
                  <h3 className="mt-5 font-semibold text-lg">{item.title}</h3>
                  <p className="mt-2 text-muted-foreground leading-7">
                    {item.description}
                  </p>
                </div>
              </BlurFade>
            </li>
          )
        })}
      </ol>
    </Section>
  )
}

export async function SectorCards({ heading = true }: { heading?: boolean }) {
  const t = await getTranslations("site.sectors")
  return (
    <Section id="sectors">
      {heading && (
        <SectionHeading
          description={t("description")}
          eyebrow={t("eyebrow")}
          title={t("title")}
        />
      )}
      <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {SECTOR_SLUGS.map((slug, index) => {
          const Icon = sectorIcons[slug]
          const key = SECTORS[slug]
          return (
            <BlurFade delay={index * 0.04} key={slug}>
              <Link className="group block h-full" href={`/sectors/${slug}`}>
                <SpotlightCard className="flex h-full flex-col p-6 transition-colors group-hover:border-brand/50">
                  <GlowingEffect />
                  <Icon
                    aria-hidden
                    className="size-7 text-brand transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110"
                  />
                  <h3 className="mt-4 font-semibold">
                    {t(`items.${key}.name`)}
                  </h3>
                  <p className="mt-2 flex-1 text-muted-foreground text-sm leading-6">
                    {t(`items.${key}.short`)}
                  </p>
                  <span className="mt-4 inline-flex items-center gap-1 font-medium text-brand text-sm">
                    {t("learnMore")}
                    <ForwardArrow />
                  </span>
                </SpotlightCard>
              </Link>
            </BlurFade>
          )
        })}
      </div>
    </Section>
  )
}

export async function AiSection() {
  const [t, live] = await Promise.all([
    getTranslations("site.ai"),
    getTranslations("site.live"),
  ])
  return (
    <Section id="ai">
      <SectionHeading
        description={t("description")}
        eyebrow={t("eyebrow")}
        title={t("title")}
      />
      <div className="relative mt-14 grid items-center gap-10 overflow-hidden rounded-3xl border border-border bg-card/40 p-6 sm:p-10 lg:grid-cols-2">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 font-semibold site-dark:text-emerald-400 text-emerald-600 text-xs">
            <span aria-hidden className="relative flex size-2">
              <span className="absolute inline-flex size-full rounded-full bg-emerald-500 opacity-60 motion-safe:animate-ping" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
            {live("eyebrow")}
          </span>
          <h3 className="mt-4 text-balance font-bold text-2xl sm:text-3xl">
            {live("title")}
          </h3>
          <p className="mt-4 text-muted-foreground leading-8">
            {live("description")}
          </p>
        </div>
        <LiveFeed items={live.raw("items") as LiveFeedItem[]} />
        <BorderBeam duration={14} size={180} />
      </div>
      <FeatureCards
        icons={[BrainCircuit, Wrench, PlugZap, Mic, Users, Hand]}
        items={t.raw("items") as TitledItem[]}
      />
    </Section>
  )
}

export async function WhatsappSection() {
  const t = await getTranslations("site.whatsapp")
  return (
    <Section id="whatsapp">
      <SectionHeading
        description={t("description")}
        eyebrow={t("eyebrow")}
        title={t("title")}
      />
      <FeatureCards
        icons={[
          BadgeCheck,
          Megaphone,
          Repeat,
          GitBranch,
          MessageSquareQuote,
          QrCode,
        ]}
        items={t.raw("items") as TitledItem[]}
      />
    </Section>
  )
}

export async function TeamSection() {
  const t = await getTranslations("site.team")
  return (
    <Section id="team">
      <SectionHeading
        description={t("description")}
        eyebrow={t("eyebrow")}
        title={t("title")}
      />
      <FeatureCards
        icons={[Route, KeyRound, Layers, MessageSquareQuote, Inbox, BarChart3]}
        items={t.raw("items") as TitledItem[]}
      />
    </Section>
  )
}

export async function IntegrationsSection() {
  const t = await getTranslations("site.integrations")
  return (
    <Section id="integrations">
      <SectionHeading
        description={t("description")}
        eyebrow={t("eyebrow")}
        title={t("title")}
      />
      <BlurFade delay={0.1}>
        <IntegrationsBento
          copy={{
            cta: t("bento.cta"),
            channels: {
              name: t("bento.channels.name"),
              description: t("bento.channels.description"),
            },
            automations: {
              name: t("bento.automations.name"),
              description: t("bento.automations.description"),
            },
            developers: {
              name: t("developersTitle"),
              description: t("developersDescription"),
            },
            analytics: {
              name: t("bento.analytics.name"),
              description: t("bento.analytics.description"),
              chartLabel: t("bento.analytics.chartLabel"),
            },
            integrations: t.raw("items") as string[],
          }}
        />
      </BlurFade>
    </Section>
  )
}

export async function DaySection() {
  const t = await getTranslations("site.day")
  const items = t.raw("items") as { time: string; text: string }[]
  return (
    <Section id="day">
      <SectionHeading eyebrow={t("eyebrow")} title={t("title")} />
      <Timeline
        className="mx-auto mt-14 max-w-4xl"
        items={items.map((item) => ({
          title: (
            <span className="font-bold font-mono text-brand text-lg" dir="ltr">
              {item.time}
            </span>
          ),
          content: (
            <div className="rounded-2xl border border-border bg-card/50 p-5 text-lg leading-8">
              {item.text}
            </div>
          ),
        }))}
      />
    </Section>
  )
}

export async function StorySection() {
  const t = await getTranslations("site.story")
  const points = t.raw("points") as string[]
  return (
    <Section id="story">
      <div className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-brand-from/15 via-card to-brand-to/10 p-8 lg:p-14">
        <Store aria-hidden className="size-10 text-brand" />
        <p className="mt-6 font-semibold text-brand text-sm">{t("eyebrow")}</p>
        <h2 className="mt-3 max-w-2xl text-balance font-bold text-3xl sm:text-4xl">
          {t("title")}
        </h2>
        <TextReveal
          as="p"
          className="mt-6 max-w-3xl text-lg text-muted-foreground leading-8"
          stagger={0.02}
          text={t("body")}
        />
        <ul className="mt-8 grid gap-3 sm:grid-cols-3">
          {points.map((point) => (
            <li
              className="flex items-start gap-2 rounded-xl bg-background/40 p-4"
              key={point}
            >
              <Check
                aria-hidden
                className="mt-0.5 size-5 shrink-0 site-dark:text-emerald-400 text-emerald-600"
              />
              {point}
            </li>
          ))}
        </ul>
        <p className="mt-8 font-semibold">
          {t("name")}
          <span className="ms-2 font-normal text-muted-foreground text-sm">
            — {t("role")}
          </span>
        </p>
        <BorderBeam duration={12} size={160} />
      </div>
    </Section>
  )
}

export async function PricingPlans() {
  const [t, locale] = await Promise.all([getTranslations("plans"), getLocale()])
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-5">
      {WESAL_ONE_PLANS.map((plan) => (
        <article
          className={cn(
            "relative flex flex-col overflow-hidden rounded-2xl border p-6",
            plan.highlighted
              ? "border-brand bg-brand/10"
              : "border-border bg-card/50",
          )}
          key={plan.slug}
        >
          <GlowingEffect />
          {plan.highlighted && (
            <>
              <span className="mb-4 w-fit rounded-full bg-brand px-3 py-1 font-semibold text-brand-foreground text-xs">
                {t("recommended")}
              </span>
              <BorderBeam duration={8} size={100} />
            </>
          )}
          <h3 className="font-bold text-xl">
            {locale === "ar" ? plan.nameAr : plan.nameEn}
          </h3>
          <div className="mt-4">
            {plan.priceMonthlyUsd === null ? (
              <span className="font-bold text-3xl">{t("custom")}</span>
            ) : (
              <>
                <span className="font-bold text-4xl" dir="ltr">
                  ${plan.priceMonthlyUsd}
                </span>
                <span className="text-muted-foreground text-sm">
                  {t("perMonth")}
                </span>
              </>
            )}
          </div>
          <p className="mt-4 text-muted-foreground text-xs leading-6">
            {plan.limits.channels === null
              ? t("summaryCustom")
              : t("summary", {
                  channels: plan.limits.channels,
                  contacts: plan.limits.contacts ?? "∞",
                  teamMembers: plan.limits.teamMembers ?? "∞",
                  points: plan.monthlyPoints ?? "∞",
                })}
          </p>
          <ul className="mt-6 flex-1 space-y-3 text-sm">
            {plan.features.map((feature) => (
              <li className="flex gap-2" key={feature}>
                <Check
                  aria-hidden
                  className="size-4 shrink-0 site-dark:text-emerald-400 text-emerald-600"
                />
                {t(`features.${feature}`)}
              </li>
            ))}
          </ul>
          <Link
            className={cn(
              "mt-7 rounded-full px-4 py-3 text-center font-semibold text-sm",
              plan.highlighted
                ? "bg-brand text-brand-foreground"
                : "border border-border hover:bg-card",
            )}
            href={plan.priceMonthlyUsd === null ? "/contact" : "/auth/sign-up"}
          >
            {plan.priceMonthlyUsd === null && t("contactSales")}
            {plan.priceMonthlyUsd === 0 && t("selectFree")}
            {typeof plan.priceMonthlyUsd === "number" &&
              plan.priceMonthlyUsd > 0 &&
              t("selectPlan")}
          </Link>
        </article>
      ))}
    </div>
  )
}

export async function PricingSection() {
  const t = await getTranslations("site.pricing")
  return (
    <Section id="pricing">
      <SectionHeading
        description={t("description")}
        eyebrow={t("eyebrow")}
        title={t("title")}
      />
      <div className="mt-14">
        <PricingPlans />
      </div>
    </Section>
  )
}

export async function TrustSection() {
  const t = await getTranslations("site.trust")
  return (
    <Section id="trust">
      <SectionHeading
        description={t("description")}
        eyebrow={t("eyebrow")}
        title={t("title")}
      />
      <FeatureCards
        icons={[BadgeCheck, Cloud, Lock, ShieldCheck, EyeOff, UserCheck]}
        items={t.raw("items") as TitledItem[]}
      />
      <div className="mt-10 text-center">
        <Link
          className="inline-flex items-center gap-2 font-semibold text-brand"
          href="/trust"
        >
          {t("more")}
          <ForwardArrow />
        </Link>
      </div>
    </Section>
  )
}

export async function FaqSection() {
  const t = await getTranslations("site.faq")
  const items = t.raw("items") as { q: string; a: string }[]
  return (
    <Section id="faq">
      <SectionHeading eyebrow={t("eyebrow")} title={t("title")} />
      <div className="mx-auto mt-12 max-w-3xl divide-y divide-border rounded-2xl border border-border bg-card/40">
        {items.map((item) => (
          <details className="group px-6 py-5" key={item.q}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
              {item.q}
              <span
                aria-hidden
                className="text-brand text-xl transition-transform group-open:rotate-45"
              >
                +
              </span>
            </summary>
            <p className="mt-3 text-muted-foreground leading-7">{item.a}</p>
          </details>
        ))}
      </div>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: items.map((item) => ({
            "@type": "Question",
            name: item.q,
            acceptedAnswer: { "@type": "Answer", text: item.a },
          })),
        }}
      />
    </Section>
  )
}

export async function FinalCta() {
  const t = await getTranslations("site.cta")
  const prompt = t("aiPrompt")
  const assistants = [
    {
      name: "ChatGPT",
      href: `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`,
    },
    {
      name: "Perplexity",
      href: `https://www.perplexity.ai/search?q=${encodeURIComponent(prompt)}`,
    },
    {
      name: "Claude",
      href: `https://claude.ai/new?q=${encodeURIComponent(prompt)}`,
    },
  ]
  return (
    <Section>
      <div className="relative overflow-hidden rounded-3xl border border-brand/40 bg-gradient-to-br from-brand-from/30 via-background to-brand-to/25 px-6 py-16 text-center lg:py-20">
        <Meteors number={18} />
        <h2 className="mx-auto max-w-2xl text-balance font-bold text-3xl sm:text-5xl">
          {t("title")}
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-lg text-muted-foreground">
          {t("description")}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ShimmerLink href="/auth/sign-up">{t("primary")}</ShimmerLink>
          <a
            className="rounded-full border border-border bg-background/40 px-7 py-3.5 font-semibold"
            href={whatsappUrl()}
            rel="noopener"
            target="_blank"
          >
            {t("whatsapp")}
          </a>
        </div>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-2 text-muted-foreground text-sm">
          <Sparkles aria-hidden className="size-4 text-brand" />
          {t("askAi")}
          {assistants.map((assistant) => (
            <a
              className="rounded-full border border-border px-3 py-1 hover:text-foreground"
              href={assistant.href}
              key={assistant.name}
              rel="noopener"
              target="_blank"
            >
              {assistant.name}
            </a>
          ))}
        </div>
        <BorderBeam duration={9} size={200} />
      </div>
    </Section>
  )
}
