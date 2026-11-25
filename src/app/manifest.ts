import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  // display_override: Chrome 데스크톱에서 타이틀바 없는 borderless 우선
  return {
    name: "totd",
    short_name: "totd",
    description: "오늘 할 일을 적고 진행을 체크하는 데스크 팝업",
    start_url: "/",
    scope: "/",
    id: "/",
    display: "standalone",
    display_override: [
      "borderless",
      "window-controls-overlay",
      "standalone",
    ],
    orientation: "any",
    background_color: "#F2F4F6",
    theme_color: "#F2F4F6",
    lang: "ko",
    categories: ["productivity", "utilities"],
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  } as MetadataRoute.Manifest;
}
