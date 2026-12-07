import type { MetadataRoute } from "next"

import { PUBLIC_PATHS } from "@/features/site/data"
import { siteConfig } from "@/lib/site-config"

export const dynamic = "force-static"

const BASE = siteConfig.url

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.map((path) => ({
    url: `${BASE}${path === "/" ? "" : path}`,
    changeFrequency: "weekly" as const,
    priority: path === "/" ? 1 : 0.7,
    alternates: {
      languages: {
        ar: `${BASE}${path === "/" ? "" : path}`,
        en: `${BASE}${path}?lang=en`,
      },
    },
  }))
}
