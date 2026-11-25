"use client";

import { useEffect } from "react";
import { applyTheme } from "@/lib/settings";

/** 마운트 시 저장된 테마 적용 (layout 인라인 스크립트와 함께 플래시 완화) */
export function ThemeBoot() {
  useEffect(() => {
    applyTheme();
  }, []);
  return null;
}
