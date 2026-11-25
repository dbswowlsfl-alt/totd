"use client";

import { useEffect, useMemo, useState } from "react";
import { PiggyBank } from "@/components/piggy-bank";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchSalary, saveSalary } from "@/lib/client-api";
import {
  dailyNetTarget,
  earnedForShift,
  formatKrw,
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
          earnedForShift(
            data.settings,
            day?.clockInAt ?? null,
            day?.clockOutAt ?? null,
            Date.now(),
          ),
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
  }, [setError, day?.clockInAt, day?.clockOutAt]);

  useEffect(() => {
    if (day?.clockOutAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [day?.clockInAt, day?.clockOutAt]);

  const todayEarned = useMemo(
    () =>
      earnedForShift(
        settings,
        day?.clockInAt ?? null,
        day?.clockOutAt ?? null,
        now,
      ),
    [settings, day?.clockInAt, day?.clockOutAt, now],
  );

  const dayTarget = dailyNetTarget(settings);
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
          연봉·근무·세금을 넣으면 오늘/이번 달 실급이 실시간으로 쌓여요
        </p>
      </div>

      <div className="px-5 pb-4">
        <div className="rounded-[24px] bg-[#F2F8FF] px-4 pt-5 pb-4">
          <PiggyBank fill={fill} />
          <p className="mt-1 text-center text-[13px] font-medium text-[#8B95A1]">
            오늘 번 돈
          </p>
          <p className="mt-1 text-center text-[28px] font-extrabold tracking-tight tabular-nums text-[#191F28]">
            {formatKrw(todayEarned)}
          </p>
          <p className="mt-1 text-center text-[12px] text-[#8B95A1]">
            하루 목표 {formatKrw(dayTarget)}
            {!day?.clockInAt ? " · 출근하면 실시간 적립" : null}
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
            {formatKrw(
              dayTarget > 0 ? dayTarget / Math.max(settings.workHoursPerDay, 1) : 0,
            )}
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
        <Field
          label="연봉 (세전, 원)"
          value={draft.annualSalary}
          onChange={(v) => setDraft((s) => ({ ...s, annualSalary: v }))}
        />
        <div className="grid grid-cols-2 gap-2">
          <Field
            label="하루 근무(시간)"
            value={draft.workHoursPerDay}
            onChange={(v) => setDraft((s) => ({ ...s, workHoursPerDay: v }))}
          />
          <Field
            label="월 근무일수"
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
