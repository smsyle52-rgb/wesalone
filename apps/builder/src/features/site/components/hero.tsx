import { BadgeCheck, Check, MessageCircle } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { AnimatedGradientText } from "@/components/velora/animated-gradient-text"
import { AuroraBackground } from "@/components/velora/aurora-background"
import { BlurFade } from "@/components/velora/blur-fade"
import { GridPattern } from "@/components/velora/grid-pattern"
import { Particles } from "@/components/velora/particles"
import { WordRotate } from "@/components/velora/word-rotate"
import {
  SECTOR_SLUGS,
  SECTORS,
  type SectorCopy,
  whatsappUrl,
} from "@/features/site/data"
import { SectorSimulator } from "./sector-simulator"
import { ShimmerLink } from "./shimmer-link"

export async function Hero() {
  const t = await getTranslations("site")
  const sectors = SECTOR_SLUGS.map((slug) => ({
    slug,
    name: t(`sectors.items.${SECTORS[slug]}.name`),
    conversation: t.raw(
      `sectors.items.${SECTORS[slug]}.conversation`,
    ) as SectorCopy["conversation"],
  }))

  return (
    <section className="relative isolate overflow-hidden">
      <AuroraBackground intensity="medium" />
      <GridPattern
        className="absolute inset-0 -z-10 stroke-foreground/5 [mask-image:radial-gradient(70%_60%_at_50%_30%,white,transparent)]"
        height={56}
        width={56}
      />
      <Particles className="absolute inset-0 -z-10 text-brand" quantity={70} />
      <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 pt-14 pb-20 lg:grid-cols-[1.15fr_1fr] lg:px-8 lg:pt-20 lg:pb-28">
        <div className="text-center lg:text-start">
          <BlurFade>
            <span className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-4 py-1.5 font-medium text-brand text-sm backdrop-blur">
              <span aria-hidden className="relative flex size-2">
                <span className="absolute inline-flex size-full rounded-full bg-brand opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex size-2 rounded-full bg-brand" />
              </span>
              <BadgeCheck aria-hidden className="size-4" />
              {t("hero.badge")}
            </span>
          </BlurFade>
          <BlurFade delay={0.05}>
            {/* The H1 is one fixed sentence; the rotating channel line under
                it is decoration, hidden from screen readers and crawlers. */}
            <h1 className="mt-6 text-balance font-bold text-4xl leading-[1.25] tracking-tight sm:text-5xl lg:text-6xl">
              {t("hero.titleBefore")}{" "}
              <AnimatedGradientText>
                {t("hero.titleHighlight")}
              </AnimatedGradientText>
              <span className="sr-only"> {t("hero.titleAfter")}</span>
            </h1>
            <p
              aria-hidden
              className="text-balance font-bold text-4xl leading-[1.25] tracking-tight sm:text-5xl lg:text-6xl"
            >
              {t("hero.titleOn")}{" "}
              <WordRotate
                className="pb-2 text-brand"
                interval={2.2}
                words={t.raw("hero.rotating") as string[]}
              />
            </p>
          </BlurFade>
          <p className="mx-auto mt-6 max-w-2xl text-pretty text-lg text-muted-foreground leading-8 lg:mx-0">
            {t("hero.description")}
          </p>
          <BlurFade delay={0.15}>
            <div className="mt-9 flex flex-wrap justify-center gap-3 lg:justify-start">
              <ShimmerLink href="/auth/sign-up">
                {t("hero.primaryCta")}
              </ShimmerLink>
              <a
                className="inline-flex items-center gap-2 rounded-full border border-border bg-background/40 px-6 py-3.5 font-semibold backdrop-blur transition hover:border-emerald-500/60"
                href={whatsappUrl()}
                rel="noopener"
                target="_blank"
              >
                <MessageCircle
                  aria-hidden
                  className="size-5 site-dark:text-emerald-400 text-emerald-700"
                />
                {t("hero.whatsappCta")}
              </a>
            </div>
            <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-muted-foreground text-sm lg:justify-start">
              {(["point1", "point2", "point3"] as const).map((key) => (
                <li className="inline-flex items-center gap-1.5" key={key}>
                  <Check
                    aria-hidden
                    className="size-4 site-dark:text-emerald-400 text-emerald-700"
                  />
                  {t(`hero.${key}`)}
                </li>
              ))}
            </ul>
          </BlurFade>
        </div>
        <BlurFade delay={0.25} direction="none">
          <SectorSimulator
            labels={{
              label: t("simulator.label"),
              agentName: t("simulator.agentName"),
              online: t("simulator.online"),
              typing: t("simulator.typing"),
              inputPlaceholder: t("simulator.inputPlaceholder"),
            }}
            sectors={sectors}
          />
        </BlurFade>
      </div>
    </section>
  )
}
