import type { MetadataRoute } from "next";

// The API answers the app, not a reader, and sign-in has nothing to index.
// The Admin is left out on purpose: naming it here would advertise it.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/sign-in"] } };
}
