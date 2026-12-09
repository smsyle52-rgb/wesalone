"use client"

import {
  SiGooglecalendar,
  SiGooglesheets,
  SiInstagram,
  SiMake,
  SiMessenger,
  SiWhatsapp,
} from "@icons-pack/react-simple-icons"
import {
  Bell,
  Bot,
  CalendarClock,
  GitBranch,
  Megaphone,
  QrCode,
  Repeat,
  Tag,
} from "lucide-react"
import { motion } from "motion/react"
import Image from "next/image"
import { type ReactNode, type Ref, useId, useRef } from "react"
import { AnimatedBeam } from "@/components/velora/animated-beam"
import { BentoCard, BentoGrid } from "@/components/velora/bento-grid"
import { Marquee } from "@/components/velora/marquee"
import { OrbitingCircles } from "@/components/velora/orbiting-circles"
import { cn } from "@/lib/utils"

type CardCopy = { name: string; description: string }

export type IntegrationsBentoCopy = {
  cta: string
  channels: CardCopy
  automations: CardCopy
  developers: CardCopy
  analytics: CardCopy & { chartLabel: string }
  integrations: string[]
}

/**
 * Velora's feature bento, told as Wesal One: channels beaming into the AI
 * employee and out to your tools, orbiting automations, a developer marquee
 * and a chart that draws itself.
 */
export function IntegrationsBento({ copy }: { copy: IntegrationsBentoCopy }) {
  return (
    <BentoGrid className="mt-14 md:grid-cols-3">
      <BentoCard
        {...copy.channels}
        background={<ChannelsVisual />}
        className="md:col-span-2"
        cta={copy.cta}
        href="/channels"
      />
      <BentoCard
        {...copy.automations}
        background={<AutomationsVisual />}
        cta={copy.cta}
        href="/features"
      />
      <BentoCard
        {...copy.developers}
        background={<DevelopersVisual items={copy.integrations} />}
      />
      <BentoCard
        background={<AnalyticsVisual label={copy.analytics.chartLabel} />}
        className="md:col-span-2"
        description={copy.analytics.description}
        name={copy.analytics.name}
      />
    </BentoGrid>
  )
}

function Node({
  ref,
  className,
  children,
}: {
  ref?: Ref<HTMLDivElement>
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        "z-10 grid size-11 place-items-center rounded-full border bg-card shadow-foreground/5 shadow-md sm:size-12 [&_svg]:size-5",
        className,
      )}
      ref={ref}
    >
      {children}
    </div>
  )
}

function ChannelsVisual() {
  const container = useRef<HTMLDivElement>(null)
  const hub = useRef<HTMLDivElement>(null)
  const whatsapp = useRef<HTMLDivElement>(null)
  const messenger = useRef<HTMLDivElement>(null)
  const instagram = useRef<HTMLDivElement>(null)
  const sheets = useRef<HTMLDivElement>(null)
  const calendar = useRef<HTMLDivElement>(null)
  const make = useRef<HTMLDivElement>(null)
  // Messages flow in from the channels, and data flows out to the tools.
  const beams = [
    { id: "wa", from: whatsapp, to: hub, curvature: -40, delay: 0 },
    { id: "ms", from: messenger, to: hub, curvature: 0, delay: 0.8 },
    { id: "ig", from: instagram, to: hub, curvature: 40, delay: 1.6 },
    { id: "gs", from: hub, to: sheets, curvature: -40, delay: 0.4 },
    { id: "gc", from: hub, to: calendar, curvature: 0, delay: 1.2 },
    { id: "mk", from: hub, to: make, curvature: 40, delay: 2 },
  ]

  return (
    <div
      aria-hidden
      className="absolute inset-x-0 top-0 h-60 px-6 pt-6 sm:px-16"
    >
      <div
        className="relative flex h-full items-center justify-between"
        dir="ltr"
        ref={container}
      >
        <div className="flex h-full flex-col justify-between py-2">
          <Node className="text-[#25D366]" ref={whatsapp}>
            <SiWhatsapp />
          </Node>
          <Node
            className="-translate-x-2 text-[#0084FF] sm:-translate-x-6"
            ref={messenger}
          >
            <SiMessenger />
          </Node>
          <Node className="text-[#E4405F]" ref={instagram}>
            <SiInstagram />
          </Node>
        </div>
        <div
          className="relative z-10 grid size-16 place-items-center rounded-2xl border-2 border-cyan-400/50 bg-[#0b1020] shadow-cyan-400/30 shadow-xl sm:size-20"
          ref={hub}
        >
          <span className="absolute inset-0 rounded-2xl bg-cyan-400/20 [animation-duration:2.5s] motion-safe:animate-ping" />
          <Image
            alt=""
            className="relative h-8 w-auto sm:h-10"
            height={498}
            src="/assets/wesal/wesal-w.png"
            width={742}
          />
        </div>
        <div className="flex h-full flex-col justify-between py-2">
          <Node className="text-[#34A853]" ref={sheets}>
            <SiGooglesheets />
          </Node>
          <Node
            className="translate-x-2 text-[#4285F4] sm:translate-x-6"
            ref={calendar}
          >
            <SiGooglecalendar />
          </Node>
          <Node className="text-foreground" ref={make}>
            <SiMake />
          </Node>
        </div>
        {beams.map((beam) => (
          <AnimatedBeam
            containerRef={container}
            curvature={beam.curvature}
            delay={beam.delay}
            duration={4}
            fromRef={beam.from}
            gradientStartColor="var(--brand-from)"
            gradientStopColor="var(--brand-to)"
            key={beam.id}
            pathOpacity={0.3}
            pathWidth={2.5}
            toRef={beam.to}
          />
        ))}
      </div>
    </div>
  )
}

function Satellite({ children }: { children: ReactNode }) {
  return (
    <div className="grid size-full place-items-center rounded-full border bg-card text-muted-foreground shadow-sm [&_svg]:size-4">
      {children}
    </div>
  )
}

function AutomationsVisual() {
  return (
    <div
      aria-hidden
      className="absolute inset-x-0 top-0 flex h-64 items-center justify-center"
    >
      <div className="grid size-14 place-items-center rounded-full border border-brand/30 bg-brand/10 text-brand shadow-brand/20 shadow-lg">
        <Bot className="size-6" />
      </div>
      <OrbitingCircles duration={16} iconSize={32} radius={56}>
        <Satellite>
          <Bell />
        </Satellite>
        <Satellite>
          <Repeat />
        </Satellite>
        <Satellite>
          <Tag />
        </Satellite>
      </OrbitingCircles>
      <OrbitingCircles duration={28} iconSize={36} radius={100} reverse>
        <Satellite>
          <Megaphone />
        </Satellite>
        <Satellite>
          <GitBranch />
        </Satellite>
        <Satellite>
          <CalendarClock />
        </Satellite>
        <Satellite>
          <QrCode />
        </Satellite>
      </OrbitingCircles>
    </div>
  )
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-background px-3 py-1 font-medium text-muted-foreground text-xs">
      <span className="size-1.5 rounded-full bg-brand" />
      {children}
    </span>
  )
}

function DevelopersVisual({ items }: { items: string[] }) {
  const half = Math.ceil(items.length / 2)
  const rows = [
    { id: "a", list: items.slice(0, half), reverse: false, duration: "30s" },
    { id: "b", list: items.slice(half), reverse: true, duration: "34s" },
    { id: "c", list: [...items].reverse(), reverse: false, duration: "38s" },
  ]
  return (
    <div
      aria-hidden
      className="absolute inset-x-0 top-0 flex h-60 flex-col gap-2.5 pt-8"
    >
      {rows.map((row) => (
        <Marquee
          className="[--gap:0.5rem]"
          key={row.id}
          reverse={row.reverse}
          style={{ "--duration": row.duration } as React.CSSProperties}
        >
          {row.list.map((item) => (
            <Chip key={item}>{item}</Chip>
          ))}
        </Marquee>
      ))}
    </div>
  )
}

// A rising week, drawn as a shape rather than reported as a number.
const SERIES = [14, 18, 16, 24, 22, 30, 28, 35, 40, 37, 46, 52]

function AnalyticsVisual({ label }: { label: string }) {
  const id = useId()
  const w = 300
  const h = 110
  const max = Math.max(...SERIES)
  const points = SERIES.map(
    (v, i) =>
      [(i / (SERIES.length - 1)) * w, h - (v / max) * (h - 12)] as const,
  )
  const line = points
    .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ")

  return (
    <div
      aria-hidden
      className="absolute inset-x-0 top-0 flex h-60 flex-col gap-4 p-6"
    >
      <p className="font-medium text-muted-foreground text-xs">{label}</p>
      <svg
        className="w-full flex-1 overflow-visible"
        preserveAspectRatio="none"
        viewBox={`0 0 ${w} ${h}`}
      >
        <title>{label}</title>
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop
              offset="0%"
              style={{ stopColor: "var(--brand)", stopOpacity: 0.3 }}
            />
            <stop
              offset="100%"
              style={{ stopColor: "var(--brand)", stopOpacity: 0 }}
            />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line
            className="stroke-border"
            key={f}
            strokeDasharray="3 4"
            vectorEffect="non-scaling-stroke"
            x1="0"
            x2={w}
            y1={h * f}
            y2={h * f}
          />
        ))}
        <motion.path
          d={`${line} L${w} ${h} L0 ${h} Z`}
          fill={`url(#${id})`}
          initial={{ opacity: 0 }}
          transition={{ duration: 1, delay: 0.8 }}
          viewport={{ once: true }}
          whileInView={{ opacity: 1 }}
        />
        <motion.path
          className="stroke-brand"
          d={line}
          fill="none"
          initial={{ pathLength: 0 }}
          strokeLinejoin="round"
          strokeWidth="2"
          transition={{ duration: 1.6, ease: "easeOut" }}
          vectorEffect="non-scaling-stroke"
          viewport={{ once: true }}
          whileInView={{ pathLength: 1 }}
        />
      </svg>
    </div>
  )
}
