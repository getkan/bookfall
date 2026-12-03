import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss()],
  build: { outDir: "dist/client" },
  server: {
    proxy: Object.fromEntries(
      ["/login", "/readings", "/reading_events", "/up"].map((path) => [
        path, process.env.MISS_MICROS_BOOKFALL_API_PROXY_TARGET || process.env.BOOKFALL_API_PROXY_TARGET || "http://localhost:3001",
      ]),
    ),
  },
});
