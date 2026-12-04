import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: {
          DEFAULT: "#000000",
          light: "#0B0C10",
          elevated: "#111217",
        },
        cobalt: {
          300: "#93C5FD",
          400: "#3B82F6",
          500: "#2055FF",
          600: "#1D4ED8",
        },
        brand: {
          300: "#93C5FD",
          400: "#60A5FA",
          500: "#2055FF",
          600: "#1D4ED8",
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
        display: ["Plus Jakarta Sans", "sans-serif"],
        sans: ["Inter", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
        serif: ["Instrument Serif", "Georgia", "serif"],
      },
      backgroundImage: {
        "glass-emerald":
          "linear-gradient(180deg, rgba(32, 85, 255, 0.08) 0%, rgba(11, 12, 16, 0.9) 100%)",
        "glass-gold":
          "linear-gradient(180deg, rgba(245, 158, 11, 0.07) 0%, rgba(11, 12, 16, 0.9) 100%)",
        "glass-gradient":
          "linear-gradient(135deg, hsla(0, 0%, 100%, 0.05), hsla(0, 0%, 100%, 0.01))",
        "brand-gradient": "linear-gradient(135deg, #2055FF 0%, #3B82F6 55%, #60A5FA 100%)",
      },
      boxShadow: {
        "glass-sm": "0 2px 10px 0 rgba(0, 0, 0, 0.55)",
        "glass-md": "0 16px 48px 0 rgba(0, 0, 0, 0.85)",
        "neon-green": "0 0 24px rgba(32, 85, 255, 0.32)",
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
