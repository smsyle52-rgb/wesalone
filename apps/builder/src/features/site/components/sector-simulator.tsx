"use client"

import { CheckCheck } from "lucide-react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { useEffect, useState } from "react"
import { IphoneMockup } from "@/components/velora/iphone-mockup"
import type { SectorCopy } from "@/features/site/data"
import { cn } from "@/lib/utils"

type SimulatorSector = {
  slug: string
  name: string
  conversation: SectorCopy["conversation"]
}

/**
 * The hero's live demo: pick an industry and watch the AI employee handle a
 * real-looking WhatsApp conversation for it. Messages arrive one by one with
 * a typing indicator; under reduced motion the whole thread shows at once.
 */
export function SectorSimulator({
  sectors,
  labels,
}: {
  sectors: SimulatorSector[]
  labels: {
    label: string
    agentName: string
    online: string
    typing: string
    inputPlaceholder: string
  }
}) {
  const reduced = useReducedMotion()
  const [active, setActive] = useState(0)
  const [shown, setShown] = useState(0)
  const conversation = sectors[active]?.conversation ?? []

  useEffect(() => {
    if (reduced) {
      setShown(conversation.length)
      return
    }
    setShown(0)
    const timers = conversation.map((_, index) =>
      window.setTimeout(() => setShown(index + 1), 700 + index * 1500),
    )
    const next = window.setTimeout(
      () => setActive((value) => (value + 1) % sectors.length),
      700 + conversation.length * 1500 + 3500,
    )
    return () => {
      for (const timer of timers) {
        window.clearTimeout(timer)
      }
      window.clearTimeout(next)
    }
  }, [conversation, reduced, sectors.length])

  const nextIsAgent = conversation[shown]?.from === "agent"

  return (
    <div className="flex flex-col items-center gap-5">
      <div
        aria-label={labels.label}
        className="flex max-w-md flex-wrap justify-center gap-2"
        role="tablist"
      >
        {sectors.map((sector, index) => (
          <button
            aria-selected={index === active}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition-colors",
              index === active
                ? "border-brand bg-brand text-brand-foreground"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
            key={sector.slug}
            onClick={() => setActive(index)}
            role="tab"
            type="button"
          >
            {sector.name}
          </button>
        ))}
      </div>

      <IphoneMockup className="w-[19rem]">
        <div className="flex h-full flex-col bg-[#0b141a] pt-10 text-[13px]">
          <div className="flex items-center gap-2 bg-[#202c33] px-3 py-2.5">
            <span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-brand-from to-brand-to font-bold text-white text-xs">
              W
            </span>
            <div className="leading-tight">
              <p className="font-semibold text-white">{labels.agentName}</p>
              <p className="text-[#8696a0] text-[11px]">
                {shown < conversation.length && nextIsAgent
                  ? labels.typing
                  : labels.online}
              </p>
            </div>
          </div>

          <div className="flex flex-1 flex-col gap-2 overflow-hidden px-3 py-4">
            <AnimatePresence initial={false} mode="popLayout">
              {conversation.slice(0, shown).map((message) => (
                <motion.div
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  className={cn(
                    "max-w-[82%] rounded-lg px-2.5 py-1.5 text-white leading-5 shadow",
                    message.from === "agent"
                      ? "self-start bg-[#005c4b]"
                      : "self-end bg-[#202c33]",
                  )}
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  key={`${active}-${message.text}`}
                >
                  {message.text}
                  {message.from === "agent" && (
                    <CheckCheck
                      aria-hidden
                      className="ms-1 inline size-3.5 text-[#53bdeb]"
                    />
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <div className="m-2 rounded-full bg-[#202c33] px-4 py-2 text-[#8696a0]">
            {labels.inputPlaceholder}
          </div>
        </div>
      </IphoneMockup>
    </div>
  )
}
