"use client";

import { useState, useSyncExternalStore, type Ref } from "react";
import { DesktopRequestsPanel } from "@/components/desktop/desktop-requests-panel";
import {
  readDesktopAuxTab,
  writeDesktopAuxTab,
  type DesktopAuxTab,
} from "@/lib/desktop-layout-prefs";
import {
  getOpenRequestsCountSnapshot,
  subscribeTeamRequests,
} from "@/lib/team-requests";
import { cn } from "@/lib/utils";

/** 오늘 타임블록(TodayPlanBlocksPanel)을 포털로 받는 호스트 DOM 을 셸에 전달 */
type HostRef = (el: HTMLDivElement | null) => void;

type Props = {
  /** 보조 열 너비(px) — 드래그로 조절 */
  width: number;
  /** 좌우 스왑 슬라이드 애니메이션을 위해 셸이 잡는 패널 DOM ref */
  panelRef?: Ref<HTMLElement>;
  /** 오늘의 실제 근무형태 라벨 (예: 일근·출근 · 시험일). 없으면 "오늘 근무" */
  workHeaderLabel?: string;
  /** 지금 화면에 타임블록이 실제로 떠 있는지 (출근 전·휴무에는 안 뜸) */
  planBlocksReady: boolean;
  /** 타임블록을 띄울 수 없을 때 자리에 보여 줄 한 줄 */
  planBlocksEmptyText: string;
  /** 타임블록 호스트 DOM 콜백 — 셸이 TodayPanel 로 넘긴다 */
  onPlanBlocksHostChange: HostRef;
};

const AUX_TABS: { id: DesktopAuxTab; label: string }[] = [
  { id: "blocks", label: "타임블록" },
  { id: "requests", label: "요청" },
];

/**
 * 오늘 보조 열 (1024px 이상): 상단 세그먼트 탭 `타임블록 | 요청`.
 * - 타임블록: TodayPanel 의 TodayPlanBlocksPanel 이 이 자리로 포털된다 (⇄ 좌우 스왑·리사이즈 유지)
 * - 요청: 팀·담당자에게 받은 요청 체크리스트 (localStorage)
 * 선택한 탭은 localStorage(totd-desktop-aux-tab)에 기억한다.
 */
export function DesktopAuxPanel({
  width,
  panelRef,
  workHeaderLabel,
  planBlocksReady,
  planBlocksEmptyText,
  onPlanBlocksHostChange,
}: Props) {
  const [tab, setTab] = useState<DesktopAuxTab>(readDesktopAuxTab);
  const openRequestCount = useSyncExternalStore(
    subscribeTeamRequests,
    getOpenRequestsCountSnapshot,
    () => 0,
  );

  function selectTab(next: DesktopAuxTab) {
    setTab(next);
    writeDesktopAuxTab(next);
  }

  return (
    <aside
      ref={panelRef}
      aria-label="보조 패널"
      style={{ width }}
      className="relative z-10 flex shrink-0 flex-col gap-2 overflow-y-auto overscroll-contain py-3"
    >
      {/* 상단 세그먼트 탭 — 타임블록 | 요청 */}
      <div className="mx-3 shrink-0">
        <div
          role="group"
          aria-label="보조 패널 보기"
          className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--totd-gray-100)] p-1"
        >
          {AUX_TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => selectTab(item.id)}
                className={cn(
                  "inline-flex min-h-8 items-center justify-center gap-1 rounded-xl px-2 text-[12px] font-semibold whitespace-nowrap transition-colors",
                  active
                    ? "bg-[var(--card)] text-[var(--foreground)] ring-1 ring-[var(--totd-border)]"
                    : "text-[var(--totd-muted)] hover:text-[var(--foreground)]",
                )}
              >
                {item.label}
                {item.id === "requests" && openRequestCount > 0 ? (
                  <span className="inline-flex min-w-4 items-center justify-center rounded-md bg-[var(--totd-accent-soft)] px-1 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--totd-accent-ink)]">
                    {openRequestCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* 오늘 타임블록 — TodayPanel 의 TodayPlanBlocksPanel 이 이 자리로 포털된다.
          '요청' 탭에서는 hidden 으로만 숨겨 포털·드래그 상태를 그대로 유지한다. */}
      <section
        aria-label="오늘 근무 타임블록"
        className={cn(
          "min-h-[260px] min-w-0 flex-1 flex-col",
          tab === "blocks" ? "flex" : "hidden",
        )}
      >
        {/* 타임블록이 떠 있을 땐 카드 안의 통합 헤더(실제 근무형태)가 제목을 대신한다 */}
        {!planBlocksReady ? (
          <div className="mx-3 flex shrink-0 items-center justify-between gap-2 pb-2">
            <h2 className="text-[13px] font-semibold break-keep text-[var(--foreground)]">
              {workHeaderLabel ?? "오늘 근무"}
            </h2>
          </div>
        ) : null}
        <div
          ref={onPlanBlocksHostChange}
          className={cn(
            "min-h-0 min-w-0 flex-1 flex-col",
            planBlocksReady ? "flex" : "hidden",
          )}
        />
        {!planBlocksReady ? (
          <div className="mx-3 flex min-h-0 flex-1 items-center justify-center rounded-xl bg-[var(--card)] px-4 py-6 text-center">
            <p className="text-[12px] font-medium break-keep text-[var(--totd-muted)]">
              {planBlocksEmptyText}
            </p>
          </div>
        ) : null}
      </section>

      {/* 요청 체크리스트 — 탭이 활성일 때만 마운트 */}
      {tab === "requests" ? <DesktopRequestsPanel /> : null}
    </aside>
  );
}
