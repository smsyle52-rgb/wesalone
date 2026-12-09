"use client"

import { cn } from "@chatbotx.io/ui/lib/utils"
import Image from "next/image"
import { useEffect, useState } from "react"
import { useTenantSettings } from "@/features/tenant"
import { useCurrentTheme } from "@/hooks/use-current-theme"

// The default Wesal icon is full-colour on its own dark tile, so it must not be
// inverted in dark mode like a monochrome tenant favicon.
const DEFAULT_ICON_PATH = "/brand/wesal-icon.png"

type BrandIconProps = {
  alt?: string
  className?: string
}

export const BrandIcon = ({
  alt = "Brand Icon",
  className,
}: BrandIconProps) => {
  const currentTheme = useCurrentTheme()
  const [mounted, setMounted] = useState(false)
  const { logoLightUrl, logoDarkUrl, faviconUrl } = useTenantSettings()

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted) {
    return <div className={cn(className, "h-8 w-auto")} />
  }

  const logoUrl = currentTheme === "dark" ? logoLightUrl : logoDarkUrl

  return (
    <>
      {/* Logo - shown when expanded */}
      <Image
        alt={alt}
        className={cn(
          className,
          "brand-expanded h-8 w-auto group-data-[collapsible=icon]:hidden",
        )}
        height={5}
        src={logoUrl}
        width={10}
      />
      {/* Icon - shown when collapsed */}
      <Image
        alt={alt}
        className={cn(
          className,
          "brand-collapsed hidden h-8 w-(--sidebar-width-icon) group-data-[collapsible=icon]:block",
          !faviconUrl.endsWith(DEFAULT_ICON_PATH) && "dark:invert",
        )}
        height={5}
        loading="eager"
        src={faviconUrl}
        width={10}
      />
    </>
  )
}
