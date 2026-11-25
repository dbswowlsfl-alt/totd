"use client";

import { useEffect, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isTotdPopupMode, openTotdPopup } from "@/lib/popup";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: borderless)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    ("standalone" in navigator &&
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

export function InstallHint() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  );
  const [framed, setFramed] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const appLike = isStandaloneDisplay() || isTotdPopupMode();
    setFramed(appLike);
    setDismissed(localStorage.getItem("totd-install-dismissed") === "1");
    setReady(true);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!ready || framed || dismissed) return null;

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
  }

  function dismiss() {
    localStorage.setItem("totd-install-dismissed", "1");
    setDismissed(true);
  }

  return (
    <div className="mx-2 mb-1 rounded-2xl bg-[#F2F8FF] px-3.5 py-3">
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#3182F6] text-white">
          <ExternalLink className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[#191F28]">
            크롬 탭 말고 팝업으로
          </p>
          <p className="mt-1 text-[12px] leading-5 text-[#8B95A1]">
            Cursor처럼 따로 떠 있는 작은 창으로 열어요. 주소창·탭 없이 바로
            떠요.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="h-7 rounded-lg bg-[#3182F6] px-3 text-[12px] text-white hover:bg-[#1B64DA]"
              onClick={() => {
                openTotdPopup();
              }}
            >
              팝업으로 열기
            </Button>
            {deferred ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 rounded-lg px-2 text-[12px] text-[#4E5968] hover:bg-white"
                onClick={() => void install()}
              >
                앱으로 설치
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 rounded-lg px-2 text-[12px] text-[#8B95A1] hover:bg-white hover:text-[#191F28]"
              onClick={dismiss}
            >
              나중에
            </Button>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-[#B0B8C1] hover:bg-transparent hover:text-[#191F28]"
          onClick={dismiss}
          aria-label="안내 닫기"
        >
          <X />
        </Button>
      </div>
    </div>
  );
}
