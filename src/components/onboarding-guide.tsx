"use client";

import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  ImagePlus,
  Moon,
  SunMedium,
  Settings,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "totd-onboarding-done";

const PAGES = [
  {
    title: "하단 탭으로 이동해요",
    body: "앱 아래 세 탭으로 하루·일정·설정을 오가요.",
    items: [
      {
        icon: SunMedium,
        label: "오늘",
        desc: "출근·근무형태 선택, 루틴·할 일 체크",
      },
      {
        icon: CalendarDays,
        label: "캘린더",
        desc: "근무·휴무·개인 일정 관리",
      },
      {
        icon: Settings,
        label: "설정",
        desc: "나이트모드·응원 사진·연차 기초값",
      },
    ],
  },
  {
    title: "설정에서 취향을 맞춰요",
    body: "나이트모드와 응원 사진은 설정 탭에서 바꿀 수 있어요.",
    items: [
      {
        icon: Moon,
        label: "나이트모드",
        desc: "설정 → 화면에서 일반 / 나이트 전환",
      },
      {
        icon: ImagePlus,
        label: "응원 사진",
        desc: "오늘 탭에 뜨는 사진을 추가·삭제할 수 있어요",
      },
      {
        icon: Settings,
        label: "그 외",
        desc: "업무 알림 on/off, 계정·로그아웃",
      },
    ],
  },
  {
    title: "",
    body: "",
    items: [],
  },
] as const;

export function hasCompletedOnboarding(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return true;
  }
}

export function markOnboardingDone(): void {
  try {
    localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    /* ignore */
  }
}

type Props = {
  onDone: () => void;
};

export function OnboardingGuide({ onDone }: Props) {
  const [page, setPage] = useState(0);
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const onScroll = () => {
      const w = el.clientWidth || 1;
      const idx = Math.round(el.scrollLeft / w);
      setPage(Math.max(0, Math.min(PAGES.length - 1, idx)));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  function go(index: number) {
    const el = scrollerRef.current;
    if (!el) return;
    const next = Math.max(0, Math.min(PAGES.length - 1, index));
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
    setPage(next);
  }

  function finish() {
    markOnboardingDone();
    onDone();
  }

  const last = page >= PAGES.length - 1;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
      <div className="flex h-[min(640px,90dvh)] w-full max-w-[400px] flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_12px_40px_rgba(25,31,40,0.18)] ring-1 ring-black/[0.06]">
        {!last ? (
          <div className="px-6 pt-7 pb-2">
            <p className="text-[13px] font-bold tracking-wide text-[var(--totd-accent)]">
              Totd 가이드
            </p>
            <p className="mt-1 text-[22px] font-extrabold tracking-tight text-[#191F28]">
              {PAGES[page]?.title}
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#4E5968]">
              {PAGES[page]?.body}
            </p>
          </div>
        ) : (
          <div className="h-3 shrink-0" />
        )}

        <div
          ref={scrollerRef}
          className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {PAGES.map((p, i) => (
            <section
              key={p.title}
              className="flex w-full shrink-0 snap-center flex-col px-6 pt-2 pb-4"
            >
              {p.items.length > 0 ? (
                <ul className="space-y-2.5">
                  {p.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li
                        key={item.label}
                        className="flex gap-3 rounded-2xl bg-[var(--totd-gray-100)] px-3.5 py-3"
                      >
                        <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white text-[var(--totd-accent)] shadow-sm">
                          <Icon className="size-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[14px] font-bold text-[#191F28]">
                            {item.label}
                          </p>
                          <p className="mt-0.5 text-[12px] leading-snug text-[#4E5968]">
                            {item.desc}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                  <div className="relative grid size-[120px] place-items-center">
                    <div
                      className="absolute inset-0 rounded-full bg-[var(--totd-soft)]"
                      aria-hidden
                    />
                    <div
                      className="absolute inset-[10px] rounded-full bg-white"
                      aria-hidden
                    />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/icon-192.png"
                      alt=""
                      width={56}
                      height={56}
                      className="relative size-14 object-contain [image-rendering:pixelated]"
                    />
                  </div>
                  <p className="mt-9 text-[15px] font-bold tracking-tight text-[var(--totd-accent)]">
                    Totd
                  </p>
                  <p className="mt-2 text-[26px] leading-snug font-extrabold tracking-tight text-[#191F28]">
                    시작할까요?
                  </p>
                  <p className="mt-3 text-[14px] leading-relaxed text-[#8B95A1]">
                    오늘 할 일과 근무를
                    <br />
                    가볍게 정리해 보세요
                  </p>
                </div>
              )}
              <span className="sr-only">
                {i + 1} / {PAGES.length}
              </span>
            </section>
          ))}
        </div>

        <div className="border-t border-[var(--totd-border)]/80 px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mb-3 flex items-center justify-center gap-1.5">
            {PAGES.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`${i + 1}페이지`}
                onClick={() => go(i)}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === page ? "w-5 bg-[var(--totd-accent)]" : "w-1.5 bg-[#D1D6DB]",
                )}
              />
            ))}
          </div>
          <div className="flex gap-2">
            {!last ? (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 flex-1 rounded-2xl text-[13px] font-semibold text-[#8B95A1]"
                  onClick={finish}
                >
                  건너뛰기
                </Button>
                <Button
                  type="button"
                  className="h-11 flex-[1.4] rounded-2xl bg-[var(--totd-accent)] text-[14px] font-bold text-white hover:bg-[var(--totd-blue-press)]"
                  onClick={() => go(page + 1)}
                >
                  다음
                </Button>
              </>
            ) : (
              <Button
                type="button"
                className="h-12 w-full rounded-2xl bg-[var(--totd-accent)] text-[15px] font-bold text-white hover:bg-[var(--totd-blue-press)]"
                onClick={finish}
              >
                Totd 시작하기
              </Button>
            )}
          </div>
          {!last ? (
            <p className="mt-2 text-center text-[11px] text-[#B0B8C1]">
              손가락으로 좌우로 넘겨도 돼요
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
