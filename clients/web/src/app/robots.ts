import type { MetadataRoute } from "next";

// The API answers the app, not a reader, and sign-in has nothing to index.
// /app, /admin and /unsubscribe render on every request, so a crawler that
// reads them spends function time on pages that have nothing to index. Naming
// the Admin here tells a crawler to stay away; it does not protect it.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/sign-in", "/app", "/admin", "/unsubscribe"],
    },
  };
}
