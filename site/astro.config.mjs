import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  site: process.env.SITE ?? "https://relorum.com",
  trailingSlash: "always",
  // Old addresses, still linked from released app versions and elsewhere.
  redirects: {
    "/docs": "/",
    "/docs/introduction": "/",
    "/docs/enable-banking": "/docs/install/#bank-access",
  },
  integrations: [mdx()],
  markdown: {
    shikiConfig: {
      themes: { light: "github-light", dark: "github-dark-dimmed" },
      defaultColor: false,
    },
  },
  vite: { plugins: [tailwindcss()] },
});
