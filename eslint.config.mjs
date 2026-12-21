import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Images are served as-is (images.unoptimized): there's no optimizer to route them through.
      "@next/next/no-img-element": "off",
      // Apostrophes in copy are fine; only the characters that change JSX's meaning aren't.
      "react/no-unescaped-entities": ["error", { forbid: [">", "}"] }],
      "@typescript-eslint/no-unused-vars": ["warn", { ignoreRestSiblings: true, varsIgnorePattern: "^_", argsIgnorePattern: "^_" }],
      // React Compiler rules. The app doesn't use the compiler yet; these
      // mark what blocks it, mostly data fetched in effects.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      // --muted sits below --card, so a muted hover/press/selected state is invisible on cards.
      "no-restricted-syntax": [
        "error",
        ...["Literal[value", "TemplateElement[value.raw"].map((node) => ({
          selector: `${node}=/(?<!after|before):bg-mute[d](?![-\\w])/]`,
          message: "Interaction states use bg-raised, not bg-muted: muted is darker than card and doesn't show (see --raised in app/globals.css).",
        })),
      ],
    },
  },
  {
    // The nav sits on --background, where muted states show and read quieter than raised.
    files: ["components/app/nav/**", "components/ui/navigation-menu.tsx"],
    rules: { "no-restricted-syntax": "off" },
  },
  globalIgnores([".next/**", "next-env.d.ts", "public/**", "server/**", "site/**"]),
]);
