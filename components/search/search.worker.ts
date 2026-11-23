import type { SearchHit } from "@/lib/search/aggregate";
import { loadSearchIndex, searchIndex } from "./search-index";

export type SearchWorkerIncomingMessage =
  | { type: "INIT" }
  | { type: "SEARCH"; id: number; query: string };

export type SearchWorkerOutgoingMessage =
  | { type: "READY" }
  | { type: "RESULT"; id: number; results: SearchHit[] }
  | { type: "ERROR"; id?: number; error?: string };

const worker = self as unknown as Worker;
let indexPromise: ReturnType<typeof loadSearchIndex> | undefined;

function getIndex() {
  indexPromise ??= loadSearchIndex().catch((error) => {
    indexPromise = undefined;
    throw error;
  });
  return indexPromise;
}

worker.addEventListener("message", async ({ data }: MessageEvent<SearchWorkerIncomingMessage>) => {
  if (data?.type !== "INIT" && data?.type !== "SEARCH") return;

  try {
    const index = await getIndex();
    const reply: SearchWorkerOutgoingMessage = data.type === "INIT"
      ? { type: "READY" }
      : { type: "RESULT", id: data.id, results: searchIndex(index, data.query) };
    worker.postMessage(reply);
  } catch (error) {
    worker.postMessage({
      type: "ERROR",
      id: data.type === "SEARCH" ? data.id : undefined,
      error: error instanceof Error ? error.message : String(error),
    } satisfies SearchWorkerOutgoingMessage);
  }
});
