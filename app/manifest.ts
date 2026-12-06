import type { MetadataRoute } from "next";

// Lets engineers "Add to Home screen" so it opens like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Prokolpo Site Tasks",
    short_name: "Prokolpo",
    start_url: "/",
    display: "standalone",
    background_color: "#F7F2EB",
    theme_color: "#9E1F64",
    icons: [{ src: "/logo-mark.png", sizes: "311x249", type: "image/png" }],
  };
}
