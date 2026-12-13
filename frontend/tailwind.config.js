/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        minsal: { DEFAULT: "#C4121A", dark: "#9E0E15", light: "#FDE8E8" },
        inacap: { DEFAULT: "#C4121A", dark: "#9E0E15", light: "#FDE8E8" },
        fondo: "#F8FAFC",
      },
      fontFamily: { sans: ["Inter", "Segoe UI", "system-ui", "sans-serif"] },
      fontSize: {
        xs: ["0.85rem", { lineHeight: "1.35rem" }],
        sm: ["0.95rem", { lineHeight: "1.45rem" }],
        base: ["1.05rem", { lineHeight: "1.65rem" }],
        lg: ["1.18rem", { lineHeight: "1.75rem" }],
        xl: ["1.32rem", { lineHeight: "1.85rem" }],
        "2xl": ["1.55rem", { lineHeight: "2.1rem" }],
        "3xl": ["1.85rem", { lineHeight: "2.35rem" }],
      },
    },
  },
  plugins: [],
};
