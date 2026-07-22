import type { Metadata } from "next";
import { getTags } from "@/lib/content";


import { sortTaxonomyByCount } from "@/lib/taxonomy";
import { TagsIcon } from "@/components/icons";
import { isAdmin } from "@/lib/auth";
import { TaxonomyList } from "@/components/TaxonomyList";

export const metadata: Metadata = { title: "Tags" };

/** Tags page: lists all tags with their post counts */
export default async function TagsPage() {
  const admin = await isAdmin();
  const tags = getTags(admin);
  const list = sortTaxonomyByCount(tags);
  return (
    <TaxonomyList
      title="Tags"
      icon={<TagsIcon />}
      list={list}
      baseUrl="/tags"
    />
  );
}
