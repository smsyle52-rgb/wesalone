import type { Metadata } from "next"
import { buildSiteMetadata } from "@/features/site/metadata"
import { ContentPage } from "@/features/site/pages"

export function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata("privacy", "/privacy")
}

export default function PrivacyPage() {
  return <ContentPage page="privacy" />
}
