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

/** D-day 라벨은 배경·테두리 없이 글자색만으로 구분한다 (평평한 1줄 행) */
const DUE_TEXT_CLASS: Record<RequestDueTone, string> = {
  overdue: "text-[var(--totd-danger-ink)]",
  today: "text-[var(--totd-accent-ink)]",
  soon: "text-[var(--totd-accent-ink)]",
  later: "text-[var(--totd-muted)]",
};

function directionBadgeClass(direction: RequestDirection): string {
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

/** 요청 1건 — 테두리·그림자 없는 초슬림 1줄 행 */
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

  return (
    <li
      className={cn(
        "flex min-h-8 min-w-0 items-center gap-1 rounded-lg px-2 py-1 transition-colors hover:bg-[var(--totd-hover)]",
        done && "opacity-70",
      )}
    >
      {/* 1. 원형 체크박스 */}
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`${request.title} ${done ? "완료 해제" : "완료로 표시"}`}
        onClick={() => onToggle(request)}
        className="grid size-6 shrink-0 place-items-center rounded-full transition-colors hover:bg-[var(--totd-gray-100)]"
      >
        <span
          className={cn(
            "grid size-4 place-items-center rounded-full border transition-colors",
            done
              ? "border-transparent bg-[var(--totd-accent)] text-[var(--totd-on-accent)]"
              : "border-[var(--totd-border)] bg-[var(--card)] text-transparent",
          )}
        >
          <Check className="size-2.5" strokeWidth={3} />
        </span>
      </button>

      {/* 2. 받/해 방향 배지 — 클릭하면 방향 전환 */}
      <button
        type="button"
        onClick={() => onToggleDirection(request)}
        aria-label={`${request.title} 방향 바꾸기 (지금: ${REQUEST_DIRECTION_LABEL[direction]})`}
        title={directionTitle(direction, nextDirection)}
        className={cn(
          "shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold leading-none transition-colors",
          directionBadgeClass(direction),
        )}
      >
        <span aria-hidden="true">{REQUEST_DIRECTION_BADGE[direction]}</span>
      </button>

      {/* 3. 팀(있으면) + 요청 내용 */}
      {request.team ? (
        <span
          title={request.team}
          className="max-w-[64px] shrink-0 truncate text-[11px] font-medium text-[var(--totd-muted)]"
        >
          {request.team}
        </span>
      ) : null}
      <span
        title={request.title}
        className={cn(
          "min-w-0 flex-1 truncate text-[12px] font-medium",
          done
            ? "text-[var(--totd-muted)] line-through"
            : "text-[var(--foreground)]",
        )}
      >
        {request.title}
      </span>

      {/* 4. 마감 라벨 — 글자색만 */}
      {due ? (
        <span
          title={request.dueDate ?? undefined}
          className={cn(
            "shrink-0 text-[11px] font-semibold whitespace-nowrap tabular-nums",
            done ? "text-[var(--totd-muted)]" : DUE_TEXT_CLASS[due.tone],
          )}
        >
          {due.label}
        </span>
      ) : null}

      {/* 5. 아이콘 전용 복사 · 삭제 */}
      <button
        type="button"
        onClick={() => onCopy(request)}
        aria-label={
          isGive
            ? `${request.title} 확인 문구 복사`
            : `${request.title} 리마인드 문구 복사`
        }
        title={isGive ? "확인 복사" : "리마인드 복사"}
        className={cn(
          "grid size-6 shrink-0 place-items-center rounded-md transition-colors",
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
      </button>
      <button
        type="button"
        onClick={() => onRemove(request.id)}
        aria-label={`${request.title} 삭제`}
        title="삭제"
        className="grid size-6 shrink-0 place-items-center rounded-md text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-danger-ink)]"
      >
        <X className="size-3.5" />
      </button>
    </li>
  );
}

/**
 * 오늘 오른쪽 보조 패널의 '요청' 섹션 —
 * 받아야 할 일(받)과 해줘야 할 일(해)을 초슬림 1줄 행으로 빠르게 적어 두고,
 * 방향 배지 색으로 구분해서 체크·문구 복사·방향 전환·삭제하는 체크리스트.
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
      {/* 빠른 추가 — 받/해 · 팀(선택) · 요청 내용(필수) · 리마인드 날짜(선택) · [+] 한 줄 */}
      <form
        onSubmit={handleSubmit}
        aria-label="요청 추가"
        className="flex min-w-0 shrink-0 items-center gap-1 px-1"
      >
        <button
          type="button"
          onClick={() => setDirection(nextAddDirection)}
          aria-label={`요청 방향: ${REQUEST_DIRECTION_LABEL[direction]} — 클릭하면 ${REQUEST_DIRECTION_LABEL[nextAddDirection]}으로 전환`}
          title={`${REQUEST_DIRECTION_BADGE[direction]} ${REQUEST_DIRECTION_LABEL[direction]} — 클릭하면 ${REQUEST_DIRECTION_BADGE[nextAddDirection]} ${REQUEST_DIRECTION_LABEL[nextAddDirection]}으로 전환`}
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-lg text-[11px] font-semibold leading-none transition-colors",
            directionBadgeClass(direction),
          )}
        >
          <span aria-hidden="true">
            {REQUEST_DIRECTION_BADGE[direction]}
          </span>
        </button>
        <input
          value={team}
          onChange={(event) => setTeam(event.target.value)}
          maxLength={TEAM_REQUEST_TEAM_MAX}
          placeholder="팀"
          aria-label="팀/담당자 (선택)"
          className="h-7 w-12 shrink-0 rounded-lg border border-[var(--totd-border)] bg-transparent px-1.5 text-[11px] font-medium text-[var(--foreground)] placeholder:text-[var(--totd-muted)] focus:border-[var(--totd-accent-border-strong)] focus:outline-none"
        />
        <input
          ref={titleRef}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={TEAM_REQUEST_TITLE_MAX}
          placeholder="요청 내용"
          aria-label="요청 내용 (필수)"
          className="h-7 min-w-0 flex-1 rounded-lg border border-[var(--totd-border)] bg-transparent px-2 text-[12px] font-medium text-[var(--foreground)] placeholder:text-[var(--totd-muted)] focus:border-[var(--totd-accent-border-strong)] focus:outline-none"
        />
        <input
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          aria-label="리마인드 날짜 (선택)"
          title="리마인드 날짜 (선택)"
          className="h-7 w-[112px] shrink-0 rounded-lg border border-[var(--totd-border)] bg-transparent px-1 text-[11px] font-medium text-[var(--foreground)] focus:border-[var(--totd-accent-border-strong)] focus:outline-none dark:[color-scheme:dark]"
        />
        <button
          type="submit"
          aria-label="요청 추가"
          title="추가"
          className="grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--totd-accent)] text-[var(--totd-on-accent)] transition-opacity hover:opacity-90"
        >
          <Plus className="size-3.5" strokeWidth={2.5} />
        </button>
      </form>

      {isEmpty ? (
        <div className="flex flex-col items-center gap-1 px-4 py-4 text-center">
          <p className="text-[12px] font-semibold break-keep text-[var(--foreground)]">
            요청이 아직 없어요
          </p>
          <p className="text-[11px] font-medium break-keep text-[var(--totd-muted)]">
            위에 내용을 적고 받 받아야 함 · 해 해줘야 함을 골라 추가해 보세요.
          </p>
        </div>
      ) : (
        <>
          <section aria-label="진행 중인 요청" className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-1.5 px-2">
              <h3 className="text-[11px] font-semibold text-[var(--totd-muted)]">
                진행 중
              </h3>
              <span className="text-[11px] font-semibold tabular-nums text-[var(--totd-muted)]">
                {open.length}
              </span>
            </div>
            {open.length === 0 ? (
              <p className="px-2 py-1 text-[11px] font-medium break-keep text-[var(--totd-muted)]">
                없음
              </p>
            ) : (
              <ul className="flex min-w-0 flex-col">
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
            <section aria-label="완료한 요청" className="flex min-w-0 flex-col gap-1">
              <button
                type="button"
                onClick={() => setDoneOpen((prev) => !prev)}
                aria-expanded={doneOpen}
                className="flex min-h-8 items-center gap-1 self-start rounded-lg px-2 text-[11px] font-semibold text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)]"
              >
                {doneOpen ? (
                  <ChevronDown className="size-3.5" />
                ) : (
                  <ChevronRight className="size-3.5" />
                )}
                완료
                <span className="text-[11px] font-semibold tabular-nums">
                  {done.length}
                </span>
              </button>
              {doneOpen ? (
                <ul className="flex min-w-0 flex-col">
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
