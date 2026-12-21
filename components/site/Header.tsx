import type { ComponentType } from "react";
import Link from "next/link";
import { DarkModeToggle } from "./DarkModeToggle";
import { BlogIcon, RssIcon, GitHubIcon } from "@/components/icons";
import { SearchModal } from "@/components/search/SearchModal";
import { POSTS_PATH, withBasePath } from "@/lib/routes";

import { siteConfig } from "@/blog.config";

// Navigation items and icons
const navItems: {
  name: string;
  href: string;
  Icon: ComponentType;
  native?: boolean;
}[] = [
  { name: "Blog", href: POSTS_PATH, Icon: BlogIcon },
  // XML is a static document, bypass Next.js RSC prefetching.
  { name: "RSS", href: withBasePath("/index.xml"), Icon: RssIcon, native: true },
  {
    name: "GitHub",
    href: siteConfig.github,
    Icon: GitHubIcon,
    native: true,
  },
];

export function Header({ title }: { title: string }) {
  return (
    <>
      <header id="header">
        <h1>
          <Link href="/">{title}</Link>
          <DarkModeToggle />
        </h1>
        <nav>
          {navItems.map(({ name, href, Icon, native }) => (
            <span className="nav-bar-item" key={href}>
              <span className="icon">
                <Icon />
              </span>
              {native ? (
                <a className="link" href={href}>
                  {name}
                </a>
              ) : (
                <Link className="link" href={href}>
                  {name}
                </Link>
              )}
            </span>
          ))}
        </nav>
        <SearchModal />
      </header>
      {/* <hr class="head-rule"> must be a sibling of </header> to span full width */}
      <hr className="head-rule" />
    </>
  );
}
