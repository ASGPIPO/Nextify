import type { SearchOptions } from "minisearch";

/**
 * Split an already-case-preserved latin word on camelCase boundaries:
 * CompletableFuture → [Completable, Future]; HTTPServer → [HTTP, Server] (a run of
 * capitals followed by lowercase ends the acronym). Must run BEFORE lowercasing.
 */
function camelSplit(word: string): string[] {
  return word
    .replace(/([a-z0-9])([A-Z])/g, "$1\u0000$2")
    .replace(/([A-Z]{2,})([A-Z][a-z])/g, "$1\u0000$2")
    .split("\u0000")
    .filter(Boolean);
}

/**
 * CJK-aware tokenizer: latin/digit runs → lowercased words; CJK runs → rolling bigrams.
 * MiniSearch's default tokenizer treats an unspaced CJK run as ONE token and only does
 * prefix matching, so "入门" can't hit "Nginx快速入门". Bigramming fixes that.
 * Used for both indexing (tokenize) and query segmentation (processTerm) so they match.
 *
 * Recall-oriented term expansion (index and query sides are identical, so they stay
 * consistent — MiniSearch feeds tokenize() output through processTerm() on both paths):
 *  - "C++" / "C#": normalized to the single term `cpp` / `csharp` — otherwise both
 *    collapse to bare `c` and return identical result sets.
 *  - camelCase: CompletableFuture → [completablefuture, completable, future] (full
 *    form + subwords, so querying a subword alone still hits).
 *  - `_` / `-` separators: user_name → [user_name, user, name]; the full form keeps
 *    separators normalized to `_` so user_name and user-name match each other.
 *  - single-CJK-char and CJK-bigram behavior unchanged; all output lowercased.
 */
export function cjkTokenize(text: string): string[] {
  const out: string[] = [];
  // Alternation order matters: the C++/C# literals must win over the plain latin run.
  const re = /c\+\+|c#|[a-z0-9]+(?:[_-][a-z0-9]+)*|[一-鿿㐀-䶿]+/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const seg = m[0];
    if (seg === "c++" || seg === "C++") {
      out.push("cpp");
    } else if (seg === "c#" || seg === "C#") {
      out.push("csharp");
    } else if (/[A-Za-z0-9]/.test(seg)) {
      // Latin segment: emit the full form (separators normalized to `_`) …
      const full = seg.toLowerCase().replace(/-/g, "_");
      out.push(full);
      // … then each `_`/`-`-separated part and each camelCase subword, so queries
      // using only a part still match. No extra emission when there is nothing to split.
      for (const part of seg.split(/[_-]/)) {
        const p = part.toLowerCase();
        if (p && p !== full) out.push(p);
        const pieces = camelSplit(part);
        if (pieces.length > 1) {
          for (const piece of pieces) {
            const w = piece.toLowerCase();
            if (w !== full && w !== p) out.push(w);
          }
        }
      }
    } else if (seg.length === 1) {
      out.push(seg);
    } else {
      for (let i = 0; i + 1 < seg.length; i++) out.push(seg.substring(i, i + 2));
    }
  }
  return out;
}

export const searchOptions = {
  // `title` (article title) is searchable but only the intro doc carries it, so an
  // article-title query matches the article once, not every section. `pageTitle` below is the
  // display label on every doc and is stored-only (NOT searchable) to avoid that flooding.
  fields: ["title", "heading", "body", "tags"],
  storeFields: ["pageTitle", "heading", "slug", "excerpt", "body", "anchor"],
  tokenize: cjkTokenize,
  searchOptions: {
    boost: { title: 3, heading: 2, tags: 2, body: 1 },
    fuzzy: 0.2,
    prefix: true,
    combineWith: "AND" as SearchOptions["combineWith"],
    processTerm: (term: string) => cjkTokenize(term),
  },
};
