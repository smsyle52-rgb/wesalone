/**
 * Single source of truth for external URLs. Override at build time with
 * NEXT_PUBLIC_SITE_URL / NEXT_PUBLIC_GITHUB_URL when the real domain and
 * repo are wired up.
 */
export const siteConfig = {
  name: "وصال ون",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "https://wesal.one").replace(
    /\/$/,
    "",
  ),
  tagline: "موظف ذكي يرد ويبيع عنك في واتساب وماسنجر وإنستغرام",
  description:
    "وصال ون منصة عربية تعطي شركتك موظفاً ذكياً يرد على عملائك 24/7 في واتساب وماسنجر وإنستغرام، يحجز المواعيد وينشئ الطلبات ويحوّل للموظف البشري عند الحاجة. مزوّد تقني معتمد من ميتا.",
} as const
