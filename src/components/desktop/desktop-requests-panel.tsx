"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Plus,
  X,
} from "lucide-react";
import { todayKeyKst } from "@/lib/time";
import {
  addTeamRequest,
  buildReminderMessage,
  getRequestDueInfo,
  loadTeamRequests,
  removeTeamRequest,
  setTeamRequestDone,
  sortDoneRequests,
  sortOpenRequests,
  subscribeTeamRequests,
  TEAM_REQUEST_TEAM_MAX,
  TEAM_REQUEST_TITLE_MAX,
  type RequestDueTone,
  type TeamRequest,
} from "@/lib/team-requests";
import { cn } from "@/lib/utils";

const DUE_BADGE_CLASS: Record<RequestDueTone, string> = {
  overdue:
    "bg-[var(--totd-danger-soft)] text-[var(--totd-danger-ink)] ring-1 ring-[var(--totd-danger-border)]",
  today:
    "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)] ring-1 ring-[var(--totd-accent-border)]",
  soon: "bg-[var(--totd-accent-wash-2)] text-[var(--totd-accent-ink)] ring-1 ring-[var(--totd-accent-border)]",
  later: "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
};

/** 진행 중 항목 카드 톤 — 지남/오늘만 부드럽게 강조 */
const ROW_TONE_CLASS: Record<RequestDueTone | "plain", string> = {
  overdue:
    "bg-[var(--totd-danger-soft)] ring-1 ring-[var(--totd-danger-border)]",
  today:
    "bg-[var(--totd-accent-wash-2)] ring-1 ring-[var(--totd-accent-border)]",
  soon: "bg-[var(--card)] ring-1 ring-[var(--totd-border)]",
  later: "bg-[var(--card)] ring-1 ring-[var(--totd-border)]",
  plain: "bg-[var(--card)] ring-1 ring-[var(--totd-border)]",
};

function legacyCopy(text: string): boolean {
  if (typeof document === "undefined") return false;
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

type RowProps = {
  request: TeamRequest;
  today: string;
  copied: boolean;
  onToggle: (req: TeamRequest) => void;
  onCopy: (req: TeamRequest) => void;
  onRemove: (id: string) => void;
};

function RequestItemRow({
  request,
  today,
  copied,
  onToggle,
  onCopy,
  onRemove,
}: RowProps) {
  const due = getRequestDueInfo(request.dueDate, today);
  const done = request.done;
  const tone: RequestDueTone | "plain" =
    !done && due && (due.tone === "overdue" || due.tone === "today")
      ? due.tone
      : "plain";

  return (
    <li
      className={cn(
        "flex min-w-0 items-start gap-1.5 rounded-xl px-2 py-2 transition-colors",
        done
          ? "bg-[var(--totd-gray-50)] ring-1 ring-[var(--totd-border)] opacity-70"
          : ROW_TONE_CLASS[tone],
      )}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`${request.title} ${done ? "완료 해제" : "완료로 표시"}`}
        onClick={() => onToggle(request)}
        className="grid min-h-8 min-w-8 shrink-0 place-items-center rounded-lg transition-colors hover:bg-[var(--totd-gray-100)]"
      >
        <span
          className={cn(
            "grid size-[18px] place-items-center rounded-md border transition-colors",
            done
              ? "border-transparent bg-[var(--totd-accent)] text-[var(--totd-on-accent)]"
              : "border border-[var(--totd-border)] bg-[var(--card)] text-transparent",
          )}
        >
          <Check className="size-3" strokeWidth={3} />
        </span>
      </button>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {request.team ? (
            <span className="inline-flex max-w-full items-center truncate rounded-md bg-[var(--totd-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--totd-accent-ink)]">
              {request.team}
            </span>
          ) : null}
          <span
            className={cn(
              "min-w-0 text-[13px] leading-[1.4] font-medium break-words",
              done
                ? "text-[var(--totd-muted)] line-through"
                : "text-[var(--foreground)]",
            )}
          >
            {request.title}
          </span>
        </div>

        <div className="flex min-w-0 items-center gap-1">
          {due ? (
            <span
              title={request.dueDate ?? undefined}
              className={cn(
                "inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap tabular-nums",
                done ? "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]" : DUE_BADGE_CLASS[due.tone],
              )}
            >
              {due.label}
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => onCopy(request)}
            aria-label={`${request.title} 리마인드 문구 복사`}
            className={cn(
              "ml-auto inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap transition-colors",
              copied
                ? "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)]"
                : "text-[var(--totd-accent-ink)] hover:bg-[var(--totd-soft)]",
            )}
          >
            {copied ? (
              <Check className="size-3" strokeWidth={3} />
            ) : (
              <Copy className="size-3" />
            )}
            {copied ? "복사됨!" : "리마인드 복사"}
          </button>

          <button
            type="button"
            onClick={() => onRemove(request.id)}
            aria-label={`${request.title} 삭제`}
            title="삭제"
            className="grid min-h-8 min-w-8 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-danger-ink)]"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>
    </li>
  );
}

/**
 * 오늘 오른쪽 보조 패널의 '요청' 탭 —
 * 팀·담당자에게 받은 일을 빠르게 적어 두고, 체크·리마인드 문구 복사·삭제하는 체크리스트.
 * 데이터는 localStorage(totd-team-requests-v1)에만 저장한다.
 */
export function DesktopRequestsPanel() {
  const [items, setItems] = useState<TeamRequest[]>(() =>
    loadTeamRequests(),
  );
  const [team, setTeam] = useState("");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [doneOpen, setDoneOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const today = todayKeyKst();

  useEffect(
    () =>
      subscribeTeamRequests(() => {
        setItems(loadTeamRequests());
      }),
    [],
  );

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    },
    [],
  );

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = title.trim();
      if (!trimmed) {
        titleRef.current?.focus();
        return;
      }
      setItems(
        addTeamRequest({
          team,
          title: trimmed,
          dueDate: dueDate || null,
        }),
      );
      setTeam("");
      setTitle("");
      setDueDate("");
      titleRef.current?.focus();
    },
    [team, title, dueDate],
  );

  const handleToggle = useCallback((req: TeamRequest) => {
    setItems(setTeamRequestDone(req.id, !req.done));
  }, []);

  const handleRemove = useCallback(
    (id: string) => {
      setItems(removeTeamRequest(id));
      setCopiedId((prev) => (prev === id ? null : prev));
    },
    [],
  );

  const handleCopy = useCallback(async (req: TeamRequest) => {
    const text = buildReminderMessage(req);
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) ok = legacyCopy(text);
    if (!ok) return;
    setCopiedId(req.id);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedId(null);
      copyTimerRef.current = null;
    }, 1600);
  }, []);

  const open = sortOpenRequests(items.filter((req) => !req.done));
  const done = sortDoneRequests(items.filter((req) => req.done));
  const isEmpty = items.length === 0;

  return (
    <div className="mx-3 flex min-w-0 flex-col gap-2 pb-2">
      {/* 빠른 추가 — 팀/담당자(선택) · 요청 내용(필수) · 리마인드 날짜(선택) */}
      <form
        onSubmit={handleSubmit}
        aria-label="요청 추가"
        className="flex shrink-0 flex-col gap-1.5 rounded-2xl bg-[var(--card)] p-2.5 ring-1 ring-[var(--totd-border)]"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <input
            value={team}
            onChange={(event) => setTeam(event.target.value)}
            maxLength={TEAM_REQUEST_TEAM_MAX}
            placeholder="팀/담당자"
            aria-label="팀/담당자 (선택)"
            className="min-h-8 w-[88px] shrink-0 rounded-lg border border-[var(--totd-border)] bg-[var(--totd-gray-50)] px-2 text-[12px] font-medium text-[var(--foreground)] placeholder:text-[var(--totd-muted)] focus:border-[var(--totd-accent-border-strong)] focus:outline-none"
          />
          <input
            ref={titleRef}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={TEAM_REQUEST_TITLE_MAX}
            placeholder="요청 내용"
            aria-label="요청 내용 (필수)"
            className="min-h-8 min-w-0 flex-1 rounded-lg border border-[var(--totd-border)] bg-[var(--totd-gray-50)] px-2 text-[12px] font-medium text-[var(--foreground)] placeholder:text-[var(--totd-muted)] focus:border-[var(--totd-accent-border-strong)] focus:outline-none"
          />
        </div>
        <div className="flex min-w-0 items-center gap-1.5">
          <input
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
            aria-label="리마인드 날짜 (선택)"
            className="min-h-8 min-w-0 flex-1 rounded-lg border border-[var(--totd-border)] bg-[var(--totd-gray-50)] px-2 text-[12px] font-medium text-[var(--foreground)] focus:border-[var(--totd-accent-border-strong)] focus:outline-none dark:[color-scheme:dark]"
          />
          <button
            type="submit"
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg bg-[var(--totd-accent)] px-3 text-[12px] font-semibold text-[var(--totd-on-accent)] transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            <Plus className="size-3.5" strokeWidth={2.5} />
            추가
          </button>
        </div>
      </form>

      {isEmpty ? (
        <div className="flex flex-col items-center gap-1 rounded-2xl bg-[var(--card)] px-4 py-6 text-center ring-1 ring-[var(--totd-border)]">
          <p className="text-[12px] font-semibold break-keep text-[var(--foreground)]">
            받은 요청이 아직 없어요
          </p>
          <p className="text-[11px] font-medium break-keep text-[var(--totd-muted)]">
            위에 팀과 요청 내용을 적고 Enter로 추가해 보세요.
          </p>
        </div>
      ) : (
        <>
          <section aria-label="진행 중인 요청" className="flex min-w-0 flex-col gap-1.5">
            <div className="flex items-center gap-1.5 px-1">
              <h3 className="text-[11px] font-semibold text-[var(--totd-muted)]">
                진행 중
              </h3>
              <span className="rounded-md bg-[var(--totd-gray-100)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--totd-muted)]">
                {open.length}
              </span>
            </div>
            {open.length === 0 ? (
              <p className="rounded-xl bg-[var(--totd-gray-50)] px-3 py-3 text-[12px] font-medium break-keep text-[var(--totd-muted)]">
                진행 중인 요청이 없어요
              </p>
            ) : (
              <ul className="flex min-w-0 flex-col gap-1.5">
                {open.map((req) => (
                  <RequestItemRow
                    key={req.id}
                    request={req}
                    today={today}
                    copied={copiedId === req.id}
                    onToggle={handleToggle}
                    onCopy={handleCopy}
                    onRemove={handleRemove}
                  />
                ))}
              </ul>
            )}
          </section>

          {done.length > 0 ? (
            <section aria-label="완료한 요청" className="flex min-w-0 flex-col gap-1.5">
              <button
                type="button"
                onClick={() => setDoneOpen((prev) => !prev)}
                aria-expanded={doneOpen}
                className="flex min-h-8 items-center gap-1 self-start rounded-lg px-1 text-[11px] font-semibold text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-gray-100)]"
              >
                {doneOpen ? (
                  <ChevronDown className="size-3.5" />
                ) : (
                  <ChevronRight className="size-3.5" />
                )}
                완료
                <span className="rounded-md bg-[var(--totd-gray-100)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums">
                  {done.length}
                </span>
              </button>
              {doneOpen ? (
                <ul className="flex min-w-0 flex-col gap-1.5">
                  {done.map((req) => (
                    <RequestItemRow
                      key={req.id}
                      request={req}
                      today={today}
                      copied={copiedId === req.id}
                      onToggle={handleToggle}
                      onCopy={handleCopy}
                      onRemove={handleRemove}
                    />
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
