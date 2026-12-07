import type { Metadata } from "next"
import { buildSiteMetadata } from "@/features/site/metadata"
import { ContentPage } from "@/features/site/pages"

export function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata("cookies", "/cookies")
}

export default function CookiesPage() {
  return <ContentPage page="cookies" />
}
