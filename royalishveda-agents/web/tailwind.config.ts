import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          gold:     "#FFBC00",
          goldDim:  "#F4A100",
          goldPale: "#FCE2A6",
          bg:       "#111111",
          card:     "#1A1A1A",
          border:   "#2A2A2A",
          muted:    "#666666",
          text:     "#E5E5E5",
          brown:    "#6E3C1B",
        },
        platform: {
          instagram: "#E1306C",
          tiktok:    "#69C9D0",
          pinterest: "#E60023",
          facebook:  "#1877F2",
          youtube:   "#FF0000",
        },
        status: {
          pending:    "#888888",
          generating: "#FFBC00",
          review:     "#FF9500",
          scheduled:  "#1877F2",
          live:       "#22C55E",
          rejected:   "#EF4444",
        },
      },
      fontFamily: {
        sans: ["Roboto", "system-ui", "sans-serif"],
      },
      backgroundImage: {
        "gold-gradient": "linear-gradient(135deg, #FFBC00 0%, #F4A100 100%)",
      },
    },
  },
  plugins: [],
};

export default config;
