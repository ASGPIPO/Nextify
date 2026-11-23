import type { SearchHit } from "../../lib/search/aggregate.ts";
import { loadSearchIndex, searchIndex } from "./search-index.ts";
import type { SearchWorkerIncomingMessage, SearchWorkerOutgoingMessage } from "./search.worker.ts";

export type IndexStatus = "loading" | "ready" | "unavailable";

interface SearchClientCallbacks {
  onStatus: (status: IndexStatus) => void;
  onResults: (query: string, hits: SearchHit[]) => void;
}

export function createSearchClient({ onStatus, onResults }: SearchClientCallbacks) {
  let isOpen = false;
  let worker: Worker | null = null;
  let workerReady = false;
  let fallbackIndex: Awaited<ReturnType<typeof loadSearchIndex>> | null = null;
  let fallbackLoad: AbortController | null = null;
  let requestId = 0;
  let pending: { id: number; query: string } | null = null;

  function stopWorker() {
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      worker = null;
    }
    workerReady = false;
  }

  async function loadFallback() {
    const load = new AbortController();
    fallbackLoad = load;
    onStatus("loading");
    try {
      const index = await loadSearchIndex(load.signal);
      if (load.signal.aborted) return;
      fallbackIndex = index;
      onStatus("ready");
    } catch {
      if (!load.signal.aborted) onStatus("unavailable");
    } finally {
      if (fallbackLoad === load) fallbackLoad = null;
    }
  }

  function workerFailed() {
    stopWorker();
    pending = null;
    if (isOpen) void loadFallback();
  }

  function onMessage({ data }: MessageEvent<SearchWorkerOutgoingMessage>) {
    if (data?.type === "READY") {
      workerReady = true;
      if (isOpen) onStatus("ready");
    } else if (data?.type === "RESULT" && pending?.id === data.id) {
      const { query } = pending;
      pending = null;
      onResults(query, data.results);
    } else if (data?.type === "ERROR" && (data.id === undefined || data.id === pending?.id)) {
      workerFailed();
    }
  }

  function open() {
    if (isOpen) return;
    isOpen = true;
    onStatus(workerReady ? "ready" : "loading");
    if (worker) return;

    try {
      worker = new Worker(new URL("./search.worker.ts", import.meta.url));
      worker.onmessage = onMessage;
      worker.onerror = workerFailed;
      worker.postMessage({ type: "INIT" } satisfies SearchWorkerIncomingMessage);
    } catch {
      workerFailed();
    }
  }

  function cancelSearch() {
    pending = null;
  }

  function close() {
    isOpen = false;
    cancelSearch();
    fallbackLoad?.abort();
    fallbackLoad = null;
    fallbackIndex = null;
  }

  function search(query: string) {
    if (!isOpen) return;

    if (fallbackIndex) {
      try {
        onResults(query, searchIndex(fallbackIndex, query));
      } catch {
        fallbackIndex = null;
        onStatus("unavailable");
      }
      return;
    }

    if (!worker || !workerReady) return;
    const id = ++requestId;
    pending = { id, query };
    try {
      worker.postMessage({ type: "SEARCH", id, query } satisfies SearchWorkerIncomingMessage);
    } catch {
      workerFailed();
    }
  }

  function dispose() {
    close();
    stopWorker();
  }

  return { open, close, search, cancelSearch, dispose };
}
