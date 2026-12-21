import type MiniSearch from "minisearch";
import { withBasePath } from "../../lib/routes.ts";
import type { SearchHit } from "../../lib/search/aggregate.ts";
import { searchOptions } from "../../lib/search/index-options.ts";

export async function loadSearchIndex(signal?: AbortSignal): Promise<MiniSearch<SearchHit>> {
  const [response, { default: MiniSearch }] = await Promise.all([
    fetch(withBasePath("/search-index.json"), { signal }),
    import("minisearch"),
  ]);
  if (!response.ok) throw new Error(`Search index request failed: ${response.status}`);
  return MiniSearch.loadJSON(await response.text(), searchOptions);
}

export function searchIndex(index: MiniSearch<SearchHit>, query: string): SearchHit[] {
  return index.search(query, { combineWith: "OR" }) as unknown as SearchHit[];
}
