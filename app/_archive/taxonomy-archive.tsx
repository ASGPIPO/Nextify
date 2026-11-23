import { notFound } from "next/navigation";
import { TaxonomyArchiveList } from "@/components/archive/ArchiveList";
import { TaxonomyList } from "@/components/archive/TaxonomyList";
import { archivePageParams, paginateArchive } from "@/lib/pagination";
import { taxonomyPath } from "@/lib/routes";
import { getRequestContent, publishedContent } from "@/lib/server/content";
import { findTaxonomyTerm, sortTaxonomyByCount, type TaxonomyField } from "@/lib/taxonomy";

function decodeSlug(slug: string) {
  try {
    return decodeURIComponent(slug);
  } catch {
    notFound();
  }
}

function titleFor(field: TaxonomyField, name: string) {
  return field === "tags" ? `#${name}` : name;
}

export async function taxonomyArchiveMetadata(field: TaxonomyField, slug: string) {
  const content = await getRequestContent();
  const decoded = decodeSlug(slug);
  const term = findTaxonomyTerm(content.terms[field], decoded);
  return { title: titleFor(field, term?.name ?? decoded) };
}

export function taxonomyArchivePageParams(field: TaxonomyField) {
  return publishedContent.terms[field].flatMap(({ slug, count }) =>
    archivePageParams(count).map(({ pageNumber }) => ({ slug, pageNumber })),
  );
}

export async function TaxonomyIndexPage({ field }: { field: TaxonomyField }) {
  const content = await getRequestContent();
  const terms = sortTaxonomyByCount(content.terms[field]);
  return <TaxonomyList field={field} terms={terms} />;
}

export async function TaxonomyArchivePage({
  field,
  slug,
  pageNumber,
}: {
  field: TaxonomyField;
  slug: string;
  pageNumber?: string;
}) {
  const content = await getRequestContent();
  const term = findTaxonomyTerm(content.terms[field], decodeSlug(slug));
  if (!term) notFound();

  const page = paginateArchive(content.postsForTerm(field, term.slug), pageNumber);
  if (!page) notFound();

  return (
    <TaxonomyArchiveList
      {...page}
      heading={titleFor(field, term.name)}
      basePath={taxonomyPath(field, term.slug)}
    />
  );
}
