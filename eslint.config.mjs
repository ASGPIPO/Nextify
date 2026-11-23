import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const sharedModules = ["./lib/*.{ts,tsx}", "./lib/!(server|content-build)/**"];

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    files: ["{app,components,lib,scripts}/**/*.{ts,tsx}"],
    rules: {
      "import/no-restricted-paths": ["error", {
        basePath: __dirname,
        zones: [
          {
            target: ["./app", "./components", "./lib/server", ...sharedModules],
            from: ["./lib/content-build", "./scripts"],
            message: "Use pre-rendered content in the application.",
          },
          {
            target: ["./components", "./lib/content-build", "./scripts", ...sharedModules],
            from: ["./lib/server", "./.content-cache"],
            message: "Read server content in the route and pass data to components.",
          },
          {
            target: "./app",
            from: "./.content-cache",
            message: "Use the content API in lib/server.",
          },
          {
            target: ["./components", "./lib", "./scripts"],
            from: "./app",
            message: "Keep routes at the application entry points.",
          },
          {
            target: ["./lib", "./scripts"],
            from: "./components",
            message: "Put logic shared with the build or server in lib.",
          },
        ],
      }],
    },
  },
  {
    ignores: [
      ".next/**",
      "out/**",
      "build/**",
      ".content-cache/**",
      ".open-next/**",
      "public/pics/**",
      "public/search-index.json",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
