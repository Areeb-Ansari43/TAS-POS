import type { MetadataRoute } from "next";

/** Makes the POS installable: home screen on iPad/iPhone/Android, dock or Start menu on desktop. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "The Auto Surgeon POS",
    short_name: "Auto Surgeon",
    description: "Job cards, invoices and card payments for The Auto Surgeon.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#121214",
    theme_color: "#121214",
    lang: "en-GB",
    dir: "ltr",
    categories: ["business", "productivity", "finance"],
    launch_handler: { client_mode: ["focus-existing", "auto"] },
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Job cards", url: "/jobs", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Invoices", url: "/invoices", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Payments", url: "/payments", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Customers", url: "/customers", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
