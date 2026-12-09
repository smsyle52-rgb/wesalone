import type { MetadataRoute } from "next"

import { siteConfig } from "@/lib/site-config"

export const dynamic = "force-static"

const BASE = siteConfig.url

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // The signed-in app: nothing there for a crawler, and every page
      // answers with a redirect to sign in.
      disallow: ["/space/", "/admin", "/manage", "/account", "/api/", "/rpc"],
    },
    sitemap: `${BASE}/sitemap.xml`,
  }
}
