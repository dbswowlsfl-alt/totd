import type { Metadata } from "next";
import { TotdDesignLeadShell } from "@/components/desktop-design-lead/totd-desktop-shell";
import "@/styles/design-lead-scope.css";

export const metadata: Metadata = {
  title: "Totd — 디자인 리드 시안 (PC)",
  description:
    "Production /desktop·모바일과 분리된 디자인 리드 브리프 적용 미리보기",
  robots: { index: false, follow: false },
};

export default function DesktopDesignLeadPage() {
  return <TotdDesignLeadShell />;
}