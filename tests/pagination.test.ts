import assert from "node:assert/strict";
import test from "node:test";

import { parseArchivePage } from "../lib/pagination.ts";

test("paginated archives accept only existing canonical pages", () => {
  assert.equal(parseArchivePage("2", 3), 2);
  assert.equal(parseArchivePage("3", 3), 3);

  for (const value of ["1", "0", "-1", "02", "2extra", "abc", "4"]) {
    assert.equal(parseArchivePage(value, 3), null, value);
  }
});
