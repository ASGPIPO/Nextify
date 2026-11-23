import { TaxonomyArchivePage, taxonomyArchiveMetadata } from "@/app/_archive/taxonomy-archive";
import { publishedContent } from "@/lib/server/content";

type TagPageProps = { params: Promise<{ tag: string }> };

export async function generateStaticParams() {
  return publishedContent.terms.tags.map(({ slug }) => ({ tag: slug }));
}

export async function generateMetadata({ params }: TagPageProps) {
  const { tag } = await params;
  return taxonomyArchiveMetadata("tags", tag);
}

export default async function TagPage({ params }: TagPageProps) {
  const { tag } = await params;
  return <TaxonomyArchivePage field="tags" slug={tag} />;
}
