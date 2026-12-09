import type { MetadataRoute } from "next"

import { PUBLIC_PATHS } from "@/features/site/data"
import { siteConfig } from "@/lib/site-config"

export const dynamic = "force-static"

const BASE = siteConfig.url

/**
 * Every public page twice: Arabic at the bare URL and English behind
 * `?lang=en` (the middleware turns that into the locale cookie). Each entry
 * names both versions so a crawler links them as one page in two languages.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.flatMap((path) => {
    const ar = `${BASE}${path === "/" ? "" : path}`
    const en = `${BASE}${path}?lang=en`
    const shared = {
      changeFrequency: "weekly" as const,
      priority: path === "/" ? 1 : 0.7,
      alternates: { languages: { ar, en, "x-default": ar } },
    }
    return [
      { url: ar, ...shared },
      { url: en, ...shared },
    ]
  })
}
