/**
 * RoyalishVeda — Brand Configuration
 * ─────────────────────────────────────────────────────────────────────────────
 * Single source of truth for all brand visual assets, colors, and style guidelines.
 * Sourced from royalishveda.com (Shopify CDN).
 * Used by: Creative Agent (image prompts, caption voice), compressAsset (logo overlay)
 */

export const BRAND = {
  // ─── Colors ────────────────────────────────────────────────────────────────
  colors: {
    primaryGold:  "#FFBC00",   // primary gold — dominant accent
    textGold:     "#F4A100",   // text gold — headlines
    darkBrown:    "#6E3C1B",   // earth brown — secondary depth
    darkBg:       "#111111",   // near-black background
    white:        "#FFFFFF",
    accentGold:   "#FCE2A6",   // soft warm gold — highlights
    gradient:     "90deg, #6E3C1B → #F8BE3B → #FCE2A6 → #F8BE3B → #6E3C1B",
  },

  // ─── Typography ────────────────────────────────────────────────────────────
  fonts: {
    heading: "Roboto",           // 600 weight, uppercase
    body:    "SF Pro Text",      // 400–510 weight
  },

  // ─── Logo ──────────────────────────────────────────────────────────────────
  logo: {
    // Footer PNG (white on transparent — best for overlay on dark backgrounds)
    url: "https://royalishveda.com/cdn/shop/files/Royalishveda_logo_footer.png",
    // Header WebP (used in nav)
    headerUrl: "https://royalishveda.com/cdn/shop/files/Mask_group_3.webp",
  },

  // ─── Product Images ────────────────────────────────────────────────────────
  // Shopify CDN product mockup shots — use as Fal.ai reference images or direct media
  productImages: [
    "https://royalishveda.com/cdn/shop/files/Royalishveda-Shilajit-Honey-Stick-Mockup_1_3.webp",  // Honey Stick front
    "https://royalishveda.com/cdn/shop/files/Royalishveda-Shilajit-Honey-Stick-Mockup_2_1.webp",  // Pure Shilajit Resin
    "https://royalishveda.com/cdn/shop/files/Royalishveda-Shilajit-Honey-Stick-Mockup_3_1.webp",  // Ashwagold variant
    "https://royalishveda.com/cdn/shop/files/PSR-img.jpg",                                         // Pure Shilajit Resin hero
  ],

  // ─── Visual Style — injected into every Fal.ai image prompt ───────────────
  imagePromptSuffix:
    "dark luxury background (#111111 near-black), gold accent lighting (#FFBC00), " +
    "earth brown tones (#6E3C1B), premium Ayurvedic wellness aesthetic, " +
    "cinematic product photography, Roboto bold uppercase text overlays if any text, " +
    "high contrast gold-on-black color scheme",

  // ─── Caption Voice — injected into every copy generation prompt ───────────
  captionVoiceGuide:
    "Brand colors: deep black background, gold (#FFBC00) as the hero color, earth brown (#6E3C1B) as depth. " +
    "Typography: Roboto bold uppercase for headlines if describing any on-screen text. " +
    "Tone: premium, authoritative, ancient wisdom meets modern science. Never generic wellness. " +
    "Visual references in captions should evoke gold shimmer, Himalayan stone, dark amber resin.",
} as const;

/**
 * Returns a deterministically rotated product image based on the brief ID.
 * Ensures variety across posts without pure randomness (reproducible on retry).
 */
export function getProductImageForBrief(briefId: string): string {
  const images = BRAND.productImages;
  // Use last char of briefId as a stable index seed
  const seed = parseInt(briefId.slice(-1), 16) || 0;
  return images[seed % images.length];
}
