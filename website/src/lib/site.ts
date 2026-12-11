/**
 * The site's public origin, for absolute URLs: Open Graph images, canonical
 * links and share links. Without it, generated URLs fall back to localhost and
 * social previews break in production.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://asm-cheatsheet.vercel.app"
).replace(/\/$/, "");

export const SITE_NAME = "ASM Cheatsheet";
