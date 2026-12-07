import type { Metadata } from "next"
import { buildSiteMetadata } from "@/features/site/metadata"
import { SectorsIndexPage } from "@/features/site/pages"

export function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata("sectors", "/sectors")
}

export default function Page() {
  return <SectorsIndexPage />
}
