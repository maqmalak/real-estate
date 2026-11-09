// Renders the diagrams of the Process flow & DFD book (docs/guides/_dfd.html, built by tools/guides/dfd_book.py) to PNG
// for the FSD deck: docs/fsd-assets/book-dfd/NN.png (one per page, in book order) + index.json with titles and captions.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const DOCS = new URL("../../docs/", import.meta.url).pathname;
const out = DOCS + "fsd-assets/book-dfd/";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2.5 });
await page.goto("file://" + DOCS + "guides/_dfd.html", { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
const pages = page.locator("section.pg:not(.cover)");
const n = await pages.count();
const index = [];
for (let i = 0; i < n; i++) {
  const sec = pages.nth(i);
  const title = (await sec.locator(".bar h1").innerText()).trim();
  const sub = (await sec.locator(".bar span").innerText().catch(() => "")).trim();
  const cap = (await sec.locator(".cap").innerText().catch(() => "")).trim().replace(/^\d+\s*·\s*/, "");
  const file = `${String(i + 1).padStart(2, "0")}.png`;
  await sec.locator(".body svg").screenshot({ path: out + file });
  index.push({ file, title, sub, cap });
  console.log("rendered", file, title);
}
writeFileSync(out + "index.json", JSON.stringify(index, null, 1));
await browser.close();
