/** The public site's theme, kept in a cookie so the server paints it first. */
export const SITE_THEME_COOKIE = "wesal_theme"

export const SITE_THEMES = ["system", "light", "dark"] as const

export type SiteTheme = (typeof SITE_THEMES)[number]

export const parseSiteTheme = (value: string | undefined): SiteTheme =>
  SITE_THEMES.find((theme) => theme === value) ?? "system"
