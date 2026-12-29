import type { Metadata } from "next";
import { TotdDesktopShell } from "@/components/desktop/totd-desktop-shell";

export const metadata: Metadata = {
  title: "Totd — PC 와이드",
  description: "totd PC 와이드 보기",
};

export default function DesktopPage() {
  return <TotdDesktopShell />;
}
