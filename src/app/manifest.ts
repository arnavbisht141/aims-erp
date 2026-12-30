import type { MetadataRoute } from "next";

/** Lets members "Add to Home Screen" on their phones, which helps the weekly-use goal (D-003). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AIMS Workspace",
    short_name: "AIMS",
    description: "Meets, projects, opportunities and people at the AI & ML Society, DTU.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f6f4",
    theme_color: "#f7f6f4",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
