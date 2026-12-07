import { getTranslations } from "next-intl/server"
import { Hero } from "./components/hero"
import { LossCalculator } from "./components/loss-calculator"
import { Section, SectionHeading } from "./components/section-heading"
import {
  AiSection,
  ChannelsMarquee,
  DaySection,
  FaqSection,
  FinalCta,
  IntegrationsSection,
  PricingSection,
  SectorCards,
  StatsBar,
  StepsSection,
  StorySection,
  TeamSection,
  TrustSection,
  WhatsappSection,
} from "./components/sections"
import { SiteShell } from "./components/site-shell"

/** The public landing page at `/` for visitors who are not signed in. */
export async function HomePage() {
  const t = await getTranslations("site.problem")

  return (
    <SiteShell>
      <Hero />
      <div className="space-y-14 border-border border-y bg-card/20 py-12">
        <StatsBar />
        <ChannelsMarquee />
      </div>
      <Section id="problem">
        <SectionHeading
          description={t("description")}
          eyebrow={t("eyebrow")}
          title={t("title")}
        />
        <div className="mt-12">
          <LossCalculator
            labels={{
              messagesLabel: t("messagesLabel"),
              missedLabel: t("missedLabel"),
              orderLabel: t("orderLabel"),
              conversionLabel: t("conversionLabel"),
              lostTitle: t("lostTitle"),
              hoursTitle: t("hoursTitle"),
              note: t("note"),
              cta: t("cta"),
            }}
          />
        </div>
      </Section>
      <StepsSection />
      <SectorCards />
      <AiSection />
      <WhatsappSection />
      <TeamSection />
      <IntegrationsSection />
      <DaySection />
      <StorySection />
      <PricingSection />
      <TrustSection />
      <FaqSection />
      <FinalCta />
    </SiteShell>
  )
}
