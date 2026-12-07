import type { Metadata } from "next"
import { buildSiteMetadata } from "@/features/site/metadata"
import { ContentPage } from "@/features/site/pages"

export function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata("about", "/about")
}

export default function AboutPage() {
  return <ContentPage page="about" />
}
