"use client";

import { BellRing, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatIncompleteRoutineMessage,
  type DailyRoutine,
  type RoutinePhase,
} from "@/lib/routines";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  phase: RoutinePhase;
  items: DailyRoutine[];
  checks: Record<string, boolean>;
  busy: boolean;
  onToggleItem: (id: string, nextChecked: boolean) => void;
  onCompleteAll: (ids: string[]) => void;
  onProceedWithoutCompleting?: () => void;
  onClose: () => void;
};

export function RoutineReminderDialog({
  open,
  phase,
  items,
  checks,
  busy,
  onToggleItem,
  onCompleteAll,
  onProceedWithoutCompleting,
  onClose,
}: Props) {
  if (!open) return null;

  const remaining = items.filter((item) => !checks[item.id]);
  const headline =
    remaining.length > 0
      ? formatIncompleteRoutineMessage(remaining.map((item) => item.label))
      : phase === "clock_out"
        ? "퇴근 루틴을 모두 완료했어요!"
        : "출근 루틴을 모두 완료했어요!";

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#191F28]/35 p-4">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="닫기"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={phase === "clock_in" ? "출근 루틴 알림" : "퇴근 루틴 확인"}
        className="relative z-[1] w-full max-w-[380px] overflow-hidden rounded-[24px] bg-white px-5 py-4 shadow-[0_16px_48px_rgba(25,31,40,0.22)] ring-1 ring-black/[0.06] dark:bg-[#1E232B] dark:ring-white/10"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <span
              className={cn(
                "mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl",
                phase === "clock_in"
                  ? "bg-[#EBF4FF] text-[#3182F6]"
                  : "bg-[#F3EEFF] text-[#6E44FF]",
              )}
            >
              <BellRing className="size-4" />
            </span>
            <div>
              <p className="text-[15px] leading-snug font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
                {headline}
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-[#8B95A1]">
                {remaining.length > 0
                  ? phase === "clock_in"
                    ? "출근 후 5분이 지났어요. 이미 하셨는데 체크만 안 하셨다면 아래에서 바로 완료 처리할 수 있어요."
                    : "실제로 완료했는데 체크만 안 하셨다면 아래에서 바로 완료 처리하고 퇴근할 수 있어요."
                  : "모두 체크됐어요. 이어서 진행해 주세요."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="grid size-7 shrink-0 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F2F4F6] hover:text-[#191F28]"
          >
            <X className="size-4" />
          </button>
        </div>

        <ul className="mt-3.5 space-y-1.5">
          {items.map((item) => {
            const done = Boolean(checks[item.id]);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onToggleItem(item.id, !done)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors disabled:opacity-50",
                    done
                      ? "bg-[#E8F6F0] text-[#1D8560] dark:bg-[#193329] dark:text-[#7CE0B5]"
                      : "bg-[#F7F8FA] text-[#191F28] hover:bg-[#EEF2F7] dark:bg-[#262C36] dark:text-[#F2F4F6]",
                  )}
                >
                  <span
                    className={cn(
                      "text-[13px] font-semibold",
                      done && "line-through opacity-80",
                    )}
                  >
                    {item.label}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold",
                      done
                        ? "bg-white/80 text-[#1D8560] dark:bg-black/25 dark:text-[#7CE0B5]"
                        : "bg-white text-[#3182F6] shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:bg-[#1E232B] dark:text-[#86B6FF]",
                    )}
                  >
                    {done ? (
                      <>
                        <Check className="size-3" />
                        완료됨
                      </>
                    ) : (
                      "완료 처리"
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-4 flex flex-col gap-1.5">
          {phase === "clock_out" ? (
            <>
              <Button
                type="button"
                disabled={busy}
                className="h-10 w-full rounded-xl bg-[#3182F6] text-[13px] font-bold text-white hover:bg-[#1B64DA]"
                onClick={() =>
                  onCompleteAll(remaining.map((item) => item.id))
                }
              >
                {remaining.length > 0
                  ? "모두 완료 처리하고 퇴근"
                  : "퇴근 계속하기"}
              </Button>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  className="h-9 flex-1 rounded-xl bg-[#F2F4F6] text-[12px] font-semibold text-[#4E5968] hover:bg-[#E5E8EB]"
                  onClick={onClose}
                >
                  돌아가서 하기
                </Button>
                {remaining.length > 0 && onProceedWithoutCompleting ? (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    className="h-9 flex-1 rounded-xl text-[12px] font-semibold text-[#8B95A1] hover:bg-[#F2F4F6] hover:text-[#4E5968]"
                    onClick={onProceedWithoutCompleting}
                  >
                    체크 없이 퇴근
                  </Button>
                ) : null}
              </div>
            </>
          ) : (
            <>
              {remaining.length > 0 ? (
                <Button
                  type="button"
                  disabled={busy}
                  className="h-10 w-full rounded-xl bg-[#3182F6] text-[13px] font-bold text-white hover:bg-[#1B64DA]"
                  onClick={() =>
                    onCompleteAll(remaining.map((item) => item.id))
                  }
                >
                  모두 완료 처리
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                className="h-9 w-full rounded-xl bg-[#F2F4F6] text-[12px] font-semibold text-[#4E5968] hover:bg-[#E5E8EB]"
                onClick={onClose}
              >
                {remaining.length > 0 ? "나중에 할게요" : "닫기"}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
