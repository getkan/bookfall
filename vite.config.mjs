import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss()],
  build: { outDir: "dist/client" },
  server: {
    proxy: Object.fromEntries(
      ["/login", "/books", "/book-events", "/book-event", "/up"].map((path) => [path, "http://localhost:3001"]),
    ),
  },
});
