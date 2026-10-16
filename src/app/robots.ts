import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    // Dashboards, the API and private tracking links have nothing to index.
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/customer", "/rider", "/admin", "/track/"] },
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
