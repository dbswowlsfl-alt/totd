"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Me = {
  authenticated: boolean;
  name?: string;
  provider?: "account" | "cursor";
  registrationOpen?: boolean;
};

type Mode = "login" | "register";

type Props = {
  children: React.ReactNode;
  framed: boolean;
};

export function AuthGate({ children, framed }: Props) {
  const [me, setMe] = useState<Me | null>(null);
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function loadMe() {
    const res = await fetch("/api/auth/me");
    const data = (await res.json()) as Me;
    setMe(data);
  }

  useEffect(() => {
    let cancelled = false;
    void loadMe().catch(() => {
      if (!cancelled) setMe({ authenticated: false, registrationOpen: true });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(
        mode === "login" ? "/api/auth/login" : "/api/auth/register",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            username,
            password,
            displayName: displayName || undefined,
          }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        pending?: boolean;
        message?: string;
      };
      if (!res.ok) {
        setError(
          data.error ??
            (res.status >= 500
              ? "서버 오류가 발생했어요. 잠시 뒤에 다시 해 주세요."
              : "실패했어요."),
        );
        return;
      }
      if (mode === "register" && data.pending) {
        setInfo(
          data.message ??
            "가입 신청이 접수됐어요. 관리자 승인 후 로그인하세요.",
        );
        setMode("login");
        setPassword("");
        return;
      }
      await loadMe();
    } catch {
      setError("네트워크 오류예요.");
    } finally {
      setBusy(false);
    }
  }

  if (!me) {
    return (
      <div
        className={cn(
          "flex min-h-full flex-1 items-center justify-center",
          framed ? "bg-white" : "bg-[#F4F5F7]",
        )}
      >
        <Loader2 className="size-6 animate-spin text-[#3182F6]" />
      </div>
    );
  }

  if (me.authenticated) {
    return <>{children}</>;
  }

  const canRegister = me.registrationOpen !== false;

  return (
    <div
      className={cn(
        "flex min-h-full flex-1 items-center justify-center",
        framed ? "bg-white p-6" : "bg-[#F4F5F7] px-4 py-8",
      )}
    >
      <div className="w-full max-w-[360px] rounded-[28px] bg-white px-6 py-8 shadow-[0_8px_28px_rgba(25,31,40,0.08)] ring-1 ring-black/[0.03]">
        <p className="text-[26px] font-extrabold tracking-tight text-[#191F28]">
          Totd
        </p>
        <p className="mt-2 text-[14px] leading-relaxed text-[#4E5968]">
          {mode === "register"
            ? "가입 후 관리자 승인이 끝나면 로그인할 수 있어요."
            : "아이디로 로그인하면 PC·exe·웹에서 같은 데이터가 이어져요."}
        </p>

        {canRegister ? (
          <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
                setInfo(null);
              }}
              className={cn(
                "rounded-xl py-2 text-[13px] font-semibold",
                mode === "login"
                  ? "bg-white text-[#191F28] shadow-sm"
                  : "text-[#8B95A1]",
              )}
            >
              로그인
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
                setInfo(null);
              }}
              className={cn(
                "rounded-xl py-2 text-[13px] font-semibold",
                mode === "register"
                  ? "bg-white text-[#191F28] shadow-sm"
                  : "text-[#8B95A1]",
              )}
            >
              가입
            </button>
          </div>
        ) : null}

        <form className="mt-4 space-y-2.5" onSubmit={(e) => void submit(e)}>
          {mode === "register" ? (
            <Input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="이름 (선택)"
              className="h-11 rounded-xl border-0 bg-[#F2F4F6] text-[14px] shadow-none"
              autoComplete="nickname"
            />
          ) : null}
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="아이디"
            className="h-11 rounded-xl border-0 bg-[#F2F4F6] text-[14px] shadow-none"
            autoComplete="username"
            required
          />
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              mode === "register" ? "비밀번호 (8자 이상)" : "비밀번호"
            }
            className="h-11 rounded-xl border-0 bg-[#F2F4F6] text-[14px] shadow-none"
            autoComplete={
              mode === "register" ? "new-password" : "current-password"
            }
            required
          />
          {error ? (
            <p className="text-[12px] text-[#F04452]">{error}</p>
          ) : null}
          {info ? (
            <p className="text-[12px] text-[#3182F6]">{info}</p>
          ) : null}
          <Button
            type="submit"
            disabled={busy}
            className="h-12 w-full rounded-2xl bg-[#3182F6] text-[15px] font-bold text-white hover:bg-[#1B64DA]"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : mode === "login" ? (
              "로그인"
            ) : (
              "가입 신청"
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
