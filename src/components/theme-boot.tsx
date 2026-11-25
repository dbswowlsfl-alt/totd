"use client";

import { useEffect } from "react";
import { isTotdDesktop } from "@/lib/popup";
import { applyTheme } from "@/lib/settings";

/** 마운트 시 저장된 테마 적용 (layout 인라인 스크립트와 함께 플래시 완화) */
export function ThemeBoot() {
  useEffect(() => {
    applyTheme();
    if (isTotdDesktop()) {
      document.documentElement.classList.add("totd-desktop");
    }
  }, []);
  return null;
}
