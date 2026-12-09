"use client"

import { useLocale } from "next-intl"
import { useId, useState } from "react"
import { SiteLink } from "@/features/site/components/site-link"

type Labels = {
  messagesLabel: string
  missedLabel: string
  orderLabel: string
  conversionLabel: string
  lostTitle: string
  hoursTitle: string
  note: string
  cta: string
}

/** Rough monthly cost of late or missed replies, for the "problem" section. */
export function LossCalculator({ labels }: { labels: Labels }) {
  const locale = useLocale()
  const [messages, setMessages] = useState(150)
  const [missed, setMissed] = useState(30)
  const [order, setOrder] = useState(25)
  const [conversion, setConversion] = useState(15)

  const lost = Math.round(
    messages * 30 * (missed / 100) * (conversion / 100) * order,
  )
  // About two minutes of a person's time per reply.
  const hours = Math.round((messages * 30 * 2) / 60)
  const format = (value: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : "en-US").format(
      value,
    )

  return (
    <div className="grid gap-8 rounded-3xl border border-border bg-card/60 p-6 backdrop-blur lg:grid-cols-2 lg:p-10">
      <div className="space-y-6">
        <Slider
          label={labels.messagesLabel}
          max={2000}
          min={10}
          onChange={setMessages}
          step={10}
          value={messages}
          valueLabel={format(messages)}
        />
        <Slider
          label={labels.missedLabel}
          max={80}
          min={5}
          onChange={setMissed}
          value={missed}
          valueLabel={`${format(missed)}%`}
        />
        <Slider
          label={labels.orderLabel}
          max={500}
          min={1}
          onChange={setOrder}
          value={order}
          valueLabel={`$${format(order)}`}
        />
        <Slider
          label={labels.conversionLabel}
          max={60}
          min={1}
          onChange={setConversion}
          value={conversion}
          valueLabel={`${format(conversion)}%`}
        />
      </div>
      <div className="flex flex-col justify-center gap-6 rounded-2xl bg-gradient-to-br from-brand-from/20 via-brand-via/10 to-brand-to/20 p-6 text-center">
        <div>
          <p className="text-muted-foreground text-sm">{labels.lostTitle}</p>
          <p
            aria-live="polite"
            className="mt-2 font-bold site-dark:text-red-400 text-5xl text-red-600 tabular-nums"
          >
            ${format(lost)}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-sm">{labels.hoursTitle}</p>
          <p className="mt-2 font-bold text-3xl text-brand tabular-nums">
            {format(hours)}
          </p>
        </div>
        <SiteLink
          className="mx-auto rounded-full bg-brand px-6 py-3 font-semibold text-brand-foreground"
          href="/auth/sign-up"
        >
          {labels.cta}
        </SiteLink>
        <p className="text-muted-foreground text-xs">{labels.note}</p>
      </div>
    </div>
  )
}

function Slider({
  label,
  value,
  valueLabel,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string
  value: number
  valueLabel: string
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
}) {
  const id = useId()
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-4 text-sm">
        <label htmlFor={id}>{label}</label>
        <span className="font-semibold text-brand tabular-nums">
          {valueLabel}
        </span>
      </div>
      <input
        className="w-full accent-[var(--brand)]"
        id={id}
        max={max}
        min={min}
        onChange={(event) => onChange(Number(event.target.value))}
        step={step}
        type="range"
        value={value}
      />
    </div>
  )
}
