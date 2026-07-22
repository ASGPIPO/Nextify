import Link from "next/link";
import { ReactNode } from "react";

interface TaxonomyListProps {
  title: string;
  icon: ReactNode;
  list: { name: string; slug: string; count: number }[];
  baseUrl: string;
}

export function TaxonomyList({ title, icon, list, baseUrl }: TaxonomyListProps) {
  return (
    <main id="main">
      <h2>
        <span className="icon">{icon}</span> {title}
      </h2>
      <br style={{ marginBottom: "10px" }} />
      <div className="row">
        {list.map((item) => (
          <ul key={item.slug}>
            <li>
              <Link
                className="title is-5 is-size-6-mobile"
                href={`${baseUrl}/${item.slug}/`}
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
