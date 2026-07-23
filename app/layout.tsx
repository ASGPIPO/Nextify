import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "../styles/content.css";
import "../styles/single.css";
import "../styles/toc-sidebar.css";
import "../styles/index.css";
import "../styles/list.css";
import "../styles/image-viewer.css";
import "../styles/search.css";
import { Providers } from "@/components/ThemeProvider";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { siteConfig } from "@/blog.config";

import { getIndexFrontmatter } from "@/lib/content";

const latinModernRoman = localFont({
  src: [
    {
      path: "../public/fonts/lmroman-normal.woff",
      weight: "normal",
      style: "normal",
    },
    {
      path: "../public/fonts/lmroman-italic.woff",
      weight: "normal",
      style: "italic",
    },
    {
      path: "../public/fonts/lmroman-bold.woff",
      weight: "bold",
      style: "normal",
    },
    {
      path: "../public/fonts/lmroman-bolditalic.woff",
      weight: "bold",
      style: "italic",
    },
  ],
  variable: "--font-lmroman",
  display: "swap",
});

const latinModernMono = localFont({
  src: [
    {
      path: "../public/fonts/lmmono-normal.woff",
      weight: "normal",
      style: "normal",
    },
    {
      path: "../public/fonts/lmmono-italic.woff",
      weight: "normal",
      style: "italic",
    },
    {
      path: "../public/fonts/lmmono-bold.woff",
      weight: "bold",
      style: "normal",
    },
    {
      path: "../public/fonts/lmmono-boldoblique.woff",
      weight: "bold",
      style: "italic",
    },
  ],
  variable: "--font-lmmono",
  display: "swap",
});

export function generateMetadata(): Metadata {
  const fm = getIndexFrontmatter();
  return {
    metadataBase: new URL(siteConfig.url),
    title: fm.title || siteConfig.title,
    description: fm.description || siteConfig.description,
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const fm = getIndexFrontmatter();
  const headerTitle = fm.description || siteConfig.description;
  
  return (
    <html lang="en" suppressHydrationWarning className={`${latinModernRoman.variable} ${latinModernMono.variable}`}>
      <body>
        <Providers>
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
