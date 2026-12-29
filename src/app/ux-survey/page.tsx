import type { Metadata } from "next";
import { UxSelfSurvey } from "@/components/ux-self-survey";

export const metadata: Metadata = {
  title: "UX 자가 진단 — totd",
  description: "totd UI/UX 개선점 찾기용 짧은 설문",
};

export default function UxSurveyPage() {
  return <UxSelfSurvey />;
}