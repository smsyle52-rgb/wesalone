import type { Metadata } from "next"
import { buildSiteMetadata } from "@/features/site/metadata"
import { PricingPage } from "@/features/site/pages"

/**
 * Public pricing. The authenticated `/space/[workspaceId]/pricing` page cannot
 * serve this: it needs a workspace and a subscription to render. Both read the
 * same `WESAL_ONE_PLANS`, so the public prices cannot drift from the ones the
 * product actually charges.
 */
export function generateMetadata(): Promise<Metadata> {
  return buildSiteMetadata("pricing", "/pricing")
}

export default function Page() {
  return <PricingPage />
}
