import { publishedContent } from "@/lib/server/content";
import { postPath } from "@/lib/routes";
import { SITE_URL } from "@/lib/site";
import { siteConfig } from "@/blog.config";

export const dynamic = "force-static";

function escape(s: string): string {
  return s.replace(
    /[<>&'"]/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        "'": "&apos;",
        '"': "&quot;",
      })[c]!,
  );
}

const BASE = SITE_URL;

export async function GET() {
  const items = publishedContent.posts
    .slice(0, 10)
    .map((p) => {
      const url = `${BASE}${postPath(p.slugSegments.map(encodeURIComponent).join("/"))}`;
      return `    <item>
      <title>${escape(p.title)}</title>
      <link>${url}</link>
      <guid>${url}</guid>
      <pubDate>${new Date(p.date).toUTCString()}</pubDate>${
        p.description ? `\n      <description>${escape(p.description)}</description>` : ""
      }
    </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escape(siteConfig.title)}</title>
    <link>${BASE}</link>
    <description>${escape(siteConfig.description)}</description>
    <language>zh</language>
${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
