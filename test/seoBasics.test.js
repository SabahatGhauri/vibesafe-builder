const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

// Guards for the on-page basics search engines read on every indexable page:
// a title that is not cut off, a description that fits the snippet, a sitemap
// entry, and (for blog posts) breadcrumbs and a modified date.
const PUBLIC = path.join(__dirname, "..", "public");
const SITE = "https://vibesafebuilder.com";

function htmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return htmlFiles(p);
    return e.name.endsWith(".html") ? [p] : [];
  });
}

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');

// Pages meant for search: not noindex, and not the Search Console token file.
const indexable = htmlFiles(PUBLIC).filter((f) => {
  const html = fs.readFileSync(f, "utf8");
  return !/name="robots" content="[^"]*noindex/.test(html) && !/^google[0-9a-f]+\.html$/.test(path.basename(f));
});

function jsonLd(html) {
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  return [...html.matchAll(re)].map((m) => JSON.parse(m[1]));
}

test("indexable pages have a title of at most 60 characters", () => {
  for (const f of indexable) {
    const m = fs.readFileSync(f, "utf8").match(/<title>([^<]*)<\/title>/);
    assert.ok(m, `${path.relative(PUBLIC, f)} has no <title>`);
    assert.ok(decode(m[1]).length <= 60, `${path.relative(PUBLIC, f)} title is ${decode(m[1]).length} chars`);
  }
});

test("indexable pages have a meta description of 70 to 160 characters", () => {
  for (const f of indexable) {
    const m = fs.readFileSync(f, "utf8").match(/<meta name="description" content="([^"]*)"/);
    assert.ok(m, `${path.relative(PUBLIC, f)} has no meta description`);
    const len = decode(m[1]).length;
    assert.ok(len >= 70 && len <= 160, `${path.relative(PUBLIC, f)} description is ${len} chars`);
  }
});

test("every indexable page is in the sitemap", () => {
  const sitemap = fs.readFileSync(path.join(PUBLIC, "sitemap.xml"), "utf8");
  for (const f of indexable) {
    const rel = path.relative(PUBLIC, f).split(path.sep).join("/");
    const url = rel === "landing.html" ? `${SITE}/` : `${SITE}/${rel}`;
    assert.ok(sitemap.includes(`<loc>${url}</loc>`), `${rel} missing from sitemap.xml`);
  }
});

test("blog posts carry breadcrumbs and a modified date", () => {
  for (const f of htmlFiles(path.join(PUBLIC, "blog"))) {
    const blocks = jsonLd(fs.readFileSync(f, "utf8"));
    const post = blocks.find((d) => d["@type"] === "BlogPosting");
    assert.ok(post.dateModified >= post.datePublished, `${path.basename(f)} dateModified`);
    const crumbs = blocks.find((d) => d["@type"] === "BreadcrumbList");
    assert.ok(crumbs, `${path.basename(f)} has no BreadcrumbList`);
    const items = crumbs.itemListElement;
    assert.strictEqual(items[items.length - 1].item, `${SITE}/blog/${path.basename(f)}`);
  }
});

test("no anchor end tag is left unclosed", () => {
  for (const f of htmlFiles(PUBLIC)) {
    assert.doesNotMatch(fs.readFileSync(f, "utf8"), /<\/a\s*\n/, `${path.relative(PUBLIC, f)} has "</a" without ">"`);
  }
});

test("llms.txt only links to pages that exist", () => {
  const txt = fs.readFileSync(path.join(PUBLIC, "llms.txt"), "utf8");
  for (const [, p] of txt.matchAll(/\(https:\/\/vibesafebuilder\.com\/([^)]*)\)/g)) {
    const file = p === "" ? "landing.html" : p;
    assert.ok(fs.existsSync(path.join(PUBLIC, file)), `llms.txt links to missing ${p}`);
  }
});
