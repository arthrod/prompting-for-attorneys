// Writes the static site to dist/: public/ as is, plus one HTML file per page.
// Lessons are evaluated here because Workers do not allow `new Function`.
import { cp, mkdir, rm, writeFile, readFile } from "node:fs/promises";
import { loadLessons, renderPage } from "../src/page.ts";

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await cp("public", "dist", { recursive: true });

const index = await readFile("index.html", "utf8");
const source = await readFile("public/js/lessons.js", "utf8");
const pages: Array<string | null> = [null, ...loadLessons(source).map((lesson) => lesson.slug)];
for (const slug of pages) {
  const html = renderPage(index, source, slug);
  if (!html) throw new Error(`page missing: ${slug}`);
  await writeFile(`dist/${slug ?? "index"}.html`, html);
}
console.log(`built ${pages.length} pages`);
