import js from "@eslint/js";
import hooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default [
  { ignores: ["dist/**", ".next/**", "next-env.d.ts", "vite.config.mjs"] },
  { ...js.configs.recommended, files: ["src/client/**/*.{ts,tsx}"] },
  ...tseslint.configs.recommended,
  {
    files: ["src/client/**/*.{ts,tsx}"],
    plugins: { "react-hooks": hooks },
    rules: hooks.configs.recommended.rules,
  },
  {
    files: ["src/client/**/*.{ts,tsx}"],
    languageOptions: {
      globals: {
        window: "readonly", document: "readonly", fetch: "readonly", Headers: "readonly",
        URLSearchParams: "readonly", RequestInit: "readonly", AbortController: "readonly",
        ResizeObserver: "readonly", IntersectionObserver: "readonly", HTMLAnchorElement: "readonly",
        HTMLFormElement: "readonly", FormData: "readonly",
      },
    },
  },
];
