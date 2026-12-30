import { TotdApp } from "@/components/totd-app";

const DESKTOP_PREVIEW_REDIRECT = `(function(){try{var q=new URLSearchParams(location.search);if(q.get("popup")==="1"||q.get("desktop")==="1"||q.get("view")==="mobile")return;if(window.totdDesktop&&window.totdDesktop.isDesktop)return;if(window.matchMedia("(display-mode: standalone)").matches||window.matchMedia("(display-mode: window-controls-overlay)").matches||window.matchMedia("(display-mode: borderless)").matches)return;if(!window.matchMedia("(min-width: 768px)").matches)return;location.replace("/desktop"+location.search+location.hash);}catch(e){}})();`;

export default function Home() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: DESKTOP_PREVIEW_REDIRECT }} />
      <TotdApp />
    </>
  );
}
