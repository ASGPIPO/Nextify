import {
  TaxonomyArchivePage,
  taxonomyArchiveMetadata,
  taxonomyArchivePageParams,
} from "@/app/_archive/taxonomy-archive";

type TagPaginatedPageProps = {
  params: Promise<{ tag: string; pageNumber: string }>;
};

export async function generateStaticParams() {
  return taxonomyArchivePageParams("tags").map(({ slug, pageNumber }) => ({
    tag: slug,
    pageNumber,
  }));
}

export async function generateMetadata({ params }: TagPaginatedPageProps) {
  const { tag } = await params;
  return taxonomyArchiveMetadata("tags", tag);
}

export default async function TagPaginatedPage({ params }: TagPaginatedPageProps) {
  const { tag, pageNumber } = await params;
  return <TaxonomyArchivePage field="tags" slug={tag} pageNumber={pageNumber} />;
}
