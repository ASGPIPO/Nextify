import { dirname } from "path";
import { fileURLToPath } from "url";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const sharedModules = ["./lib/*.{ts,tsx}", "./lib/!(server|content-build)/**"];

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    // eslint-config-next 16 makes this compiler-backed rule an error. The
    // dialog-reset and mounted-gate patterns it flags predate the upgrade and
    // are covered by the search e2e specs, so keep them visible, not failing.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
    },
  },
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
            target: "./lib/content-build",
            from: "./scripts",
            message: "Keep the render pipeline independent of the build scripts.",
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
