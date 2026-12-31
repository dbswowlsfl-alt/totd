"use client";

import { useState, useSyncExternalStore, type Ref } from "react";
import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { DesktopRequestsPanel } from "@/components/desktop/desktop-requests-panel";
import {
  readDesktopRequestsCollapsed,
  readDesktopRequestsPosition,
  writeDesktopRequestsCollapsed,
  writeDesktopRequestsPosition,
  type DesktopRequestsPosition,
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

/**
 * 오늘 보조 열 (1024px 이상): 타임블록과 요청을 위/아래로 함께 도킹한다.
 * - 타임블록: TodayPanel 의 TodayPlanBlocksPanel 이 이 자리로 포털된다 (⇄ 좌우 스왑·리사이즈 유지)
 * - 요청: 팀·담당자에게 받은/해줘야 할 요청 체크리스트 (localStorage)
 *     · 헤더의 ChevronDown 으로 접기/펼치기 (totd-desktop-requests-collapsed)
 *     · 헤더의 ↑ 위 / ↓ 아래 버튼으로 타임블록 위/아래 이동 (totd-desktop-requests-position, 기본 아래)
 */
export function DesktopAuxPanel({
  width,
  panelRef,
  workHeaderLabel,
  planBlocksReady,
  planBlocksEmptyText,
  onPlanBlocksHostChange,
}: Props) {
  const [requestsCollapsed, setRequestsCollapsed] = useState<boolean>(
    readDesktopRequestsCollapsed,
  );
  const [requestsPosition, setRequestsPosition] = useState<DesktopRequestsPosition>(
    readDesktopRequestsPosition,
  );
  const openRequestCount = useSyncExternalStore(
    subscribeTeamRequests,
    getOpenRequestsCountSnapshot,
    () => 0,
  );

  function toggleRequestsCollapsed() {
    setRequestsCollapsed((prev) => {
      const next = !prev;
      writeDesktopRequestsCollapsed(next);
      return next;
    });
  }

  function toggleRequestsPosition() {
    setRequestsPosition((prev) => {
      const next: DesktopRequestsPosition = prev === "top" ? "bottom" : "top";
      writeDesktopRequestsPosition(next);
      return next;
    });
  }

  const timelineSection = (
    <section
      aria-label="오늘 근무 타임블록"
      className="flex min-h-[260px] min-w-0 flex-1 flex-col"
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
  );

  const requestsSection = (
    <section
      aria-label="요청 체크리스트"
      className="flex min-w-0 shrink-0 flex-col gap-2 pb-2"
    >
      {/* 요청 (N) 헤더 — 접기/펼치기 · 위/아래 위치 전환 */}
      <div className="mx-3 flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={toggleRequestsCollapsed}
          aria-expanded={!requestsCollapsed}
          aria-controls="desktop-requests-body"
          title={requestsCollapsed ? "요청 펼치기" : "요청 접기"}
          className="inline-flex min-h-8 min-w-0 flex-1 items-center gap-1.5 rounded-xl px-1.5 text-left transition-colors hover:bg-[var(--totd-gray-100)]"
        >
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 text-[var(--totd-muted)] transition-transform",
              requestsCollapsed && "-rotate-90",
            )}
          />
          <h2 className="text-[13px] font-semibold break-keep text-[var(--foreground)]">
            요청
          </h2>
          <span className="inline-flex min-w-4 items-center justify-center rounded-md bg-[var(--totd-accent-soft)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--totd-accent-ink)]">
            {openRequestCount}
          </span>
        </button>
        <button
          type="button"
          onClick={toggleRequestsPosition}
          aria-label={
            requestsPosition === "bottom"
              ? "요청 섹션을 타임블록 위로 옮기기"
              : "요청 섹션을 타임블록 아래로 옮기기"
          }
          title={
            requestsPosition === "bottom"
              ? "요청을 타임블록 위로 옮기기"
              : "요청을 타임블록 아래로 옮기기"
          }
          className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--foreground)]"
        >
          {requestsPosition === "bottom" ? (
            <>
              <ArrowUp className="size-3.5" />
              위
            </>
          ) : (
            <>
              <ArrowDown className="size-3.5" />
              아래
            </>
          )}
        </button>
      </div>

      {!requestsCollapsed ? (
        <div id="desktop-requests-body" className="min-w-0">
          <DesktopRequestsPanel />
        </div>
      ) : null}
    </section>
  );

  return (
    <aside
      ref={panelRef}
      aria-label="보조 패널"
      style={{ width }}
      className="relative z-10 flex shrink-0 flex-col gap-2 overflow-y-auto overscroll-contain py-3"
    >
      {requestsPosition === "top" ? (
        <>
          {requestsSection}
          {timelineSection}
        </>
      ) : (
        <>
          {timelineSection}
          {requestsSection}
        </>
      )}
    </aside>
  );
}
