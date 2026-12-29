"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "totd-ux-survey-draft-v1";

type ScaleKey =
  | "b1"
  | "b2"
  | "b3"
  | "b4"
  | "c1"
  | "c2"
  | "c3"
  | "c4"
  | "c5"
  | "d1"
  | "d2"
  | "d3"
  | "d4"
  | "d5"
  | "e1"
  | "f1"
  | "f2";

type SurveyState = {
  a1: string;
  a2: string;
  a3: string;
  scales: Partial<Record<ScaleKey, number>>;
  b5: string;
  c6: string;
  d6: string;
  e2: string;
  e3: string;
  e4: string;
  f3: string;
  f4: string;
  g1a: string;
  g1b: string;
  g2: string;
  g3: string;
};

const INITIAL: SurveyState = {
  a1: "",
  a2: "",
  a3: "",
  scales: {},
  b5: "",
  c6: "",
  d6: "",
  e2: "",
  e3: "",
  e4: "",
  f3: "",
  f4: "",
  g1a: "",
  g1b: "",
  g2: "",
  g3: "",
};

function buildExport(s: SurveyState): string {
  const scale = (k: ScaleKey) =>
    s.scales[k] != null ? String(s.scales[k]) : "";
  return [
    "=== totd UX 자가 진단 ===",
    `A1: ${s.a1 || "(미입력)"}`,
    `A2: ${s.a2 || "(미입력)"}`,
    `A3: ${s.a3 || "(미입력)"}`,
    `B1–B4: ${scale("b1")} / ${scale("b2")} / ${scale("b3")} / ${scale("b4")}`,
    `B5: ${s.b5 || "(미입력)"}`,
    `C1–C5: ${scale("c1")} / ${scale("c2")} / ${scale("c3")} / ${scale("c4")} / ${scale("c5")}`,
    `C6: ${s.c6 || "(미입력)"}`,
    `D1–D5: ${scale("d1")} / ${scale("d2")} / ${scale("d3")} / ${scale("d4")} / ${scale("d5")}`,
    `D6: ${s.d6 || "(미입력)"}`,
    `E1: ${scale("e1") || "(미입력)"}`,
    `E2: ${s.e2 || "(미입력)"}`,
    `E3: ${s.e3 || "(미입력)"}`,
    `E4: ${s.e4 || "(미입력)"}`,
    `F1–F2: ${scale("f1")} / ${scale("f2")}`,
    `F3: ${s.f3.trim() || "없음"}`,
    `F4: ${s.f4 || "(미입력)"}`,
    `G1: ${s.g1a && s.g1b ? `${s.g1a}, ${s.g1b}` : s.g1a || s.g1b || "(미입력)"}`,
    `G2: ${s.g2.trim() || "(미입력)"}`,
    `G3: ${s.g3.trim() || "(없음)"}`,
  ].join("\n");
}

function ScaleRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value?: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="rounded-xl border border-[#E5E8EB] bg-white px-3 py-2.5">
      <p className="text-[13px] font-medium leading-snug text-[#191F28]">
        {label}
      </p>
      {hint ? (
        <p className="mt-0.5 text-[11px] text-[#8B95A1]">{hint}</p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            className={cn(
              "min-h-[36px] min-w-[36px] rounded-lg text-[13px] font-semibold tabular-nums transition-colors",
              value === n
                ? "bg-[#3182F6] text-white"
                : "bg-[#F2F4F6] text-[#4E5968] hover:bg-[#E8F3FF] hover:text-[#3182F6]",
            )}
            aria-pressed={value === n}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="mt-1 text-[10px] text-[#B0B8C1]">1=전혀 · 5=항상/매우</p>
    </div>
  );
}

function ChipRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <ButtonGroup label={label}>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={cn(
            "rounded-lg px-3 py-2 text-left text-[12px] font-medium transition-colors",
            value === opt.id
              ? "bg-[#3182F6] text-white"
              : "bg-[#F2F4F6] text-[#4E5968] hover:bg-[#E8F3FF]",
          )}
        >
          {opt.label}
        </button>
      ))}
    </ButtonGroup>
  );
}

function ButtonGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[12px] font-semibold text-[#4E5968]">{label}</p>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

export function UxSelfSurvey() {
  const [state, setState] = useState<SurveyState>(INITIAL);
  const [copied, setCopied] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setState({ ...INITIAL, ...JSON.parse(raw) });
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }, [state, hydrated]);

  const exportText = useMemo(() => buildExport(state), [state]);

  const setScale = useCallback((key: ScaleKey, n: number) => {
    setState((prev) => ({
      ...prev,
      scales: { ...prev.scales, [key]: n },
    }));
  }, []);

  const patch = useCallback((partial: Partial<SurveyState>) => {
    setState((prev) => ({ ...prev, ...partial }));
  }, []);

  const copy = useCallback(async () => {
    await navigator.clipboard.writeText(exportText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }, [exportText]);

  const reset = useCallback(() => {
    if (!window.confirm("저장된 답을 모두 지울까요?")) return;
    setState(INITIAL);
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  const g1Options = [
    { id: "1", label: "① 한눈 요약 강화" },
    { id: "2", label: "② 리스트·순서" },
    { id: "3", label: "③ 블록 연동" },
    { id: "4", label: "④ PC 2열" },
    { id: "5", label: "⑤ 상단 카드·배너 축소" },
    { id: "6", label: "⑥ 입력·단축" },
    { id: "7", label: "⑦ 캘린더/시험일" },
    { id: "8", label: "⑧ 잘 모름" },
  ];

  return (
    <div className="mx-auto min-h-dvh max-w-lg bg-[#F7F8FA] px-4 pb-28 pt-4">
      <header className="mb-4">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/"
            className="text-[12px] font-semibold text-[#3182F6]"
          >
            ← totd
          </Link>
          <span className="text-[11px] text-[#8B95A1]">자동 저장됨</span>
        </div>
        <h1 className="mt-2 text-[20px] font-semibold tracking-tight text-[#191F28]">
          UX 자가 진단
        </h1>
        <p className="mt-1 text-[13px] leading-relaxed text-[#6B7684]">
          숫자·칩만 누르면 돼요. 아래 «복사»한 뒤 에이전트 채팅에 붙여넣으면
          개선안을 같이 정리해요.
        </p>
      </header>

      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-3">
          <h2 className="text-[14px] font-bold text-[#191F28]">A. 사용 맥락</h2>
          <ChipRow
            label="A1 주로 쓰는 화면"
            value={state.a1}
            onChange={(a1) => patch({ a1 })}
            options={[
              { id: "mobile", label: "모바일" },
              { id: "desktop", label: "PC (/desktop)" },
              { id: "both", label: "반반" },
            ]}
          />
          <ChipRow
            label="A2 가장 많이 여는 탭"
            value={state.a2}
            onChange={(a2) => patch({ a2 })}
            options={[
              { id: "today", label: "오늘" },
              { id: "calendar", label: "캘린더" },
              { id: "exam", label: "시험일" },
              { id: "settings", label: "설정" },
            ]}
          />
          <ChipRow
            label="A3 «오늘 뭘 하지?»가 가장 급한 때"
            value={state.a3}
            onChange={(a3) => patch({ a3 })}
            options={[
              { id: "before", label: "출근 전" },
              { id: "after_in", label: "출근 직후" },
              { id: "work", label: "근무 중" },
              { id: "before_out", label: "퇴근 전" },
            ]}
          />
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-[14px] font-bold text-[#191F28]">B. 첫 5초</h2>
          <ScaleRow
            label="B1 오늘 탭 연 뒤 5초 안에 할 일이 잡힌다"
            value={state.scales.b1}
            onChange={(n) => setScale("b1", n)}
          />
          <ScaleRow
            label="B2 «지금/다음 할 일»이 바로 보인다"
            value={state.scales.b2}
            onChange={(n) => setScale("b2", n)}
          />
          <ScaleRow
            label="B3 스크롤 전에 필요한 정보 절반이 이미 보인다"
            value={state.scales.b3}
            onChange={(n) => setScale("b3", n)}
          />
          <ScaleRow
            label="B4 «많은데 할 일이 안 보인다»"
            hint="높을수록 자주 그렇다"
            value={state.scales.b4}
            onChange={(n) => setScale("b4", n)}
          />
          <ChipRow
            label="B5 불편에 가까운 쪽"
            value={state.b5}
            onChange={(b5) => patch({ b5 })}
            options={[
              { id: "lack", label: "정보 부족" },
              { id: "scatter", label: "정보 분산" },
              { id: "both", label: "둘 다" },
              { id: "unknown", label: "잘 모름" },
            ]}
          />
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-[14px] font-bold text-[#191F28]">C. 할 일 리스트</h2>
          <ScaleRow
            label="C1 미완료·진행이 한눈에"
            value={state.scales.c1}
            onChange={(n) => setScale("c1", n)}
          />
          <ScaleRow
            label="C2 중요한 줄(마감·고정·순위) 구분"
            value={state.scales.c2}
            onChange={(n) => setScale("c2", n)}
          />
          <ScaleRow
            label="C3 한 줄에 제목·시간·상태 충분"
            value={state.scales.c3}
            onChange={(n) => setScale("c3", n)}
          />
          <ScaleRow
            label="C4 자주 쓰는 동작이 과한 스크롤 없이"
            value={state.scales.c4}
            onChange={(n) => setScale("c4", n)}
          />
          <ScaleRow
            label="C5 위쪽 카드·배너가 시선을 뺏는다"
            hint="높을수록 자주"
            value={state.scales.c5}
            onChange={(n) => setScale("c5", n)}
          />
          <ChipRow
            label="C6 더 원하는 쪽"
            value={state.c6}
            onChange={(c6) => patch({ c6 })}
            options={[
              { id: "short", label: "리스트 더 짧게" },
              { id: "summary", label: "요약 줄 더" },
              { id: "collapse", label: "섹션 접기" },
              { id: "ok", label: "지금 그대로" },
              { id: "unknown", label: "잘 모름" },
            ]}
          />
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-[14px] font-bold text-[#191F28]">D. 타임블록</h2>
          <ScaleRow
            label="D1 리스트와 블록이 같은 하루로 느껴진다"
            value={state.scales.d1}
            onChange={(n) => setScale("d1", n)}
          />
          <ScaleRow
            label="D2 타임라인에서 «지금»이 보인다"
            value={state.scales.d2}
            onChange={(n) => setScale("d2", n)}
          />
          <ScaleRow
            label="D3 미배치 찾기 쉬움"
            value={state.scales.d3}
            onChange={(n) => setScale("d3", n)}
          />
          <ScaleRow
            label="D4 배치·드래그 부담 없음"
            value={state.scales.d4}
            onChange={(n) => setScale("d4", n)}
          />
          <ScaleRow
            label="D5 PC에서 리스트·블록이 떨어져 불편"
            hint="높을수록 불편"
            value={state.scales.d5}
            onChange={(n) => setScale("d5", n)}
          />
          <ChipRow
            label="D6 블록 사용 빈도"
            value={state.d6}
            onChange={(d6) => patch({ d6 })}
            options={[
              { id: "daily", label: "매일 편집" },
              { id: "sometimes", label: "가끔" },
              { id: "rare", label: "거의 안 봄" },
              { id: "auto", label: "자동만 기대" },
            ]}
          />
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-[14px] font-bold text-[#191F28]">E. PC vs 모바일</h2>
          <ScaleRow
            label="E1 모바일만으로 오늘 업무가 충분하다"
            hint="5=모바일만으로 충분"
            value={state.scales.e1}
            onChange={(n) => setScale("e1", n)}
          />
          <ChipRow
            label="E2 PC에서 가장 아쉬운 것"
            value={state.e2}
            onChange={(e2) => patch({ e2 })}
            options={[
              { id: "width", label: "너비 활용" },
              { id: "agenda", label: "목차" },
              { id: "block", label: "블록" },
              { id: "input", label: "입력" },
              { id: "none", label: "없음" },
              { id: "unknown", label: "잘 모름" },
            ]}
          />
          <ChipRow
            label="E3 모바일에서 가장 아쉬운 것"
            value={state.e3}
            onChange={(e3) => patch({ e3 })}
            options={[
              { id: "scroll", label: "스크롤 길이" },
              { id: "toggle", label: "리스트·블록 전환" },
              { id: "input", label: "입력" },
              { id: "banner", label: "배너" },
              { id: "unknown", label: "잘 모름" },
            ]}
          />
          <ChipRow
            label="E4 이상적인 PC"
            value={state.e4}
            onChange={(e4) => patch({ e4 })}
            options={[
              { id: "split", label: "리스트 | 블록 나란히" },
              { id: "three", label: "지금처럼 3열" },
              { id: "zoom", label: "모바일 확대" },
              { id: "unknown", label: "잘 모름" },
            ]}
          />
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-[14px] font-bold text-[#191F28]">F. 흐름</h2>
          <ScaleRow
            label="F1 할 일 추가가 가볍다"
            value={state.scales.f1}
            onChange={(n) => setScale("f1", n)}
          />
          <ScaleRow
            label="F2 출퇴근 UI가 방해를 덜 한다"
            value={state.scales.f2}
            onChange={(n) => setScale("f2", n)}
          />
          <div>
            <p className="mb-1 text-[12px] font-semibold text-[#4E5968]">
              F3 최근 «막힌» 순간 (없으면 비우기)
            </p>
            <Textarea
              value={state.f3}
              onChange={(e) => patch({ f3: e.target.value })}
              placeholder="예: 출근 후 블록 보려고 우측만 스크롤…"
              className="min-h-[72px] text-[13px]"
            />
          </div>
          <ChipRow
            label="F4 그때 탭 (F3 있을 때)"
            value={state.f4}
            onChange={(f4) => patch({ f4 })}
            options={[
              { id: "today", label: "오늘" },
              { id: "block", label: "블록" },
              { id: "calendar", label: "캘린더" },
              { id: "settings", label: "설정" },
              { id: "desktop", label: "PC" },
              { id: "other", label: "기타" },
            ]}
          />
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-[14px] font-bold text-[#191F28]">G. 우선순위</h2>
          <ChipRow
            label="G1 지금 당장 고를 개선 1순위"
            value={state.g1a}
            onChange={(g1a) => patch({ g1a })}
            options={g1Options}
          />
          <ChipRow
            label="G1 두 번째"
            value={state.g1b}
            onChange={(g1b) => patch({ g1b })}
            options={g1Options}
          />
          <div>
            <p className="mb-1 text-[12px] font-semibold text-[#4E5968]">
              G2 한 단계 좋아지려면 (한 문장)
            </p>
            <Textarea
              value={state.g2}
              onChange={(e) => patch({ g2: e.target.value })}
              className="min-h-[56px] text-[13px]"
            />
          </div>
          <div>
            <p className="mb-1 text-[12px] font-semibold text-[#4E5968]">
              G3 절대 없애면 안 되는 것
            </p>
            <Textarea
              value={state.g3}
              onChange={(e) => patch({ g3: e.target.value })}
              placeholder="예: 🍙 😑 응원 카드…"
              className="min-h-[56px] text-[13px]"
            />
          </div>
        </section>

        <section className="rounded-xl border border-[#E5E8EB] bg-white p-3">
          <p className="text-[11px] font-semibold text-[#8B95A1]">미리보기</p>
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-[11px] leading-relaxed text-[#4E5968]">
            {exportText}
          </pre>
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-[#E5E8EB] bg-white/95 px-4 py-3 backdrop-blur-sm">
        <div className="mx-auto flex max-w-lg gap-2">
          <Button
            type="button"
            variant="outline"
            className="shrink-0"
            onClick={reset}
          >
            초기화
          </Button>
          <Button type="button" className="flex-1" onClick={() => void copy()}>
            {copied ? "복사됨" : "답 복사 · 채팅에 붙여넣기"}
          </Button>
        </div>
      </div>
    </div>
  );
}