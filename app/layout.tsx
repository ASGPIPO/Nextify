import type { Metadata } from "next";
import "./globals.css";
import "@/components/site/site.css";
import "@/components/article/code-copy.css";
import "@/components/archive/archive.css";
import "@/components/search/search.css";
import { Providers } from "@/components/site/ThemeProvider";
import { Scrollbars } from "@/components/site/Scrollbars";
import { Header } from "@/components/site/Header";
import { Footer } from "@/components/site/Footer";
import { siteConfig } from "@/blog.config";
import { homeContent } from "@/lib/server/content";
import { siteFontClassName } from "./fonts";

export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL(siteConfig.url),
    title: homeContent.title || siteConfig.title,
    description: homeContent.description || siteConfig.description,
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const headerTitle = homeContent.description || siteConfig.description;
  
  return (
    // Next.js 16 no longer disables the global `scroll-behavior: smooth`
    // during navigation unless this attribute opts back in.
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning className={siteFontClassName}>
      <body>
        <Providers>
          <Scrollbars />
          <div id="wrapper">
            {/* header h1 defaults to siteConfig.description */}
            <Header title={headerTitle} />
            {children}
            <Footer author={siteConfig.author} />
          </div>
        </Providers>
      </body>
    </html>
  );
}
