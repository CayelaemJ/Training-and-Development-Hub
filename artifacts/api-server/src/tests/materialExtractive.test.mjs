import test from "node:test";
import assert from "node:assert/strict";
import { findMaterialExcerpts } from "../lib/materialRetrieval.ts";

const source = "Start with a diagram showing how sunlight reaches a leaf. Chlorophyll absorbs some of the sunlight that reaches a green leaf. Photosynthesis uses energy from sunlight to make sugars. A fraction describes part of a whole.";

test("local passages are verbatim, limited, and ranked by query word matches", () => {
  const excerpts = findMaterialExcerpts(source, "How does photosynthesis use energy from sunlight?");
  assert.equal(excerpts[0], "Photosynthesis uses energy from sunlight to make sugars.");
  assert.ok(excerpts.length <= 3 && excerpts.every(excerpt => source.includes(excerpt)));
});

test("unmatched questions yield no unsupported passages", () => {
  assert.deepEqual(findMaterialExcerpts(source, "Why do quadratic roots factorise?"), []);
});

test("an overview request returns bounded original sentences without duplicate passages", () => {
  const summary = findMaterialExcerpts(source + " " + source, "Summarise this material.");
  assert.equal(summary.length, 3);
  assert.equal(new Set(summary).size, summary.length);
  assert.ok(summary.every(excerpt => source.includes(excerpt)));
});

test("local retrieval handles Unicode and common regional language text as source data", () => {
  const af = "Blare absorbeer sonlig en help die plant om energie te verkry.";
  assert.deepEqual(findMaterialExcerpts(af, "Waarom absorbeer blare sonlig?"), [af]);
});
