"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Download, Loader2, Shield, Trash2, Unlock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type AccountRow = {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  approved: boolean;
  failedAttempts: number;
  locked: boolean;
  createdAt: string;
};

type AlertRow = {
  id: string;
  kind: string;
  message: string;
  createdAt: string;
  readAt: string | null;
};

type Overview = {
  accounts: AccountRow[];
  alerts: AlertRow[];
  unreadAlerts: number;
  registrationOpen: boolean;
  tip: string;
};

type Props = {
  setError: (message: string | null) => void;
};

export function AdminPanel({ setError }: Props) {
  const [data, setData] = useState<Overview | null>(null);
  const [busy, setBusy] = useState(false);
  const [pwd, setPwd] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    const res = await fetch("/api/admin/overview");
    const json = (await res.json()) as Overview & { error?: string };
    if (!res.ok) throw new Error(json.error || "관리자 정보를 못 불러왔어요.");
    setData(json);
  }, []);

  useEffect(() => {
    void reload().catch((err) =>
      setError(err instanceof Error ? err.message : "관리자 로드 실패"),
    );
  }, [reload, setError]);

  async function unlock(accountId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/unlock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "잠금 해제 실패");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "잠금 해제 실패");
    } finally {
      setBusy(false);
    }
  }

  async function decide(accountId: string, action: "approve" | "reject") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId, action }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "처리 실패");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "처리 실패");
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(accountId: string) {
    const password = pwd[accountId]?.trim() ?? "";
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId, password }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "비밀번호 변경 실패");
      setPwd((prev) => ({ ...prev, [accountId]: "" }));
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "비밀번호 변경 실패");
    } finally {
      setBusy(false);
    }
  }

  async function markRead() {
    setBusy(true);
    try {
      await fetch("/api/admin/alerts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "알림 처리 실패");
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="size-5 animate-spin text-[var(--totd-accent)]" />
      </div>
    );
  }

  const pending = data.accounts.filter((a) => !a.approved);
  const approved = data.accounts.filter((a) => a.approved);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-[var(--totd-gray-100)] px-3.5 py-3 text-[12px] leading-relaxed text-[#4E5968]">
        <p className="flex items-center gap-1.5 font-semibold text-[#191F28]">
          <Shield className="size-3.5 text-[var(--totd-accent)]" />
          계정 · 배포
        </p>
        <p className="mt-1.5">{data.tip}</p>
        <a
          href="/downloads/totd-desktop-shell.zip"
          className="mt-2 inline-flex items-center gap-1.5 font-semibold text-[var(--totd-accent)]"
        >
          <Download className="size-3.5" />
          Totd 데스크톱 키트 받기
        </a>
      </div>

      {pending.length > 0 ? (
        <section>
          <h3 className="mb-2 text-[13px] font-bold text-[#F04452]">
            승인 대기 {pending.length}
          </h3>
          <ul className="space-y-2">
            {pending.map((a) => (
              <li
                key={a.id}
                className="rounded-2xl border border-[#FFD4D8] bg-[#FFF1F1] px-3.5 py-3"
              >
                <p className="text-[14px] font-semibold text-[#191F28]">
                  {a.username}
                  <span className="ml-1.5 text-[11px] font-medium text-[#8B95A1]">
                    {a.displayName}
                  </span>
                </p>
                <div className="mt-2 flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void decide(a.id, "approve")}
                  >
                    <Check className="size-3.5" />
                    승인
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void decide(a.id, "reject")}
                  >
                    <Trash2 className="size-3.5" />
                    거절
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h3 className="mb-2 text-[13px] font-bold text-[#191F28]">계정</h3>
        <ul className="space-y-3">
          {approved.map((a) => (
            <li
              key={a.id}
              className="rounded-2xl border border-[var(--totd-border)] px-3.5 py-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[14px] font-semibold text-[#191F28]">
                    {a.username}
                    {a.isAdmin ? (
                      <span className="ml-1.5 text-[11px] font-medium text-[var(--totd-accent)]">
                        관리자
                      </span>
                    ) : null}
                  </p>
                  <p className="text-[12px] text-[#8B95A1]">
                    {a.displayName}
                    {a.locked
                      ? " · 잠김"
                      : a.failedAttempts > 0
                        ? ` · 실패 ${a.failedAttempts}회`
                        : ""}
                  </p>
                </div>
                {a.locked ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void unlock(a.id)}
                  >
                    <Unlock className="size-3.5" />
                    잠금 해제
                  </Button>
                ) : null}
              </div>
              <div className="mt-2.5 flex gap-2">
                <Input
                  type="password"
                  placeholder="새 비밀번호 (8자+)"
                  value={pwd[a.id] ?? ""}
                  onChange={(e) =>
                    setPwd((prev) => ({ ...prev, [a.id]: e.target.value }))
                  }
                  className="h-9 text-[13px]"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !(pwd[a.id]?.length)}
                  onClick={() => void changePassword(a.id)}
                >
                  변경
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-bold text-[#191F28]">
            관리자 알림
            {data.unreadAlerts > 0 ? (
              <span className="ml-1.5 text-[#F04452]">
                · 안 읽음 {data.unreadAlerts}
              </span>
            ) : null}
          </h3>
          {data.unreadAlerts > 0 ? (
            <button
              type="button"
              className="text-[12px] font-semibold text-[var(--totd-accent)]"
              disabled={busy}
              onClick={() => void markRead()}
            >
              모두 읽음
            </button>
          ) : null}
        </div>
        {data.alerts.length === 0 ? (
          <p className="text-[12px] text-[#8B95A1]">알림이 없어요.</p>
        ) : (
          <ul className="space-y-2">
            {data.alerts.map((al) => (
              <li
                key={al.id}
                className={cn(
                  "rounded-xl px-3 py-2 text-[12px] leading-snug",
                  al.readAt
                    ? "bg-[var(--totd-gray-50)] text-[#8B95A1]"
                    : "bg-[#FFF1F1] text-[#F04452]",
                )}
              >
                <p>{al.message}</p>
                <p className="mt-0.5 text-[10px] opacity-70">
                  {new Date(al.createdAt).toLocaleString("ko-KR", {
                    timeZone: "Asia/Seoul",
                  })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
