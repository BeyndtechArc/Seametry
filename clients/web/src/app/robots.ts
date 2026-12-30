import type { MetadataRoute } from "next";

// Public pages render on every request today, so crawler hits on the app,
// admin and API surfaces cost function time and only reach sign-in or JSON.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/app", "/admin", "/api/", "/sign-in", "/unsubscribe"],
      },
    ],
  };
}
