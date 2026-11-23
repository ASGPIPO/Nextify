import type { Metadata } from "next";
import { TaxonomyIndexPage } from "@/app/_archive/taxonomy-archive";

export const metadata: Metadata = { title: "Categories" };

export default function CategoriesPage() {
  return <TaxonomyIndexPage field="categories" />;
}
