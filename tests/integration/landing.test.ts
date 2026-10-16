import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { BASE, login, pool, request } from "./helpers";

after(() => pool.end());

const meta = (html: string, attr: "name" | "property", key: string) =>
  new RegExp(`<meta ${attr}="${key.replace(/[:.]/g, "\\$&")}" content="([^"]*)"`).exec(html)?.[1];

describe("landing page (/)", () => {
  it("is served to visitors with full SEO metadata", async () => {
    const r = await request("/");
    assert.equal(r.status, 200);
    const html = r.body as string;
    assert.match(html, /<html lang="en"/);
    assert.match(html, /<title>LogiPulse: same-day courier and parcel delivery in Karachi<\/title>/);
    assert.ok((meta(html, "name", "description") ?? "").length > 80);
    assert.match(html, /<link rel="canonical" href="https?:\/\/[^"\/]+\/?"/);
    assert.equal(meta(html, "property", "og:type"), "website");
    assert.ok(meta(html, "property", "og:title"));
    assert.match(meta(html, "property", "og:image") ?? "", /^https?:\/\/.+\/opengraph-image/);
    assert.equal(meta(html, "name", "twitter:card"), "summary_large_image");
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1/);
  });

  it("has one h1 and a heading outline without skipped levels", async () => {
    const html = (await request("/")).body as string;
    const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
    assert.equal(levels.filter((l) => l === 1).length, 1);
    assert.equal(levels[0], 1);
    levels.forEach((l, i) => i > 0 && assert.ok(l <= levels[i - 1] + 1, `h${levels[i - 1]} → h${l}`));
  });

  it("ships valid structured data, including the FAQ", async () => {
    const html = (await request("/")).body as string;
    const raw = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1];
    assert.ok(raw, "JSON-LD present");
    const data = JSON.parse(raw!) as { "@type": string; mainEntity?: unknown[] }[];
    assert.deepEqual(data.map((d) => d["@type"]).sort(), ["FAQPage", "Organization", "Service", "WebSite"]);
    assert.ok((data.find((d) => d["@type"] === "FAQPage")!.mainEntity ?? []).length >= 8);
  });

  it("renders every section's content in the HTML (crawlable, works without JavaScript)", async () => {
    const html = (await request("/")).body as string;
    for (const id of ["how-it-works", "services", "network", "pricing", "faq"]) assert.match(html, new RegExp(`id="${id}"`), id);
    for (const text of ["We deliver", "Who we are", "We deliver very carefully", "Our services", "Our network covers all of", "Simple pricing", "Questions, answered"]) assert.ok(html.includes(text), text);
  });

  it("sends signed-in people straight to their dashboard", async () => {
    const c = await login("customer@logipulse.pk");
    const r = await request("/", { cookie: c.cookie });
    assert.equal(r.status, 307);
    assert.equal(new URL(r.headers.get("location")!, BASE).pathname, "/customer");
  });
});

describe("supporting pages and files", () => {
  it("privacy and terms are public, titled and canonical", async () => {
    for (const [path, title] of [["/privacy", "Privacy"], ["/terms", "Terms of use"]]) {
      const r = await request(path);
      assert.equal(r.status, 200, path);
      assert.match(r.body as string, new RegExp(`<title>${title} · LogiPulse</title>`));
      assert.match(r.body as string, new RegExp(`<link rel="canonical" href="[^"]+${path}"`));
    }
  });
  it("robots.txt and sitemap.xml", async () => {
    const robots = (await request("/robots.txt")).body as string;
    assert.match(robots, /Allow: \//);
    assert.match(robots, /Disallow: \/admin/);
    assert.match(robots, /Sitemap: .+\/sitemap\.xml/);
    const sm = (await request("/sitemap.xml")).body as string;
    for (const p of ["/privacy", "/terms", "/signup"]) assert.ok(sm.includes(`${p}</loc>`), p);
  });
  it("Open Graph image is a 1200×630 PNG", async () => {
    const res = await fetch(`${BASE}/opengraph-image`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/png");
    const buf = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([buf.readUInt32BE(16), buf.readUInt32BE(20)], [1200, 630]);
  });
  it("health reports a healthy, migrated database", async () => {
    const r = await request("/api/health");
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
  });
});
