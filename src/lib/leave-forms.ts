import type { CalendarEventKind, LeaveSlot, WorkForm } from "@/lib/types";

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function formatFormDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d!));
  const weekday = WEEKDAY_KO[utc.getUTCDay()]!;
  return `${m}월 ${d}일 (${weekday})`;
}

function slotSuffix(slot: LeaveSlot | null | undefined): string {
  if (slot === "am") return " · 오전";
  if (slot === "pm") return " · 오후";
  return "";
}

export type LeaveFormKind =
  | "annual"
  | "half"
  | "quarter"
  | "sub_full"
  | "sub_half"
  | "sub_quarter"
  | "work_swap";

export function leaveFormKindFromWorkForm(
  form: WorkForm,
): LeaveFormKind | null {
  if (form === "annual") return "annual";
  if (form === "half") return "half";
  if (form === "quarter") return "quarter";
  if (form === "sub_full") return "sub_full";
  if (form === "sub_half") return "sub_half";
  if (form === "sub_quarter") return "sub_quarter";
  return null;
}

export function leaveFormKindFromEventKind(
  kind: CalendarEventKind,
): LeaveFormKind | null {
  if (kind === "annual_leave") return "annual";
  if (kind === "half_day") return "half";
  if (kind === "quarter_day") return "quarter";
  if (kind === "substitute_holiday") return "sub_full";
  if (kind === "substitute_half") return "sub_half";
  if (kind === "substitute_quarter") return "sub_quarter";
  return null;
}

export function buildLeaveApplicationForm(input: {
  kind: LeaveFormKind;
  applyDate: string;
  /** 대체휴무의 원근무일 */
  sourceDate?: string | null;
  /** 근무 변경 시 상대방 근무일 */
  swapDate?: string | null;
  /** 근무 변경 상대 이름 */
  swapWith?: string | null;
  leaveSlot?: LeaveSlot | null;
  /** 신청자 표시 이름 (없으면 자리표시자) */
  name?: string;
}): string {
  const name = (input.name ?? "").trim() || "이름";
  const apply = formatFormDate(input.applyDate);
  const slot = slotSuffix(input.leaveSlot);
  const partner = (input.swapWith ?? "").trim() || "대체자 이름";
  const partnerDay = input.swapDate
    ? formatFormDate(input.swapDate)
    : "월/일 (요일)";

  if (input.kind === "work_swap") {
    return `근무 변경\t [${name}]
 평일/주말 근무 변경 신청합니다.

 ${apply} ${name}(담당업무)
 ↔ ${partnerDay} ${partner}(담당업무)

 변경 요청 사유 :
 대체자 확인 여부 : ${partner}님과 커뮤니케이션완료`;
  }

  if (input.kind === "sub_full") {
    const work = input.sourceDate
      ? formatFormDate(input.sourceDate)
      : "N월 N일 (요일)";
    return `대체휴무
신청양식\t [${name}]
 대체휴무 신청합니다.

 근무일 : ${work}
 대체휴무신청일 : ${apply}`;
  }

  if (input.kind === "sub_half") {
    const work = input.sourceDate
      ? formatFormDate(input.sourceDate)
      : "N월 N일 (요일)";
    return `대체반차
신청양식\t [${name}]
 대체반차 신청합니다.

 근무일 : ${work}
 대체반차신청일 : ${apply}${slot}`;
  }

  if (input.kind === "sub_quarter") {
    const work = input.sourceDate
      ? formatFormDate(input.sourceDate)
      : "N월 N일 (요일)";
    return `대체반반차
신청양식\t [${name}]
 대체반반차 신청합니다.

 근무일 : ${work}
 대체반반차신청일 : ${apply}${slot}`;
  }

  if (input.kind === "half") {
    return `반차
신청양식\t [${name}]
 반차 신청합니다.

 반차 신청일 : ${apply}${slot}`;
  }

  if (input.kind === "quarter") {
    return `반반차
신청양식\t [${name}]
 반반차 신청합니다.

 반반차 신청일 : ${apply}${slot}`;
  }

  return `연차
신청양식\t [${name}]
 연차신청합니다.

 연차 신청일 : ${apply}`;
}

export function leaveFormTitle(kind: LeaveFormKind): string {
  switch (kind) {
    case "annual":
      return "연차 신청 양식";
    case "half":
      return "반차 신청 양식";
    case "quarter":
      return "반반차 신청 양식";
    case "sub_full":
      return "대체휴무 신청 양식";
    case "sub_half":
      return "대체반차 신청 양식";
    case "sub_quarter":
      return "대체반반차 신청 양식";
    case "work_swap":
      return "근무 변경 신청 양식";
  }
}
