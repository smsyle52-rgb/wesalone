import type { ReactNode } from "react"
import { SiteLink } from "@/features/site/components/site-link"
import { cn } from "@/lib/utils"

/**
 * The primary call to action: a brand pill with Velora's moving shine. It is
 * a link, not a button, so it works without JavaScript and opens in a new
 * tab like any link.
 */
export function ShimmerLink({
  href,
  children,
  className,
}: {
  href: string
  children: ReactNode
  className?: string
}) {
  return (
    <SiteLink
      className={cn(
        "group/shimmer relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-full bg-brand px-7 py-3.5 font-semibold text-brand-foreground shadow-brand/40 shadow-xl transition-[transform,box-shadow] duration-300 hover:scale-[1.03] hover:shadow-2xl hover:shadow-brand/50 active:scale-[0.98]",
        className,
      )}
      href={href}
    >
      <span
        aria-hidden
        className="absolute inset-0 bg-[length:250%_100%] bg-[linear-gradient(110deg,transparent_30%,rgba(255,255,255,0.35)_50%,transparent_70%)] motion-safe:animate-shimmer"
      />
      <span className="relative">{children}</span>
    </SiteLink>
  )
}
