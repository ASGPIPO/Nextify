import Link from "next/link";
import { taxonomyPath } from "@/lib/routes";
import type { TaxonomyField, TaxonomyTerm } from "@/lib/taxonomy";
import { taxonomyPresentation } from "./taxonomy-presentation";

interface TaxonomyListProps {
  field: TaxonomyField;
  terms: readonly TaxonomyTerm[];
}

export function TaxonomyList({ field, terms }: TaxonomyListProps) {
  const { title, Icon } = taxonomyPresentation[field];
  return (
    <main id="main">
      <h2>
        <span className="icon"><Icon /></span> {title}
      </h2>
      <br style={{ marginBottom: "10px" }} />
      <div className="row">
        {terms.map((item) => (
          <ul key={item.slug}>
            <li>
              <Link
                className="title is-5 is-size-6-mobile"
                href={taxonomyPath(field, item.slug)}
              >
                {item.name}
              </Link>{" "}
              {item.count} post{item.count !== 1 ? "s" : ""}
            </li>
          </ul>
        ))}
      </div>
    </main>
  );
}
