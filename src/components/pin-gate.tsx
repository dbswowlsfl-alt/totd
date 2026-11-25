"use client";

import { useEffect, useRef, useState } from "react";
import { Delete } from "lucide-react";
import { cn } from "@/lib/utils";

const SESSION_KEY = "totd-pin-unlocked";

type Mode = "loading" | "setup" | "confirm" | "unlock" | "open";

type Props = {
  children: React.ReactNode;
  framed: boolean;
};

export function PinGate({ children, framed }: Props) {
  const [mode, setMode] = useState<Mode>("loading");
  const [digits, setDigits] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const modeRef = useRef(mode);
  const busyRef = useRef(busy);
  const digitsRef = useRef(digits);
  const pendingRef = useRef(pending);

  modeRef.current = mode;
  busyRef.current = busy;
  digitsRef.current = digits;
  pendingRef.current = pending;

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      if (sessionStorage.getItem(SESSION_KEY) === "1") {
        if (!cancelled) setMode("open");
        return;
      }
      try {
        const res = await fetch("/api/pin");
        const data = (await res.json()) as { configured?: boolean };
        if (cancelled) return;
        setMode(data.configured ? "unlock" : "setup");
      } catch {
        if (!cancelled) setMode("setup");
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (mode === "loading" || mode === "open") return;
    inputRef.current?.focus();
  }, [mode]);

  function focusPad() {
    inputRef.current?.focus();
  }

  function press(n: string) {
    if (busyRef.current || digitsRef.current.length >= 4) return;
    if (!/^\d$/.test(n)) return;
    setError(null);
    const next = digitsRef.current + n;
    setDigits(next);
    digitsRef.current = next;
    if (next.length === 4) {
      void submit(next);
    }
  }

  function backspace() {
    if (busyRef.current) return;
    setError(null);
    setDigits((d) => {
      const next = d.slice(0, -1);
      digitsRef.current = next;
      return next;
    });
  }

  async function submit(pin: string) {
    setBusy(true);
    busyRef.current = true;
    setError(null);
    const currentMode = modeRef.current;
    try {
      if (currentMode === "setup") {
        setPending(pin);
        pendingRef.current = pin;
        setDigits("");
        digitsRef.current = "";
        setMode("confirm");
        return;
      }
      if (currentMode === "confirm") {
        if (pin !== pendingRef.current) {
          setError("처음 입력과 달라요. 다시 설정해 주세요.");
          setPending("");
          pendingRef.current = "";
          setDigits("");
          digitsRef.current = "";
          setMode("setup");
          return;
        }
        const res = await fetch("/api/pin", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "setup", pin, confirm: pin }),
        });
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (!res.ok) {
          setError(data?.error || "설정에 실패했어요.");
          setDigits("");
          digitsRef.current = "";
          setPending("");
          pendingRef.current = "";
          setMode("setup");
          return;
        }
        sessionStorage.setItem(SESSION_KEY, "1");
        setMode("open");
        return;
      }
      if (currentMode === "unlock") {
        const res = await fetch("/api/pin", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "verify", pin }),
        });
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (!res.ok) {
          setError(data?.error || "PIN이 틀려요.");
          setDigits("");
          digitsRef.current = "";
          return;
        }
        sessionStorage.setItem(SESSION_KEY, "1");
        setMode("open");
      }
    } finally {
      setBusy(false);
      busyRef.current = false;
      queueMicrotask(() => inputRef.current?.focus());
    }
  }

  useEffect(() => {
    if (mode === "loading" || mode === "open") return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      // Hidden tel input drives digits via onChange — skip duplicate handling.
      if (target === inputRef.current) return;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key >= "0" && event.key <= "9") {
        event.preventDefault();
        press(event.key);
        return;
      }
      if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault();
        backspace();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode]);

  if (mode === "open") return <>{children}</>;

  const title =
    mode === "loading"
      ? "잠깐만요"
      : mode === "setup"
        ? "PIN 만들기"
        : mode === "confirm"
          ? "한 번 더"
          : "PIN 입력";

  const subtitle =
    mode === "setup"
      ? "숫자 4자리 · 키보드로도 입력"
      : mode === "confirm"
        ? "같은 번호를 다시 입력해 주세요"
        : mode === "unlock"
          ? "숫자 키로도 입력할 수 있어요"
          : "";

  return (
    <div
      className={cn(
        "flex min-h-full flex-1 flex-col items-center justify-center px-6",
        framed ? "bg-white" : "bg-[#F2F4F6]",
      )}
      onClick={focusPad}
    >
      <div className="relative w-full max-w-[320px]">
        <p className="text-center text-[22px] font-extrabold tracking-tight text-[#191F28]">
          {title}
        </p>
        {subtitle ? (
          <p className="mt-1.5 text-center text-[13px] text-[#8B95A1]">
            {subtitle}
          </p>
        ) : null}

        <input
          ref={inputRef}
          type="tel"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          autoFocus
          value={digits}
          aria-label="PIN 숫자 입력"
          disabled={busy || mode === "loading"}
          onChange={(event) => {
            const cleaned = event.target.value.replace(/\D/g, "").slice(0, 4);
            setError(null);
            const prev = digitsRef.current;
            setDigits(cleaned);
            digitsRef.current = cleaned;
            if (cleaned.length === 4 && cleaned !== prev) {
              void submit(cleaned);
            }
          }}
          className="pointer-events-none absolute h-px w-px opacity-0"
        />

        <div className="mt-8 flex justify-center gap-3">
          {Array.from({ length: 4 }, (_, i) => (
            <span
              key={i}
              className={cn(
                "size-3.5 rounded-full transition-colors",
                i < digits.length ? "bg-[#3182F6]" : "bg-[#E5E8EB]",
              )}
            />
          ))}
        </div>

        {error ? (
          <p className="mt-4 text-center text-[12px] font-medium text-[#F04452]">
            {error}
          </p>
        ) : (
          <div className="mt-4 h-5" />
        )}

        <div className="mt-6 grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map(
            (key) => {
              if (key === "") return <div key="empty" />;
              if (key === "del") {
                return (
                  <button
                    key="del"
                    type="button"
                    disabled={busy || mode === "loading"}
                    onClick={(e) => {
                      e.stopPropagation();
                      backspace();
                      focusPad();
                    }}
                    className="flex h-14 items-center justify-center rounded-2xl text-[#4E5968] transition-colors hover:bg-[#F2F4F6] active:scale-95 disabled:opacity-40"
                    aria-label="지우기"
                  >
                    <Delete className="size-5" />
                  </button>
                );
              }
              return (
                <button
                  key={key}
                  type="button"
                  disabled={busy || mode === "loading"}
                  onClick={(e) => {
                    e.stopPropagation();
                    press(key);
                    focusPad();
                  }}
                  className="h-14 rounded-2xl text-[22px] font-bold text-[#191F28] transition-colors hover:bg-[#F2F4F6] active:scale-95 disabled:opacity-40"
                >
                  {key}
                </button>
              );
            },
          )}
        </div>
      </div>
    </div>
  );
}
