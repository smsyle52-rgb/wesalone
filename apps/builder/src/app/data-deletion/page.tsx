import type { Metadata } from "next"
import { buildSiteMetadata } from "@/features/site/metadata"
import { ContentPage } from "@/features/site/pages"

export function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata("dataDeletion", "/data-deletion")
}

export default function DataDeletionPage() {
  return <ContentPage page="dataDeletion" />
}
