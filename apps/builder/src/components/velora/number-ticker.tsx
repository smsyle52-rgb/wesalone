// Velora UI (MIT) — see ./LICENSE. Copied unchanged unless noted.
"use client"

import {
  useInView,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react"
import { useEffect, useRef } from "react"

import { cn } from "@/lib/utils"

interface NumberTickerProps extends React.HTMLAttributes<HTMLSpanElement> {
  decimalPlaces?: number
  /** Seconds to wait after entering the viewport */
  delay?: number
  prefix?: string
  startValue?: number
  suffix?: string
  value: number
}

export function NumberTicker({
  value,
  startValue = 0,
  delay = 0,
  decimalPlaces = 0,
  prefix = "",
  suffix = "",
  className,
  ...props
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const motionValue = useMotionValue(startValue)
  const springValue = useSpring(motionValue, {
    damping: 60,
    stiffness: 100,
  })
  const isInView = useInView(ref, { once: true, margin: "0px 0px -10% 0px" })
  const reducedMotion = useReducedMotion()

  const format = (n: number) =>
    `${prefix}${Intl.NumberFormat("en-US", {
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces,
    }).format(n)}${suffix}`

  useEffect(() => {
    if (!isInView) {
      return
    }
    if (reducedMotion) {
      // jump() on the source alone still makes the spring follow it,
      // so jump the spring too to skip the count-up entirely
      motionValue.jump(value)
      springValue.jump(value)
      return
    }
    const timeout = setTimeout(() => motionValue.set(value), delay * 1000)
    return () => clearTimeout(timeout)
  }, [isInView, reducedMotion, motionValue, springValue, value, delay])

  useEffect(
    () =>
      springValue.on("change", (latest) => {
        if (ref.current) {
          ref.current.textContent = format(latest)
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [springValue, format],
  )

  return (
    <span
      className={cn("inline-block tabular-nums", className)}
      data-slot="number-ticker"
      {...props}
    >
      <span className="sr-only">{format(value)}</span>
      <span aria-hidden ref={ref}>
        {format(startValue)}
      </span>
    </span>
  )
}
