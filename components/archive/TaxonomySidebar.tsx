import Link from "next/link";
import { taxonomyPath } from "@/lib/routes";
import { sortTaxonomyByRecency, type TaxonomyField, type TaxonomyTerm } from "@/lib/taxonomy";
import { taxonomyPresentation } from "./taxonomy-presentation";

function SidebarSection({ field, terms }: { field: TaxonomyField; terms: readonly TaxonomyTerm[] }) {
  const recent = sortTaxonomyByRecency(terms).slice(0, 10);
  if (recent.length === 0) return null;

  const { title, Icon } = taxonomyPresentation[field];
  return (
    <>
      {field === "tags" && <p />}
      <h3 className="taxonomy">
        <span className="icon"><Icon /></span>
        <Link href={taxonomyPath(field)}>{title}</Link>
      </h3>
      <ul className="nav-list sidenav">
        {recent.map((term) => (
          <li key={term.slug}>
            <Link href={taxonomyPath(field, term.slug)}>{term.name}</Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export function TaxonomySidebar({ terms }: { terms: Record<TaxonomyField, readonly TaxonomyTerm[]> }) {
  return (
    <aside className="sidebar">
      <SidebarSection field="categories" terms={terms.categories} />
      <SidebarSection field="tags" terms={terms.tags} />
    </aside>
  );
}
