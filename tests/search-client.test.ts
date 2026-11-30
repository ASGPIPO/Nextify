import assert from "node:assert/strict";
import test from "node:test";
import { createSearchClient } from "../components/search/search-client.ts";
import type {
  SearchWorkerIncomingMessage,
  SearchWorkerOutgoingMessage,
} from "../components/search/search.worker.ts";

test("a replaced query and a closed dialog discard late Worker results", (t) => {
  const workers: FakeWorker[] = [];
  class FakeWorker {
    onmessage: ((event: { data: SearchWorkerOutgoingMessage }) => void) | null = null;
    onerror = null;
    messages: SearchWorkerIncomingMessage[] = [];

    constructor() {
      workers.push(this);
    }

    postMessage(message: SearchWorkerIncomingMessage) {
      this.messages.push(message);
    }

    respond(data: SearchWorkerOutgoingMessage) {
      this.onmessage?.({ data });
    }

    terminate() {}
  }

  const originalWorker = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  Object.defineProperty(globalThis, "Worker", { configurable: true, value: FakeWorker });
  t.after(() => {
    if (originalWorker) Object.defineProperty(globalThis, "Worker", originalWorker);
    else Reflect.deleteProperty(globalThis, "Worker");
  });

  const received: string[] = [];
  const client = createSearchClient({
    onStatus() {},
    onResults(query) { received.push(query); },
  });
  client.open();
  const [worker] = workers;
  assert.deepEqual(worker.messages, [{ type: "INIT" }]);
  worker.respond({ type: "READY" });

  client.search("first");
  client.cancelSearch();
  const first = worker.messages.at(-1);
  assert.equal(first?.type, "SEARCH");
  worker.respond({ type: "RESULT", id: first.id, results: [] });
  assert.deepEqual(received, []);

  client.search("second");
  const second = worker.messages.at(-1);
  assert.equal(second?.type, "SEARCH");
  worker.respond({ type: "RESULT", id: first.id, results: [] });
  worker.respond({ type: "ERROR", id: first.id });
  worker.respond({ type: "RESULT", id: second.id, results: [] });
  assert.deepEqual(received, ["second"]);

  client.search("third");
  const third = worker.messages.at(-1);
  assert.equal(third?.type, "SEARCH");
  client.close();
  client.open();
  worker.respond({ type: "RESULT", id: third.id, results: [] });
  assert.deepEqual(received, ["second"]);
  assert.equal(workers.length, 1, "the ready Worker is reused");
  client.dispose();
});
