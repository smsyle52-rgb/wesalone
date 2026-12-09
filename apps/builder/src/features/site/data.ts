/**
 * Structure of the public site. Every visible word lives in
 * `messages/<locale>.json` under `site.*`; this file only holds what is not
 * copy: URLs, slugs and the order things appear in.
 */

export const SUPPORT_WHATSAPP = "967775324950"
export const SUPPORT_EMAIL = "admin@wesal.one"

/**
 * The founder card on the About page. A missing photo shows initials and a
 * missing LinkedIn URL hides the link, so the card is complete either way.
 */
export const FOUNDER = {
  name: "Sadeq Hussein Saleh Alotumi",
  initials: "SA",
  // TODO(owner): add the photo as public/brand/founder.jpg, then set
  // "/brand/founder.jpg" here.
  photo: null as string | null,
  // TODO(owner): the LinkedIn profile URL.
  linkedin: null as string | null,
}

/**
 * Registered businesses, shown on the home stats bar and the About page.
 * TODO(owner): confirm the number. Until then it is null and every place that
 * would show it is left out, so no unconfirmed figure is published.
 */
export const REGISTERED_BUSINESSES: number | null = null

export const whatsappUrl = (text?: string) =>
  text
    ? `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(text)}`
    : `https://wa.me/${SUPPORT_WHATSAPP}`

/**
 * Official social accounts. An empty URL is left out of the footer and the
 * Organization JSON-LD, so an account can be added here when it exists.
 */
export const SOCIAL_LINKS = {
  facebook: "https://www.facebook.com/WesalOneAI",
  instagram: "https://www.instagram.com/wesal_one/",
  whatsapp: whatsappUrl(),
} as const

export type SocialNetwork = keyof typeof SOCIAL_LINKS

export const activeSocialLinks = () =>
  (Object.entries(SOCIAL_LINKS) as [SocialNetwork, string][]).filter(
    ([, url]) => url.length > 0,
  )

/** URL slug → key under `site.sectors.items`. */
export const SECTORS = {
  clinics: "clinics",
  education: "education",
  ecommerce: "ecommerce",
  "real-estate": "realEstate",
  restaurants: "restaurants",
  beauty: "beauty",
  automotive: "automotive",
  services: "services",
} as const

export type SectorSlug = keyof typeof SECTORS
export type SectorKey = (typeof SECTORS)[SectorSlug]

export const SECTOR_SLUGS = Object.keys(SECTORS) as SectorSlug[]

export const isSectorSlug = (value: string): value is SectorSlug =>
  Object.hasOwn(SECTORS, value)

export type SectorCopy = {
  name: string
  short: string
  title: string
  intro: string
  useCases: string[]
  features: string[]
  conversation: { from: "customer" | "agent"; text: string }[]
}

export type TitledItem = { title: string; description: string }

export type ContentSection = {
  title: string
  body: string[]
  bullets?: string[]
}

export type ContentPageKey =
  | "about"
  | "trust"
  | "privacy"
  | "terms"
  | "cookies"
  | "dataDeletion"
  | "channels"

/** Public pages listed in the sitemap, the footer and llms.txt. */
export const PUBLIC_PATHS = [
  "/",
  "/features",
  "/sectors",
  ...SECTOR_SLUGS.map((slug) => `/sectors/${slug}`),
  "/pricing",
  "/channels",
  "/about",
  "/trust",
  "/contact",
  "/privacy",
  "/terms",
  "/cookies",
  "/data-deletion",
] as const

const publicPathSet = new Set<string>(PUBLIC_PATHS)

/** Whether a pathname is one of the public site's pages. */
export const isSitePath = (pathname: string) => publicPathSet.has(pathname)
