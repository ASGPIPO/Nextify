import { isPublic, type Post, type PostMeta, type RawPost } from "../content-types.ts";
import { collectTaxonomyTerms, hasTaxonomyTerm, type TaxonomyField } from "../taxonomy.ts";

function timestamp(date: string): number {
  return Date.parse(date) || 0;
}

export function createContentCatalogs(rawPosts: readonly RawPost[]) {
  const bySlug = new Map(rawPosts.map((post) => [post.slug, post]));
  const allPosts = rawPosts
    .map(({ slug, slugSegments, path, frontmatter }) => ({ slug, slugSegments, path, ...frontmatter }))
    .sort((a, b) => timestamp(b.date) - timestamp(a.date));

  function catalog(posts: readonly PostMeta[], includeUnpublished: boolean) {
    const terms = {
      tags: collectTaxonomyTerms(posts, "tags"),
      categories: collectTaxonomyTerms(posts, "categories"),
    };

    return {
      posts,
      terms,
      getPost(slugSegments: readonly string[]): Post | null {
        const raw = bySlug.get(slugSegments.join("/").toLowerCase());
        if (!raw || (!includeUnpublished && !isPublic(raw.frontmatter))) return null;
        const { frontmatter, ...article } = raw;
        return { ...frontmatter, ...article };
      },
      postsForTerm(field: TaxonomyField, slug: string): PostMeta[] {
        return posts.filter((post) => hasTaxonomyTerm(post[field], slug));
      },
    };
  }

  return {
    published: catalog(allPosts.filter(isPublic), false),
    preview: catalog(allPosts, true),
  };
}
