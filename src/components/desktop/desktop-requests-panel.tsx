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
  getRequestDirection,
  getRequestDueInfo,
  loadTeamRequests,
  otherRequestDirection,
  removeTeamRequest,
  REQUEST_DIRECTION_BADGE,
  REQUEST_DIRECTION_LABEL,
  setTeamRequestDirection,
  setTeamRequestDone,
  sortDoneRequests,
  sortOpenRequests,
  subscribeTeamRequests,
  TEAM_REQUEST_TEAM_MAX,
  TEAM_REQUEST_TITLE_MAX,
  type RequestDirection,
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

/**
 * 요청 행 톤.
 * - 방향(받 받아야 함 / 해 해줘야 함): 왼쪽 3px 인디케이터 바 + 은은한 배경 틴트로 구분
 * - 지남/오늘은 배경·링으로만 살짝 더 강조 (방향 바는 유지)
 */
function requestRowClass(
  done: boolean,
  direction: RequestDirection,
  dueTone: "overdue" | "today" | null,
): string {
  const base =
    "flex min-w-0 items-start gap-1.5 rounded-l-md rounded-r-xl border-l-[3px] px-2 py-2 transition-colors";
  if (done) {
    return cn(
      base,
      "border-l-[var(--totd-gray-400)] bg-[var(--totd-gray-50)] opacity-70 ring-1 ring-[var(--totd-border)]",
    );
  }
  const bar =
    direction === "give"
      ? "border-l-[var(--totd-good-ink)]"
      : "border-l-[var(--totd-accent)]";
  if (dueTone === "overdue") {
    return cn(
      base,
      bar,
      "bg-[var(--totd-danger-soft)] ring-1 ring-[var(--totd-danger-border)]",
    );
  }
  if (dueTone === "today") {
    return cn(
      base,
      bar,
      "bg-[var(--totd-accent-wash-2)] ring-1 ring-[var(--totd-accent-border)]",
    );
  }
  return cn(
    base,
    bar,
    direction === "give"
      ? "bg-[var(--totd-good-soft)] ring-1 ring-[var(--totd-good-border)]"
      : "bg-[var(--totd-accent-wash)] ring-1 ring-[var(--totd-accent-border)]",
  );
}

function directionButtonClass(direction: RequestDirection): string {
  return direction === "give"
    ? "bg-[var(--totd-good-soft)] text-[var(--totd-good-ink)] hover:bg-[var(--totd-good-soft-2)]"
    : "bg-[var(--totd-accent-wash)] text-[var(--totd-accent)] hover:bg-[var(--totd-accent-wash-2)]";
}

function directionTitle(
  direction: RequestDirection,
  next: RequestDirection,
): string {
  return `지금 ${REQUEST_DIRECTION_BADGE[direction]} ${REQUEST_DIRECTION_LABEL[direction]} — 클릭하면 ${REQUEST_DIRECTION_BADGE[next]} ${REQUEST_DIRECTION_LABEL[next]}으로 전환`;
}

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
  onToggleDirection: (req: TeamRequest) => void;
  onCopy: (req: TeamRequest) => void;
  onRemove: (id: string) => void;
};

function RequestItemRow({
  request,
  today,
  copied,
  onToggle,
  onToggleDirection,
  onCopy,
  onRemove,
}: RowProps) {
  const due = getRequestDueInfo(request.dueDate, today);
  const done = request.done;
  const direction = getRequestDirection(request);
  const nextDirection = otherRequestDirection(direction);
  const isGive = direction === "give";
  const dueTone: "overdue" | "today" | null =
    !done && due && (due.tone === "overdue" || due.tone === "today")
      ? due.tone
      : null;

  return (
    <li className={requestRowClass(done, direction, dueTone)}>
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
            <span
              className={cn(
                "inline-flex max-w-full items-center truncate rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
                isGive
                  ? "bg-[var(--totd-good-soft-2)] text-[var(--totd-good-ink)]"
                  : "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)]",
              )}
            >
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
                done
                  ? "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]"
                  : DUE_BADGE_CLASS[due.tone],
              )}
            >
              {due.label}
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => onToggleDirection(request)}
            aria-label={`${request.title} 방향 바꾸기 (지금: ${REQUEST_DIRECTION_LABEL[direction]})`}
            title={directionTitle(direction, nextDirection)}
            className={cn(
              "ml-auto grid min-h-8 min-w-8 shrink-0 place-items-center rounded-lg text-[12px] font-semibold leading-none transition-colors",
              directionButtonClass(direction),
              done && "opacity-70",
            )}
          >
            <span aria-hidden="true">{REQUEST_DIRECTION_BADGE[direction]}</span>
          </button>

          <button
            type="button"
            onClick={() => onCopy(request)}
            aria-label={
              isGive
                ? `${request.title} 확인 문구 복사`
                : `${request.title} 리마인드 문구 복사`
            }
            title={
              isGive
                ? "완료 후 공유드리겠다는 확인 문구 복사"
                : "확인/리마인드 문구 복사"
            }
            className={cn(
              "inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold whitespace-nowrap transition-colors",
              copied
                ? isGive
                  ? "bg-[var(--totd-good-soft-2)] text-[var(--totd-good-ink)]"
                  : "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)]"
                : isGive
                  ? "text-[var(--totd-good-ink)] hover:bg-[var(--totd-good-soft)]"
                  : "text-[var(--totd-accent-ink)] hover:bg-[var(--totd-soft)]",
            )}
          >
            {copied ? (
              <Check className="size-3" strokeWidth={3} />
            ) : (
              <Copy className="size-3" />
            )}
            {copied ? "복사됨!" : isGive ? "확인 복사" : "리마인드 복사"}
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
 * 오늘 오른쪽 보조 패널의 '요청' 섹션 —
 * 받아야 할 일(받)과 해줘야 할 일(해)을 빠르게 적어 두고,
 * 방향 색으로 구분해서 체크·문구 복사·방향 전환·삭제하는 체크리스트.
 * 데이터는 localStorage(totd-team-requests-v1)에만 저장한다.
 */
export function DesktopRequestsPanel() {
  const [items, setItems] = useState<TeamRequest[]>(() =>
    loadTeamRequests(),
  );
  const [team, setTeam] = useState("");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [direction, setDirection] = useState<RequestDirection>("receive");
  const [doneOpen, setDoneOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const today = todayKeyKst();
  const nextAddDirection = otherRequestDirection(direction);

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
          direction,
          dueDate: dueDate || null,
        }),
      );
      setTeam("");
      setTitle("");
      setDueDate("");
      titleRef.current?.focus();
    },
    [team, title, dueDate, direction],
  );

  const handleToggle = useCallback((req: TeamRequest) => {
    setItems(setTeamRequestDone(req.id, !req.done));
  }, []);

  const handleToggleDirection = useCallback((req: TeamRequest) => {
    const next = otherRequestDirection(getRequestDirection(req));
    setItems(setTeamRequestDirection(req.id, next));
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
    <div className="mx-3 flex min-w-0 flex-col gap-2">
      {/* 빠른 추가 — 팀/담당자(선택) · 방향(받/해 1클릭) · 요청 내용(필수) · 리마인드 날짜(선택) */}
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
            className="min-h-8 w-[80px] shrink-0 rounded-lg border border-[var(--totd-border)] bg-[var(--totd-gray-50)] px-2 text-[12px] font-medium text-[var(--foreground)] placeholder:text-[var(--totd-muted)] focus:border-[var(--totd-accent-border-strong)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setDirection(nextAddDirection)}
            aria-label={`요청 방향: ${REQUEST_DIRECTION_LABEL[direction]} — 클릭하면 ${REQUEST_DIRECTION_LABEL[nextAddDirection]}으로 전환`}
            title={`${REQUEST_DIRECTION_BADGE[direction]} ${REQUEST_DIRECTION_LABEL[direction]} — 클릭하면 ${REQUEST_DIRECTION_BADGE[nextAddDirection]} ${REQUEST_DIRECTION_LABEL[nextAddDirection]}으로 전환`}
            className={cn(
              "grid min-h-8 min-w-8 shrink-0 place-items-center rounded-lg text-[12px] font-semibold leading-none transition-colors",
              directionButtonClass(direction),
            )}
          >
            <span aria-hidden="true">
              {REQUEST_DIRECTION_BADGE[direction]}
            </span>
          </button>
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
            요청이 아직 없어요
          </p>
          <p className="text-[11px] font-medium break-keep text-[var(--totd-muted)]">
            위에 내용을 적고 받 받아야 함 · 해 해줘야 함을 골라 추가해 보세요.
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
                    onToggleDirection={handleToggleDirection}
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
                      onToggleDirection={handleToggleDirection}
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
