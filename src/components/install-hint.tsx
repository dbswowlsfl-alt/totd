"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isTotdDesktop, isTotdPopupMode, openTotdPopup } from "@/lib/popup";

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
  const [appMode, setAppMode] = useState(false);
  const [popupOnly, setPopupOnly] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const standalone = isStandaloneDisplay() || isTotdDesktop();
    const popup = isTotdPopupMode();
    setAppMode(standalone);
    setPopupOnly(popup && !standalone);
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

  // 완전 앱 모드면 안내 불필요
  if (!ready || appMode) return null;

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    setDeferred(null);
    if (choice.outcome === "accepted") {
      setInstalled(true);
      localStorage.removeItem("totd-install-dismissed");
    }
  }

  function dismiss() {
    localStorage.setItem("totd-install-dismissed", "1");
    setDismissed(true);
  }

  // 임시 팝업 창 안: 주소창이 남는 이유 + 설치 유도
  if (popupOnly && !dismissed) {
    return (
      <div className="mx-2 mb-1 rounded-2xl bg-[#FFF8F0] px-3.5 py-3">
        <p className="text-[13px] font-semibold text-[#191F28]">
          아직 주소창이 보이죠?
        </p>
        <p className="mt-1 text-[12px] leading-5 text-[#8B95A1]">
          브라우저 보안 때문에 일반 팝업은 주소창을 못 없애요.{" "}
          <span className="font-semibold text-[#4E5968]">앱으로 설치</span>하면
          Cursor처럼 주소창 없는 완전 분리 창으로 열려요.
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {deferred ? (
            <Button
              type="button"
              size="sm"
              className="h-7 rounded-lg bg-[#3182F6] px-3 text-[12px] text-white hover:bg-[#1B64DA]"
              onClick={() => void install()}
            >
              앱으로 설치 (주소창 없음)
            </Button>
          ) : (
            <p className="text-[11px] leading-4 text-[#8B95A1]">
              Chrome 주소창 오른쪽 <span className="font-semibold">설치</span>{" "}
              아이콘 → 설치 후, 시작 메뉴/독에서 totd를 열어 주세요.
            </p>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 rounded-lg px-2 text-[12px] text-[#8B95A1]"
            onClick={dismiss}
          >
            닫기
          </Button>
        </div>
      </div>
    );
  }

  if (dismissed && !installed) return null;

  if (installed) {
    return (
      <div className="mx-2 mb-1 rounded-2xl bg-[#E8F8F0] px-3.5 py-3">
        <p className="text-[13px] font-semibold text-[#191F28]">설치됐어요</p>
        <p className="mt-1 text-[12px] leading-5 text-[#8B95A1]">
          시작 메뉴·독·작업 표시줄에서 <span className="font-semibold">totd</span>
          를 열면 주소창 없는 창으로 떠요. (이 탭은 닫아도 돼요)
        </p>
      </div>
    );
  }

  return (
    <div className="mx-2 mb-1 rounded-2xl bg-[#F2F8FF] px-3.5 py-3">
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#3182F6] text-white">
          <Download className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[#191F28]">
            주소창 없는 완전 분리 창
          </p>
          <p className="mt-1 text-[12px] leading-5 text-[#8B95A1]">
            Cursor처럼 쓰려면 <span className="font-semibold">앱 설치</span>가
            필요해요. 브라우저 팝업만으로는 주소창을 없앨 수 없어요.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {deferred ? (
              <Button
                type="button"
                size="sm"
                className="h-7 rounded-lg bg-[#3182F6] px-3 text-[12px] text-white hover:bg-[#1B64DA]"
                onClick={() => void install()}
              >
                앱으로 설치
              </Button>
            ) : (
              <p className="w-full text-[11px] leading-4 text-[#8B95A1]">
                Chrome 주소창 오른쪽 <span className="font-semibold">설치 ✥</span>{" "}
                (또는 메뉴 → 앱 설치). 이미 설치돼 있으면 삭제 후 다시 설치해
                주세요.
              </p>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 rounded-lg px-2 text-[12px] text-[#4E5968] hover:bg-white"
              onClick={() => openTotdPopup()}
            >
              <ExternalLink className="mr-1 size-3.5" />
              일단 작은 창으로
            </Button>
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
