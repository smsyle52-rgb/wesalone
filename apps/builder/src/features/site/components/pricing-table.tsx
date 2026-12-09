"use client"

import {
  Building2,
  Check,
  Coins,
  Layers,
  Users,
  UsersRound,
} from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { BorderBeam } from "@/components/velora/border-beam"
import { GlowingEffect } from "@/components/velora/glowing-effect"
import { SiteLink } from "@/features/site/components/site-link"
import { cn } from "@/lib/utils"

export type PricingTier = {
  slug: string
  name: string
  audience: string
  monthly: number | null
  yearly: number | null
  highlighted: boolean
  /** Each limit with its noun already pluralized for the count. */
  limits: Record<
    "channels" | "contacts" | "teamMembers" | "points",
    { value: number | null; label: string }
  >
  features: string[]
  cta: string
}

export type PricingLabels = {
  monthly: string
  yearly: string
  /** Already formatted with the best yearly saving, e.g. "Save 20%". */
  save: string
  billedYearly: string
  perMonth: string
  perYear: string
  includes: string
  popular: string
  business: { title: string; description: string; cta: string }
  trialNote: string
}

const limitIcons = {
  channels: Layers,
  contacts: UsersRound,
  teamMembers: Users,
  points: Coins,
} as const

/**
 * Velora-style pricing: a monthly/yearly switch, one card per self-serve
 * tier in price order, and the custom Business plan as a wide band below
 * so it does not squeeze the others. Limits sit under the price as a list
 * instead of one crowded sentence.
 */
export function PricingTable({
  tiers,
  business,
  labels,
  locale,
}: {
  tiers: PricingTier[]
  business: PricingTier | null
  labels: PricingLabels
  locale: string
}) {
  const [cycle, setCycle] = useState<"monthly" | "yearly">("monthly")
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : "en")

  return (
    <div>
      <div className="flex flex-col items-center gap-3">
        <div className="relative inline-flex rounded-full border border-border bg-card/60 p-1 backdrop-blur">
          {(["monthly", "yearly"] as const).map((value) => (
            <button
              aria-pressed={cycle === value}
              className={cn(
                "relative z-10 rounded-full px-5 py-2 font-medium text-sm transition-colors",
                cycle === value
                  ? "text-brand-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
              key={value}
              onClick={() => setCycle(value)}
              type="button"
            >
              {cycle === value && (
                <motion.span
                  className="absolute inset-0 -z-10 rounded-full bg-brand shadow-brand/30 shadow-lg"
                  layoutId="pricing-cycle"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                />
              )}
              {value === "monthly" ? labels.monthly : labels.yearly}
            </button>
          ))}
        </div>
        <span className="rounded-full bg-emerald-500/10 px-3 py-1 font-semibold site-dark:text-emerald-400 text-emerald-700 text-xs">
          {labels.save}
        </span>
      </div>

      <div className="mt-12 grid items-stretch gap-6 md:grid-cols-2 xl:grid-cols-4">
        {tiers.map((tier) => {
          const price = cycle === "yearly" ? tier.yearly : tier.monthly
          const showYearly = cycle === "yearly" && (tier.yearly ?? 0) > 0
          return (
            <article
              className={cn(
                "relative flex flex-col rounded-3xl border p-7 transition-transform duration-300",
                tier.highlighted
                  ? "border-brand/60 bg-gradient-to-b from-brand/15 to-card shadow-2xl shadow-brand/20 xl:-translate-y-3"
                  : "border-border bg-card/60 hover:-translate-y-1",
              )}
              key={tier.slug}
            >
              <GlowingEffect />
              {tier.highlighted && (
                <>
                  <span className="absolute start-1/2 -top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-brand px-3 py-1 font-semibold text-brand-foreground text-xs shadow-brand/30 shadow-lg rtl:translate-x-1/2">
                    {labels.popular}
                  </span>
                  <BorderBeam duration={8} size={120} />
                </>
              )}
              <p className="text-muted-foreground text-xs">{tier.audience}</p>
              <h3 className="mt-1 font-bold text-xl">{tier.name}</h3>

              <div className="mt-5 flex h-14 items-end gap-1" dir="ltr">
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    animate={{ opacity: 1, y: 0 }}
                    className="font-bold text-5xl tabular-nums tracking-tight"
                    exit={{ opacity: 0, y: -12 }}
                    initial={{ opacity: 0, y: 12 }}
                    key={`${tier.slug}-${cycle}`}
                    transition={{ duration: 0.25 }}
                  >
                    ${number.format(price ?? 0)}
                  </motion.span>
                </AnimatePresence>
                <span className="mb-1.5 text-muted-foreground text-sm">
                  {showYearly ? labels.perYear : labels.perMonth}
                </span>
              </div>
              <p className="mt-1 h-4 text-muted-foreground text-xs">
                {showYearly ? labels.billedYearly : ""}
              </p>

              <SiteLink
                className={cn(
                  "mt-6 rounded-full px-4 py-3 text-center font-semibold text-sm transition",
                  tier.highlighted
                    ? "bg-brand text-brand-foreground shadow-brand/30 shadow-lg hover:brightness-110"
                    : "border border-border hover:border-brand/60 hover:bg-brand/5",
                )}
                href="/auth/sign-up"
              >
                {tier.cta}
              </SiteLink>

              <ul className="mt-7 space-y-3 border-border border-t pt-6 text-sm">
                {(Object.keys(limitIcons) as (keyof typeof limitIcons)[]).map(
                  (key) => {
                    const Icon = limitIcons[key]
                    const { value, label } = tier.limits[key]
                    return (
                      <li className="flex items-center gap-3" key={key}>
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
                          <Icon aria-hidden className="size-4" />
                        </span>
                        <span>
                          <span className="font-semibold tabular-nums">
                            {value === null ? "∞" : number.format(value)}
                          </span>{" "}
                          <span className="text-muted-foreground">{label}</span>
                        </span>
                      </li>
                    )
                  },
                )}
              </ul>

              <p className="mt-7 font-semibold text-xs">{labels.includes}</p>
              <ul className="mt-3 flex-1 space-y-2.5 text-sm">
                {tier.features.map((feature) => (
                  <li className="flex items-start gap-2" key={feature}>
                    <Check
                      aria-hidden
                      className="mt-0.5 size-4 shrink-0 site-dark:text-emerald-400 text-emerald-700"
                    />
                    {feature}
                  </li>
                ))}
              </ul>
            </article>
          )
        })}
      </div>

      {business && (
        <div className="relative mt-6 flex flex-col items-start gap-6 overflow-hidden rounded-3xl border border-border bg-card/60 p-7 md:flex-row md:items-center">
          <GlowingEffect />
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand/10 text-brand">
            <Building2 aria-hidden className="size-6" />
          </span>
          <div className="flex-1">
            <h3 className="font-bold text-xl">
              {business.name} · {labels.business.title}
            </h3>
            <p className="mt-1 text-muted-foreground leading-7">
              {labels.business.description}
            </p>
          </div>
          <SiteLink
            className="shrink-0 rounded-full border border-border px-6 py-3 font-semibold text-sm transition hover:border-brand/60 hover:bg-brand/5"
            href="/contact"
          >
            {labels.business.cta}
          </SiteLink>
        </div>
      )}

      <p className="mt-8 text-center text-muted-foreground text-sm">
        {labels.trialNote}
      </p>
    </div>
  )
}
