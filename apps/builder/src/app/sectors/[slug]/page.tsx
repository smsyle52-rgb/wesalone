import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { SECTOR_SLUGS } from "@/features/site/data"
import { buildSiteMetadata } from "@/features/site/metadata"
import { getSectorCopy, SectorPage } from "@/features/site/pages"

type Props = { params: Promise<{ slug: string }> }

export function generateStaticParams() {
  return SECTOR_SLUGS.map((slug) => ({ slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const sector = await getSectorCopy(slug)
  const t = await getTranslations("site.meta")
  return buildSiteMetadata(
    "sectors",
    `/sectors/${slug}`,
    sector
      ? { title: `${sector.name} | ${t("brand")}`, description: sector.intro }
      : undefined,
  )
}

export default async function Page({ params }: Props) {
  const { slug } = await params
  return <SectorPage slug={slug} />
}
