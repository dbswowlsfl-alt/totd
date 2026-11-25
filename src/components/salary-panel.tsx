"use client";

import { useEffect, useMemo, useState } from "react";
import { PiggyBank } from "@/components/piggy-bank";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchSalary, saveSalary } from "@/lib/client-api";
import {
  dailyNet,
  dailyNetTarget,
  earnedForDay,
  formatKrw,
  hourlyNet,
  monthlyNet,
  nextPaydayLabel,
} from "@/lib/salary";
import type { DayLog, SalarySettings } from "@/lib/types";

type Props = {
  day: DayLog | null;
  setError: (message: string | null) => void;
};

const EMPTY: SalarySettings = {
  annualSalary: 0,
  workHoursPerDay: 8,
  workDaysPerMonth: 20,
  taxRate: 10,
  payday: 25,
};

export function SalaryPanel({ day, setError }: Props) {
  const [settings, setSettings] = useState<SalarySettings>(EMPTY);
  const [draft, setDraft] = useState<SalarySettings>(EMPTY);
  const [monthEarnedBase, setMonthEarnedBase] = useState(0);
  const [todayAtFetch, setTodayAtFetch] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    fetchSalary()
      .then((data) => {
        if (cancelled) return;
        setSettings(data.settings);
        setDraft(data.settings);
        setMonthEarnedBase(data.monthEarned);
        setTodayAtFetch(
          day
            ? earnedForDay(data.settings, day, Date.now())
            : 0,
        );
        setLoaded(true);
      })
      .catch((error) => {
        if (!cancelled) {
          setError(
            error instanceof Error ? error.message : "급여 정보를 못 불러왔어요.",
          );
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [setError, day]);

  useEffect(() => {
    if (day?.clockOutAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [day?.clockInAt, day?.clockOutAt]);

  const todayEarned = useMemo(() => {
    if (!day) return 0;
    return earnedForDay(settings, day, now);
  }, [settings, day, now]);

  const dayTarget = dailyNetTarget(settings, day?.workForm ?? "day_office");
  const fill = dayTarget > 0 ? todayEarned / dayTarget : 0;
  const monthLive = Math.max(0, monthEarnedBase - todayAtFetch + todayEarned);
  const payday = nextPaydayLabel(settings.payday);
  const netMonth = monthlyNet(settings.annualSalary, settings.taxRate);

  async function onSave() {
    setSaving(true);
    setError(null);
    try {
      const next = await saveSalary(draft);
      setSettings(next);
      const refreshed = await fetchSalary();
      setMonthEarnedBase(refreshed.monthEarned);
    } catch (error) {
      setError(error instanceof Error ? error.message : "저장에 실패했어요.");
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) {
    return (
      <div className="flex flex-1 items-center justify-center text-[13px] text-[#8B95A1]">
        불러올게요…
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="px-5 pt-5 pb-3">
        <p className="text-[18px] font-extrabold tracking-tight text-[#191F28]">
          #그의지는이미잃었고
        </p>
        <p className="mt-1 text-[12px] leading-5 text-[#8B95A1]">
          세후 월급 ÷ 월 근무일수 ÷ 하루 시간으로 대충 쌓아요. 동기부여용이에요.
        </p>
      </div>

      <div className="px-5 pb-4">
        <div className="rounded-[24px] bg-[#F2F8FF] px-4 pt-5 pb-4">
          <PiggyBank fill={fill} />
          <p className="mt-1 text-center text-[13px] font-medium text-[#8B95A1]">
            오늘 번 돈 (대충)
          </p>
          <p className="mt-1 text-center text-[28px] font-extrabold tracking-tight tabular-nums text-[#191F28]">
            {formatKrw(todayEarned)}
          </p>
          <p className="mt-1 text-center text-[12px] text-[#8B95A1]">
            하루치 {formatKrw(dailyNet(settings))} · 시급{" "}
            {formatKrw(hourlyNet(settings))}
            {!day?.clockInAt ? " · 출근하면 실시간" : null}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 px-5 pb-4">
        <div className="rounded-2xl bg-[#F9FAFB] px-3.5 py-3">
          <p className="text-[11px] font-semibold text-[#8B95A1]">이번 달</p>
          <p className="mt-1 text-[16px] font-bold tabular-nums text-[#191F28]">
            {formatKrw(monthLive)}
          </p>
        </div>
        <div className="rounded-2xl bg-[#F9FAFB] px-3.5 py-3">
          <p className="text-[11px] font-semibold text-[#8B95A1]">시급(세후)</p>
          <p className="mt-1 text-[16px] font-bold tabular-nums text-[#191F28]">
            {formatKrw(hourlyNet(settings))}
          </p>
        </div>
      </div>

      <div className="mx-5 mb-4 rounded-2xl border border-[#E8F3FF] bg-white px-4 py-3">
        <p className="text-[13px] leading-5 font-semibold text-[#191F28]">
          이번 월급날엔{" "}
          <span className="text-[#3182F6]">{formatKrw(netMonth)}</span>{" "}
          이만큼 받아요
        </p>
        <p className="mt-1 text-[12px] text-[#8B95A1]">
          월급날 {payday.label} · 세금 {settings.taxRate}% 반영
        </p>
      </div>

      <div className="space-y-2.5 border-t border-[#F2F4F6] px-5 py-4">
        <p className="text-[13px] font-bold text-[#191F28]">급여 설정</p>
        <label className="block">
          <span className="mb-1.5 block text-[12px] font-medium text-[#8B95A1]">
            연봉 (세전, 만원)
          </span>
          <div className="flex items-center gap-2">
            <Input
              type="number"
              inputMode="numeric"
              value={Math.round((draft.annualSalary || 0) / 10000)}
              onChange={(event) =>
                setDraft((s) => ({
                  ...s,
                  annualSalary: Math.max(0, Number(event.target.value) || 0) * 10000,
                }))
              }
              className="h-11 flex-1 rounded-xl border-0 bg-[#F2F4F6] text-[15px] tabular-nums text-[#191F28] shadow-none focus-visible:ring-[#3182F6]/30"
            />
            <span className="shrink-0 text-[13px] font-semibold text-[#8B95A1]">
              만원
            </span>
          </div>
          <p className="mt-1.5 text-[12px] text-[#8B95A1]">
            = {formatKrw(draft.annualSalary)} · 예: 3600 → 3,600만원
          </p>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <Field
            label="하루 근무(시간) · 기본 8"
            value={draft.workHoursPerDay}
            onChange={(v) => setDraft((s) => ({ ...s, workHoursPerDay: v }))}
          />
          <Field
            label="월 근무일수 · 주5≈20"
            value={draft.workDaysPerMonth}
            onChange={(v) => setDraft((s) => ({ ...s, workDaysPerMonth: v }))}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field
            label="세금 (%)"
            value={draft.taxRate}
            onChange={(v) => setDraft((s) => ({ ...s, taxRate: v }))}
          />
          <Field
            label="월급날 (1–28일)"
            value={draft.payday}
            onChange={(v) => setDraft((s) => ({ ...s, payday: v }))}
          />
        </div>
        <Button
          type="button"
          disabled={saving}
          className="mt-1 h-11 w-full rounded-xl bg-[#3182F6] text-[15px] font-semibold text-white hover:bg-[#1B64DA]"
          onClick={() => void onSave()}
        >
          {saving ? "저장 중…" : "설정 저장"}
        </Button>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] font-medium text-[#8B95A1]">
        {label}
      </span>
      <Input
        type="number"
        inputMode="decimal"
        value={Number.isFinite(value) ? value : 0}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-11 rounded-xl border-0 bg-[#F2F4F6] text-[15px] tabular-nums text-[#191F28] shadow-none focus-visible:ring-[#3182F6]/30"
      />
    </label>
  );
}
