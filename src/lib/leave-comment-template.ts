import { formatFormDate } from "@/lib/leave-forms";
import type { CalendarEventKind, LeaveSlot, WorkForm } from "@/lib/types";

/** 내 이름을 보관하는 localStorage 키 (공개 저장소에 이름을 남기지 않는다) */
export const APPLICANT_NAME_STORAGE_KEY = "totd-leave-applicant-name";

export type LeaveCommentKind =
  | "annual"
  | "half"
  | "quarter"
  | "sub_full"
  | "sub_half"
  | "sub_quarter"
  | "work_swap";

export type LeaveCommentInput = {
  kind: LeaveCommentKind;
  /** 휴무를 쓰는 날 (연차 신청일 · 대체휴무신청일) */
  applyDate: string;
  /** 대체휴무의 원근무일 */
  sourceDate?: string | null;
  /** 반차·반반차 오전/오후 */
  leaveSlot?: LeaveSlot | null;
  /** 신청자 이름 (없으면 "이름") */
  name?: string | null;
  /** 근무변경: 상대 근무일 */
  swapDate?: string | null;
  /** 근무변경: 상대 이름 */
  swapWith?: string | null;
  /** 근무변경: 변경 요청 사유 */
  swapReason?: string | null;
};

function cleanName(name?: string | null): string {
  return (name ?? "").trim() || "이름";
}

function slotSuffix(slot?: LeaveSlot | null): string {
  if (slot === "am") return " 오전";
  if (slot === "pm") return " 오후";
  return "";
}

/**
 * 인트라넷 댓글에 그대로 붙여넣는 휴무·연차·근무변경 신청 양식.
 * (공개 저장소이므로 이름은 인자로만 받는다)
 */
export function buildLeaveComment(input: LeaveCommentInput): string {
  const name = cleanName(input.name);
  const apply = formatFormDate(input.applyDate);
  const slot = slotSuffix(input.leaveSlot);
  const work = input.sourceDate
    ? formatFormDate(input.sourceDate)
    : "N월 N일 (요일)";

  switch (input.kind) {
    case "sub_full":
      return `[${name}]\n대체휴무 신청합니다.\n\n근무일 : ${work}\n대체휴무신청일 : ${apply}${slot}`;
    case "sub_half":
      return `[${name}]\n대체반차 신청합니다.\n\n근무일 : ${work}\n대체반차신청일 : ${apply}${slot}`;
    case "sub_quarter":
      return `[${name}]\n대체반반차 신청합니다.\n\n근무일 : ${work}\n대체반반차신청일 : ${apply}${slot}`;
    case "annual":
      return `[${name}]\n연차신청합니다.\n\n연차 신청일 : ${apply}`;
    case "half":
      return `[${name}]\n반차 신청합니다.\n\n반차 신청일 : ${apply}${slot}`;
    case "quarter":
      return `[${name}]\n반반차 신청합니다.\n\n반반차 신청일 : ${apply}${slot}`;
    case "work_swap": {
      const partner = (input.swapWith ?? "").trim() || "대체자 이름";
      const partnerDay = input.swapDate
        ? formatFormDate(input.swapDate)
        : "월/일 (요일)";
      const reason = (input.swapReason ?? "").trim();
      return `[${name}]\n평일/주말 근무 변경 신청합니다.\n\n${apply} ${name}(담당업무)\n↔ ${partnerDay} ${partner}(담당업무)\n\n변경 요청 사유 : ${reason}\n대체자 확인 여부 : ${partner}님과 커뮤니케이션완료`;
    }
  }
}

export function leaveCommentKindFromEventKind(
  kind: CalendarEventKind,
): LeaveCommentKind | null {
  switch (kind) {
    case "annual_leave":
      return "annual";
    case "half_day":
      return "half";
    case "quarter_day":
      return "quarter";
    case "substitute_holiday":
      return "sub_full";
    case "substitute_half":
      return "sub_half";
    case "substitute_quarter":
      return "sub_quarter";
    default:
      return null;
  }
}

export function leaveCommentKindFromWorkForm(
  form: WorkForm,
): LeaveCommentKind | null {
  switch (form) {
    case "annual":
      return "annual";
    case "half":
      return "half";
    case "quarter":
      return "quarter";
    case "sub_full":
      return "sub_full";
    case "sub_half":
      return "sub_half";
    case "sub_quarter":
      return "sub_quarter";
    default:
      return null;
  }
}

export function loadApplicantName(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(APPLICANT_NAME_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveApplicantName(name: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(APPLICANT_NAME_STORAGE_KEY, name.trim());
  } catch {
    /* ignore */
  }
}

/** 클립보드 복사 (권한 없으면 textarea 폴백) */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through to execCommand */
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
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
