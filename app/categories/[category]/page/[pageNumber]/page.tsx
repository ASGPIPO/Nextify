import {
  TaxonomyArchivePage,
  taxonomyArchiveMetadata,
  taxonomyArchivePageParams,
} from "@/app/_archive/taxonomy-archive";

type CategoryPaginatedPageProps = {
  params: Promise<{ category: string; pageNumber: string }>;
};

export async function generateStaticParams() {
  return taxonomyArchivePageParams("categories").map(({ slug, pageNumber }) => ({
    category: slug,
    pageNumber,
  }));
}

export async function generateMetadata({ params }: CategoryPaginatedPageProps) {
  const { category } = await params;
  return taxonomyArchiveMetadata("categories", category);
}

export default async function CategoryPaginatedPage({ params }: CategoryPaginatedPageProps) {
  const { category, pageNumber } = await params;
  return <TaxonomyArchivePage field="categories" slug={category} pageNumber={pageNumber} />;
}
