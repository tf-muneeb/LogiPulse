import assert from "node:assert/strict";
import { describe, it } from "node:test";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { FAQ } from "@/components/landing/faq";
import { SECTIONS } from "@/components/landing/nav";
import { ESCALATION, MAX_ACTIVE_JOBS_PER_RIDER, PRICING, RIDER_SHARE } from "@/lib/domain";
import { SITE } from "@/lib/site";

describe("landing copy stays true to the product", () => {
  const text = FAQ.map((f) => `${f.q} ${f.a}`).join("\n");
  it("quotes the real pricing, escalation, job cap and rider share", () => {
    for (const fact of [
      `Rs ${PRICING.base} base`,
      `Rs ${PRICING.perKm} per road kilometre`,
      `×${PRICING.priority.HIGH}`,
      `×${PRICING.priority.URGENT}`,
      `Rs ${PRICING.minFare} minimum`,
      `after ${ESCALATION.normalToHighMin} minutes`,
      `after ${ESCALATION.highToUrgentMin}`,
      `up to ${MAX_ACTIVE_JOBS_PER_RIDER} deliveries`,
      `${RIDER_SHARE * 100}% of every fare`,
    ]) {
      assert.ok(text.includes(fact), `FAQ should mention "${fact}"`);
    }
  });
  it("has unique, non-empty questions and answers", () => {
    assert.equal(new Set(FAQ.map((f) => f.q)).size, FAQ.length);
    assert.ok(FAQ.every((f) => f.q.endsWith("?") && f.a.length > 40));
  });
  it("in-page navigation points at sections that exist on the page", () => {
    assert.deepEqual(SECTIONS.map((s) => s.href), ["/#services", "/#how-it-works", "/#network", "/#pricing", "/#faq"]);
  });
});

describe("SEO files", () => {
  it("robots allows the marketing site and keeps private areas out", () => {
    const r = robots();
    const rules = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    assert.equal(rules.allow, "/");
    for (const p of ["/api/", "/customer", "/rider", "/admin", "/track/"]) assert.ok((rules.disallow as string[]).includes(p), p);
    assert.equal(r.sitemap, `${SITE.url}/sitemap.xml`);
  });
  it("sitemap lists only public pages, as absolute URLs", () => {
    const urls = sitemap().map((e) => e.url);
    assert.deepEqual(urls.map((u) => new URL(u).pathname), ["/", "/signup", "/login", "/privacy", "/terms"]);
    assert.ok(urls.every((u) => u.startsWith(SITE.url)));
    assert.ok(!SITE.url.endsWith("/"), "no trailing slash, so paths don't double up");
  });
});
