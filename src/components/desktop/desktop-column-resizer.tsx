"use client";

import { useCallback, useRef, type Ref } from "react";

type Props = {
  onResize: (deltaPx: number) => void;
  onResizeEnd?: () => void;
  /** 좌우 스왑 슬라이드 애니메이션을 위해 셸이 잡는 리사이저 DOM ref */
  resizerRef?: Ref<HTMLDivElement>;
};

/** 할 일 영역과 타임블록 열 사이 드래그 핸들 */
export function DesktopColumnResizer({ onResize, onResizeEnd, resizerRef }: Props) {
  const dragging = useRef(false);
  const lastX = useRef(0);

  const endDrag = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    onResizeEnd?.();
  }, [onResizeEnd]);

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      dragging.current = true;
      lastX.current = event.clientX;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging.current) return;
      const dx = event.clientX - lastX.current;
      lastX.current = event.clientX;
      onResize(dx);
    },
    [onResize],
  );

  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      endDrag();
    },
    [endDrag],
  );

  return (
    <div
      ref={resizerRef}
      role="separator"
      aria-orientation="vertical"
      aria-label="할 일과 타임블록 너비 조절"
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={endDrag}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          onResize(16);
          onResizeEnd?.();
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          onResize(-16);
          onResizeEnd?.();
        }
      }}
      className="group hidden w-2 shrink-0 cursor-col-resize items-center justify-center lg:flex"
    >
      <span className="h-12 w-[3px] rounded-full bg-[var(--totd-border)] transition-colors group-hover:bg-[var(--totd-accent)]/50 group-active:bg-[var(--totd-accent)]" />
    </div>
  );
}