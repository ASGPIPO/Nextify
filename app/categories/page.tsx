import type { Metadata } from "next";
import { getCategories } from "@/lib/content";


import { sortTaxonomyByCount } from "@/lib/taxonomy";
import { CategoriesIcon } from "@/components/icons";
import { isAdmin } from "@/lib/auth";
import { TaxonomyList } from "@/components/TaxonomyList";

export const metadata: Metadata = { title: "Categories" };

/** Categories page: lists all categories with their post counts */
export default async function CategoriesPage() {
  const admin = await isAdmin();
  const categories = getCategories(admin);
  const list = sortTaxonomyByCount(categories);
  return (
    <TaxonomyList
      title="Categories"
      icon={<CategoriesIcon />}
      list={list}
      baseUrl="/categories"
    />
  );
}
