import type { MetadataRoute } from "next";

const ICONS = "/assets/sundew-logo-assets";

/** Makes Sundew installable: a home screen icon that opens full screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Sundew",
    short_name: "Sundew",
    description: "TCF Canada listening, reading, writing and speaking practice.",
    lang: "en",
    // Signed-out visitors are sent to /login and return here afterwards.
    start_url: "/today",
    scope: "/",
    display: "standalone",
    // Same as --background in globals.css.
    background_color: "#fcfbf8",
    theme_color: "#fcfbf8",
    icons: [
      { src: `${ICONS}/sundew-app-icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${ICONS}/sundew-app-icon-512.png`, sizes: "512x512", type: "image/png" },
      // The duck fits inside Android's crop circle, so the same file works as the maskable icon.
      { src: `${ICONS}/sundew-app-icon-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
