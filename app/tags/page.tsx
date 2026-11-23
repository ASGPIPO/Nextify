import type { Metadata } from "next";
import { TaxonomyIndexPage } from "@/app/_archive/taxonomy-archive";

export const metadata: Metadata = { title: "Tags" };

export default function TagsPage() {
  return <TaxonomyIndexPage field="tags" />;
}
