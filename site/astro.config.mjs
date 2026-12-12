import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

// Published to GitHub Pages at relorum.com; SITE and BASE let a fork
// publish elsewhere (e.g. SITE=https://you.github.io BASE=/relorum).
export default defineConfig({
  site: process.env.SITE ?? "https://relorum.com",
  base: process.env.BASE ?? "/",
  integrations: [
    starlight({
      title: "Relorum",
      description: "Your money at a glance, without opening your bank's app. Self-hosted.",
      logo: { src: "./src/assets/logo.svg" },
      favicon: "/favicon.svg",
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/devnyxie/relorum" }],
      editLink: { baseUrl: "https://github.com/devnyxie/relorum/edit/main/site/" },
      customCss: ["./src/styles/theme.css"],
      sidebar: [
        {
          label: "Start here",
          items: ["docs/introduction", "docs/install", "docs/enable-banking", "docs/first-steps"],
        },
        {
          label: "Running it",
          items: ["docs/configuration", "docs/sign-in", "docs/updating", "docs/backups", "docs/https", "docs/troubleshooting"],
        },
        {
          label: "Reference",
          items: ["docs/how-sync-works", "docs/commands", "docs/development"],
        },
      ],
    }),
  ],
});
