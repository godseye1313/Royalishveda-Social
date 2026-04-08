import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // ── RoyalishVeda Brand Tokens ──────────────────────────────
        brand: {
          black:      "#0A0A0A",   // page background
          surface:    "#111111",   // card / panel surface
          surface2:   "#191919",   // elevated surface (hover, nested cards)
          border:     "#272727",   // default border
          "border-gold": "#3A2E0F", // gold-tinted border
          gold:       "#C9A84C",   // primary accent — buttons, labels, icons
          "gold-light":"#E8C87A",  // text on dark, highlight rings
          "gold-dark": "#8B6914",  // pressed state
          "gold-muted":"#3A2E0F",  // low-contrast gold bg (badges, chips)
          teal:       "#1A6B5A",   // secondary accent — nature / purity
          "teal-light":"#22917A",
          "teal-muted":"#0D2E27",
        },
        // ── Semantic Text ──────────────────────────────────────────
        ink: {
          primary:  "#FFFFFF",
          secondary:"#A0A0A0",
          muted:    "#5A5A5A",
          inverse:  "#0A0A0A",
        },
        // ── Agent Status ───────────────────────────────────────────
        status: {
          ok:      "#22C55E",
          warn:    "#EAB308",
          error:   "#EF4444",
          idle:    "#6B7280",
          running: "#38BDF8",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "monospace"],
      },
      fontSize: {
        "2xs": ["0.65rem", { lineHeight: "0.9rem" }],
      },
      backgroundImage: {
        "gold-gradient":
          "linear-gradient(135deg, #C9A84C 0%, #E8C87A 50%, #C9A84C 100%)",
        "surface-gradient":
          "linear-gradient(180deg, #191919 0%, #111111 100%)",
      },
      boxShadow: {
        "gold-glow": "0 0 20px rgba(201,168,76,0.15)",
        "gold-ring": "0 0 0 1px rgba(201,168,76,0.4)",
        "surface-sm":"0 1px 3px rgba(0,0,0,0.6)",
        "surface-md":"0 4px 12px rgba(0,0,0,0.7)",
      },
      borderRadius: {
        "4xl": "2rem",
      },
      animation: {
        "pulse-gold": "pulse-gold 2s ease-in-out infinite",
        "slide-in":   "slideIn 0.2s ease-out",
        "fade-in":    "fadeIn 0.3s ease-out",
      },
      keyframes: {
        "pulse-gold": {
          "0%, 100%": { boxShadow: "0 0 0 0 rgba(201,168,76,0)" },
          "50%":       { boxShadow: "0 0 0 6px rgba(201,168,76,0.15)" },
        },
        slideIn: {
          from: { transform: "translateX(-8px)", opacity: "0" },
          to:   { transform: "translateX(0)",    opacity: "1" },
        },
        fadeIn: {
          from: { opacity: "0" },
          to:   { opacity: "1" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
