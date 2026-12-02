import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: {
          DEFAULT: "#09090B",
          light: "#121216",
          elevated: "#18181D",
        },
        brand: {
          300: "#A5B4FC",
          400: "#818CF8",
          500: "#6366F1",
          600: "#4F46E5",
        },
        cyan: {
          300: "#7DD3FC",
          400: "#38BDF8",
          500: "#06B6D4",
        },
        gold: {
          200: "#FDE68A",
          300: "#FCD34D",
          400: "#FBBF24",
          500: "#F59E0B",
          600: "#D97706",
          900: "#78350F",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "Plus Jakarta Sans", "sans-serif"],
        sans: ["var(--font-sans)", "Inter", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "monospace"],
      },
      backgroundImage: {
        "glass-emerald":
          "linear-gradient(180deg, rgba(99, 102, 241, 0.08) 0%, rgba(18, 18, 22, 0.72) 100%)",
        "glass-gold":
          "linear-gradient(180deg, rgba(139, 92, 246, 0.07) 0%, rgba(18, 18, 22, 0.72) 100%)",
        "glass-gradient":
          "linear-gradient(135deg, hsla(0, 0%, 100%, 0.06), hsla(0, 0%, 100%, 0.01))",
        "brand-gradient": "linear-gradient(135deg, #6366F1 0%, #8B5CF6 55%, #38BDF8 100%)",
      },
      boxShadow: {
        "glass-sm": "0 2px 10px 0 rgba(0, 0, 0, 0.45)",
        "glass-md": "0 12px 40px 0 rgba(0, 0, 0, 0.65)",
        "neon-green": "0 0 24px rgba(99, 102, 241, 0.24)",
        "neon-gold": "0 0 20px rgba(245, 158, 11, 0.18)",
      },
      dropShadow: {
        neon: "0 0 12px rgba(99, 102, 241, 0.45)",
        "neon-gold": "0 0 10px rgba(245, 158, 11, 0.4)",
      },
      scale: {
        98: "0.98",
        103: "1.03",
      },
      spacing: {
        4.5: "1.125rem",
        5.5: "1.375rem",
        8.5: "2.125rem",
      },
    },
  },
  plugins: [],
};

export default config;
