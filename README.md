# Nextify

A blog template inspired by [Hugo-texify3](https://github.com/michaelneuper/hugo-texify3), built with Next.js 15 App Router.

## Features

- **Next.js 15 App Router**: Static Site Generation (SSG) with Draft Mode support.
- **Markdown & MDX**: Powered by unified/remark/rehype ecosystem.
- **Math & Diagrams**: Support for KaTeX and Mermaid.
- **Code Highlighting**: Syntax highlighting via Shiki.
- **Minimalist UI**: Clean typography, image viewer, and dark mode support.
- **Easy Configuration**: Global site settings configured via a single `blog.config.ts` file.

## Quick Start

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```

## Frontend Structure

- `app/` defines routes and metadata. The private `app/_archive/` directory loads data and composes archive pages.
- `components/` contains the site, article, archive, and search UI. Archive components receive their data from the page.
- `lib/server/` reads pre-rendered content. Routes use the published catalog for static parameters, RSS, and the sitemap. Request reads can include previews after authorization.
- `lib/content-build/` contains the Markdown and frontmatter pipeline. `lib/search/` shares search options between that pipeline and the browser Worker.

Use explicit `.ts` extensions on local imports in modules executed directly by Node. Use extensionless imports in Next.js-only modules. Run `npm test` for unit tests. With the local site running and Playwright and Chromium installed, use `node tests/e2e/search-query-transition.e2e.mjs` to check result updates when the query changes.

## Configuration

Site settings such as site name, author, and SEO links can be configured in `blog.config.ts`.

## License

MIT
