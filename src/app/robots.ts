import type { MetadataRoute } from "next";

/** A private members' app: nothing here should be indexed. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
