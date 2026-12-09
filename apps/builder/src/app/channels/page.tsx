import type { Metadata } from "next"
import { buildSiteMetadata } from "@/features/site/metadata"
import { ContentPage } from "@/features/site/pages"

export function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata("channels", "/channels")
}

export default function ChannelsPage() {
  return <ContentPage page="channels" />
}
