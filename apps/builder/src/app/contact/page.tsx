import type { Metadata } from "next"
import { buildSiteMetadata } from "@/features/site/metadata"
import { ContactPage } from "@/features/site/pages"

export function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata("contact", "/contact")
}

export default function Page() {
  return <ContactPage />
}
