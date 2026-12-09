import type { Metadata } from "next"
import { buildSiteMetadata } from "@/features/site/metadata"
import { FeaturesPage } from "@/features/site/pages"

export function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata("features", "/features")
}

export default function Page() {
  return <FeaturesPage />
}
