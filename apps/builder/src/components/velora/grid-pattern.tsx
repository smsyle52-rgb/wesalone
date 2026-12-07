// Velora UI (MIT) — see ./LICENSE. Copied unchanged unless noted.
import { useId } from "react"

import { cn } from "@/lib/utils"

interface GridPatternProps extends React.SVGProps<SVGSVGElement> {
  height?: number
  /** Cells to fill, as [col, row] pairs */
  squares?: [number, number][]
  strokeDasharray?: string
  width?: number
  x?: number
  y?: number
}

export function GridPattern({
  width = 40,
  height = 40,
  x = -1,
  y = -1,
  strokeDasharray = "0",
  squares,
  className,
  ...props
}: GridPatternProps) {
  const id = useId()

  return (
    <svg
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 size-full fill-muted/40 stroke-border",
        className,
      )}
      data-slot="grid-pattern"
      {...props}
    >
      <defs>
        <pattern
          height={height}
          id={id}
          patternUnits="userSpaceOnUse"
          width={width}
          x={x}
          y={y}
        >
          <path
            d={`M.5 ${height}V.5H${width}`}
            fill="none"
            strokeDasharray={strokeDasharray}
          />
        </pattern>
      </defs>
      <rect fill={`url(#${id})`} height="100%" strokeWidth={0} width="100%" />
      {squares && (
        <svg className="overflow-visible" x={x} y={y}>
          {squares.map(([sx, sy]) => (
            <rect
              height={height - 1}
              key={`${sx}-${sy}`}
              strokeWidth="0"
              width={width - 1}
              x={sx * width + 1}
              y={sy * height + 1}
            />
          ))}
        </svg>
      )}
    </svg>
  )
}

interface DotPatternProps extends React.SVGProps<SVGSVGElement> {
  cr?: number
  cx?: number
  cy?: number
  height?: number
  width?: number
}

export function DotPattern({
  width = 20,
  height = 20,
  cx = 1,
  cy = 1,
  cr = 1,
  className,
  ...props
}: DotPatternProps) {
  const id = useId()

  return (
    <svg
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 size-full fill-muted-foreground/30",
        className,
      )}
      data-slot="dot-pattern"
      {...props}
    >
      <defs>
        <pattern
          height={height}
          id={id}
          patternUnits="userSpaceOnUse"
          width={width}
        >
          <circle cx={cx} cy={cy} r={cr} />
        </pattern>
      </defs>
      <rect fill={`url(#${id})`} height="100%" strokeWidth={0} width="100%" />
    </svg>
  )
}
