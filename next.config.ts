import type { NextConfig } from "next";
import { normalizeBasePath } from "./lib/routes";

const isStaticExport = process.env.STATIC_EXPORT === "1";
const basePath = normalizeBasePath();

const nextConfig: NextConfig = {
  ...(isStaticExport ? { output: "export" } : {}),
  ...(basePath ? { basePath } : {}),
  images: {
    unoptimized: true,
  },
  trailingSlash: true,
  // Baseline security headers. CSP intentionally omitted: it depends on your
  // external resource allowlist (image hosts, video embeds) — add a tailored
  // Content-Security-Policy once you enumerate them.
  ...(!isStaticExport
    ? {
        async headers() {
          return [
            {
              source: "/(.*)",
              headers: [
                { key: "X-Content-Type-Options", value: "nosniff" },
                { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
                { key: "X-Frame-Options", value: "SAMEORIGIN" },
                {
                  key: "Permissions-Policy",
                  value: "camera=(), microphone=(), geolocation=()",
                },
              ],
            },
          ];
        },
      }
    : {}),
};

export default nextConfig;
