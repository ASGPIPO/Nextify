import { useEffect, useRef, useState } from "react";
import { aggregateSearchResults, type SearchAggregation } from "@/lib/search/aggregate";
import { createSearchClient, type IndexStatus } from "./search-client";

const SEARCH_DELAY_MS = 150;
const MIN_QUERY_LENGTH = 2;

export type SearchView =
  | { status: "results"; aggregation: SearchAggregation }
  | { status: "prompt" | "loading" | "unavailable" | "searching" | "empty" };

function searchView(
  query: string,
  indexStatus: IndexStatus,
  result: { query: string; aggregation: SearchAggregation } | null,
): SearchView {
  if (query.trim().length < MIN_QUERY_LENGTH) return { status: "prompt" };
  if (indexStatus !== "ready") return { status: indexStatus };
  if (!result || result.query !== query) return { status: "searching" };
  if (result.aggregation.articles.length === 0) return { status: "empty" };
  return { status: "results", aggregation: result.aggregation };
}

export function usePostSearch(open: boolean, onResults: () => void) {
  const [query, setQuery] = useState("");
  const [indexStatus, setIndexStatus] = useState<IndexStatus>("loading");
  const [result, setResult] = useState<{ query: string; aggregation: SearchAggregation } | null>(null);
  const clientRef = useRef<ReturnType<typeof createSearchClient> | null>(null);

  useEffect(() => {
    const client = createSearchClient({
      onStatus: setIndexStatus,
      onResults(query, hits) {
        setResult({ query, aggregation: aggregateSearchResults(hits, query) });
        onResults();
      },
    });
    clientRef.current = client;
    return () => {
      client.dispose();
      clientRef.current = null;
    };
  }, [onResults]);

  useEffect(() => {
    const client = clientRef.current;
    if (!open || !client) {
      setQuery("");
      setResult(null);
      return;
    }

    client.open();
    return () => client.close();
  }, [open, onResults]);

  useEffect(() => {
    const client = clientRef.current;
    if (!open || !client || indexStatus !== "ready" || query.trim().length < MIN_QUERY_LENGTH) return;

    const timer = setTimeout(() => client.search(query), SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      client.cancelSearch();
    };
  }, [open, query, indexStatus, onResults]);

  function updateQuery(next: string) {
    if (next === query) return;
    clientRef.current?.cancelSearch();
    setResult(null);
    setQuery(next);
  }

  return { query, updateQuery, view: searchView(query, indexStatus, result) };
}
