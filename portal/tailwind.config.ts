import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0f2233",
        accent: "#0e7c86",
        accentDark: "#0a5c63",
        sand: "#f6f3ec",
      },
    },
  },
  plugins: [],
};
export default config;
