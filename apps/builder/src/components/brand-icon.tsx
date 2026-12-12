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

  // Wesal: the Wesal One icon is full-colour and keeps its own pixels; any
  // other favicon is treated as a black glyph that needs inverting on dark.
  const invertFavicon = !faviconUrl.endsWith(DEFAULT_ICON_PATH)
  const logoUrl = currentTheme === "dark" ? logoLightUrl : logoDarkUrl

  // Tenant logos are uploads of any size and aspect ratio, sized here by CSS
  // (`h-8 w-auto`). Through the optimizer, `width` picks the srcset entry, so a
  // small `width` downscales the logo to a few pixels and the browser upscales
  // it back blurry. Serve the original file, as the branding settings preview does.

  return (
    <>
      {/* Logo - shown when expanded */}
      <Image
        alt={alt}
        className={cn(
          className,
          "brand-expanded h-8 w-auto max-w-40 object-contain object-left group-data-[collapsible=icon]:hidden",
        )}
        height={32}
        src={logoUrl}
        unoptimized={true}
        width={128}
      />
      {/* Icon - shown when collapsed */}
      <Image
        alt={alt}
        className={cn(
          className,
          "brand-collapsed hidden size-8 rounded-md object-contain group-data-[collapsible=icon]:block",
          invertFavicon && "dark:invert",
        )}
        height={32}
        loading="eager"
        src={faviconUrl}
        unoptimized={true}
        width={32}
      />
    </>
  )
}
