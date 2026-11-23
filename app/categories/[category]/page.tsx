import { TaxonomyArchivePage, taxonomyArchiveMetadata } from "@/app/_archive/taxonomy-archive";
import { publishedContent } from "@/lib/server/content";

type CategoryPageProps = { params: Promise<{ category: string }> };

export async function generateStaticParams() {
  return publishedContent.terms.categories.map(({ slug }) => ({ category: slug }));
}

export async function generateMetadata({ params }: CategoryPageProps) {
  const { category } = await params;
  return taxonomyArchiveMetadata("categories", category);
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { category } = await params;
  return <TaxonomyArchivePage field="categories" slug={category} />;
}
