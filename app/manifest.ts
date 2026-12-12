import type { MetadataRoute } from "next";

// Installable on a phone's home screen: Relorum is meant to be opened like
// a banking app, for a quick look.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Relorum",
    short_name: "Relorum",
    description: "Your money at a glance, without opening your bank's app.",
    start_url: "/",
    display: "standalone",
    background_color: "#0e0e0f",
    theme_color: "#0e0e0f",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
