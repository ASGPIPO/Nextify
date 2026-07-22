import Link from "next/link";
import { getTags, getCategories } from "@/lib/content";
import { sortTaxonomyByRecency } from "@/lib/taxonomy";
import { CategoriesIcon, TagsIcon } from "./icons";

/** Right sidebar for taxonomies */
export async function Sidebar() {
  const [tags, categories] = await Promise.all([getTags(), getCategories()]);
  const catList = sortTaxonomyByRecency(categories).slice(0, 10);
  const tagList = sortTaxonomyByRecency(tags).slice(0, 10);

  return (
    <aside className="sidebar">
      {catList.length > 0 && (
        <>
          <h3 className="taxonomy">
            <span className="icon">
              <CategoriesIcon />
            </span>
            <Link href="/categories/">Categories</Link>
          </h3>
          <ul className="nav-list sidenav">
            {catList.map((category) => (
              <li key={category.slug}>
                <Link href={`/categories/${category.slug}/`}>
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {tagList.length > 0 && (
        <>
          <p />
          <h3 className="taxonomy">
            <span className="icon">
              <TagsIcon />
            </span>
            <Link href="/tags/">Tags</Link>
          </h3>
          <ul className="nav-list sidenav">
            {tagList.map((tag) => (
              <li key={tag.slug}>
                <Link href={`/tags/${tag.slug}/`}>
                  {tag.name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}
