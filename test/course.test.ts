import { test } from "bun:test";
import { readFile } from "node:fs/promises";
import { deepEqual as assertEquals } from "node:assert/strict";
import { MODELS } from "../src/models.ts";

const read = (url: URL) => readFile(url, "utf8");

const SLUGS = [
  "persona",
  "context",
  "constraints",
  "examples",
  "steps",
  "extract",
  "drafting",
  "ambiguity",
  "jurisdictions",
  "recency",
];

test("the bundle still has the ten lessons and the live try-it wiring", async () => {
  const lessons = await read(new URL("../public/js/lessons.js", import.meta.url));
  const slugs = [...lessons.matchAll(/slug:"([^"]+)"/g)].map((m) => m[1]);
  assertEquals(slugs, SLUGS);

  const app = await read(new URL("../public/js/app.js", import.meta.url));
  assertEquals(app.includes("window.claude"), false);
  assertEquals(app.includes("https://arthur.law/contact/"), true);
  assertEquals(app.includes("fetch('/api/complete'"), true);
  assertEquals(app.includes("sk-"), false);

  const css = await read(new URL("../public/css/tokens.css", import.meta.url));
  for (const banned of ["#00274C", "#FF5C00", "#1F8A5B", "#2A6FDB", "#1E1E1E", "#2A2A2A", "#333333", "#FFFFFF"]) {
    assertEquals(css.includes(banned), false, banned);
  }
  const base = await read(new URL("../public/css/base.css", import.meta.url));
  assertEquals(base.includes("#4A4A47"), false);

  const server = await read(new URL("../src/index.ts", import.meta.url));
  assertEquals(server.includes("sk-"), false);
});

test("the picker offers exactly the models the Worker routes to", async () => {
  const app = await read(new URL("../public/js/app.js", import.meta.url));
  const listed = [...app.matchAll(/\{ id: '([^']+)', name: '([^']+)' \}/g)].map((m) => [m[1], m[2]]);
  assertEquals(listed, MODELS.map((m) => [m.id, m.name]));
});
