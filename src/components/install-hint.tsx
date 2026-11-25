"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari
    ("standalone" in navigator &&
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

export function InstallHint() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  );
  const [standalone, setStandalone] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setStandalone(isStandaloneDisplay());
    setDismissed(localStorage.getItem("totd-install-dismissed") === "1");
    setReady(true);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Install still works via Chrome "Install app" / Create shortcut.
      });
    }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!ready || standalone || dismissed) return null;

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
          <Download className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[#191F28]">
            크롬 탭 말고 앱 창으로 띄우기
          </p>
          <p className="mt-1 text-[12px] leading-5 text-[#8B95A1]">
            {deferred
              ? "설치하면 주소창 없는 작은 창으로 열려요."
              : "Chrome 주소창 오른쪽 설치 아이콘, 또는 메뉴 → 앱 설치 / 바로가기 만들기 → ‘창으로 열기’를 선택하세요."}
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            {deferred ? (
              <Button
                type="button"
                size="sm"
                className="h-7 rounded-lg bg-[#3182F6] px-3 text-[12px] text-white hover:bg-[#1B64DA]"
                onClick={install}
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
