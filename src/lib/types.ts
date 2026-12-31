export type TaskStatus = "todo" | "doing" | "done";

/** 할 일 구분 — 업무 / 개인 */
export type TaskCategory = "work" | "personal";

/** 업무 중요도 */
export type TaskPriority = "normal" | "high" | "urgent";

export type Task = {
  id: string;
  title: string;
  /** 마감 시각 HH:mm (마감일 있을 때만 의미 있음) */
  time: string;
  status: TaskStatus;
  /** 기본 work. FEATURE_TASK_WORK_DESK off여도 값은 유지 */
  category: TaskCategory;
  /** YYYY-MM-DD. 없으면 마감 없음 */
  dueDate: string | null;
  /** 특정 일시에 진행하는 일정(회의·교육 등) YYYY-MM-DD. 마감일과 별개 */
  scheduledDate: string | null;
  /** 진행 시작 시각 HH:mm (일시 등록 시) */
  scheduledTime: string;
  /** 진행 종료 시각 HH:mm (시간 범위 등록 시, 선택) */
  scheduledEndTime?: string;
  /** 상단 고정 여부 (여러 개 고정 가능) */
  pinned: boolean;
  /** 중요도 (normal / high / urgent) */
  priority: TaskPriority;
  /** 할 일이 속한 day_logs 날짜 (생성일) */
  day?: string;
  /** 링크·메모 평문 (클릭 링크/크롤링 없음, 복붙용) */
  linkMemo: string;
  /** 설정에서 만든 할 일 카테고리(라벨) id */
  labelId: string | null;
  sortOrder: number;
  /** 키보드 1–9 등으로 부여한 표시 순위 (작을수록 위) */
  listRank?: number | null;
  /** 실행 계획 블록 수 (30분=1, 15분=0.5) */
  planBlocks?: number | null;
  /** 실행 계획 시작 시각 HH:mm (당일) */
  planStartTime?: string | null;
  /** 타임라인 병렬 열 (0=왼쪽, 1=오른쪽) */
  planLaneIndex?: number | null;
  createdAt: number;
  examProgramId?: string | null;
  examOccurrenceDate?: string | null;
  examTemplateId?: string | null;
  workflowStageId?: string | null;
  /** 시험 업무 템플릿 단계 인덱스 */
  examStepIndex?: number;
  /** 시험 업무 진행·상태 기록 (시간순) */
  examStatusLog?: { chipId: string; source: "pipeline" | "status"; at: number }[];
  /** 항목 메모 기록 (시간순, 시험·일반 공통) */
  memoLog?: { body: string; at: number }[];
};

export type WorkForm =
  | "day_office"
  | "day_remote"
  | "night_remote"
  | "night_out"
  | "exam_day"
  | "other"
  | "annual"
  | "half"
  | "quarter"
  | "sub_full"
  | "sub_half"
  | "sub_quarter";

export type LeaveSlot = "am" | "pm";

export type Learning = {
  id: string;
  body: string;
  tip: string;
  createdAt: number;
};

export type DayLog = {
  date: string;
  workForm: WorkForm;
  /** 기타 근무 선택 시 직접 입력한 근무형태 메모 */
  workNote?: string;
  leaveSlot: LeaveSlot | null;
  clockInAt: string | null;
  clockInMessage: string | null;
  clockOutAt: string | null;
  clockOutMessage: string | null;
  clockOutSummary: string | null;
  /** @deprecated 하위 호환용 — learnings 본문을 줄바꿈으로 이은 값 */
  learned: string;
  learnings: Learning[];
  tasks: Task[];
  routineChecks?: Record<string, boolean>;
  checklist?: ChecklistItem[];
  /** 오늘 식사(🍙) 블록 생략 */
  planMealSkipped?: boolean;
  planBoard?: {
    v: 1;
    items: Array<{
      taskId: string;
      startSlot: number;
      blocks: number;
      lane?: 0 | 1;
    }>;
  };
  planRunPrompted?: boolean;
  /** 출근 후 런스루 거절 — 자동 올리기 없음 */
  planRunDeclined?: boolean;
  checklistTemplates?: ChecklistTemplate[];
  recurringTasks?: RecurringTaskRule[];
  stickyNote?: string;
};

export type ChecklistTemplate = {
  id: string;
  label: string;
  taskTitle: string;
  askTime: boolean;
  startTime: string;
  endTime: string;
};

export type RecurringCadence = "daily" | "weekdays" | "weekly" | "monthly";

export type RecurringTaskRule = {
  id: string;
  title: string;
  cadence: RecurringCadence;
  /** ISO 요일: 1=월 .. 7=일 (weekly) */
  weekdays: number[];
  /** 매월 반복일 1–31 (monthly) */
  monthDays: number[];
  startTime: string;
  endTime: string;
  enabled: boolean;
};

export type ChecklistItem = {
  id: string;
  templateId: string;
  label: string;
  startTime: string;
  endTime: string;
};

export type CalendarDay = {
  date: string;
  taskCount: number;
  doneCount: number;
  /** 해당 날짜가 마감인 미완료 할 일 수 */
  dueOpenCount: number;
  /** 해당 날짜에 진행 일시(회의·교육 등)가 잡힌 미완료 할 일 수 */
  scheduledOpenCount?: number;
  hasLearned: boolean;
  clockedIn: boolean;
  clockedOut: boolean;
};

export type Tip = {
  id: string;
  date: string;
  tip: string;
  body: string;
};

export type SalarySettings = {
  annualSalary: number;
  workHoursPerDay: number;
  workDaysPerMonth: number;
  taxRate: number;
  payday: number;
};

export type CalendarEventCategory = "work" | "personal";

export type CalendarEventKind =
  | "work_day"
  | "work_night"
  | "work_night_out"
  | "work_exam"
  | "holiday"
  | "annual_leave"
  | "substitute_holiday"
  | "substitute_half"
  | "substitute_quarter"
  | "half_day"
  | "quarter_day"
  | "other"
  | "personal";

export type CalendarEvent = {
  id: string;
  date: string;
  kind: CalendarEventKind;
  title: string;
  sourceDay: string | null;
  startTime: string;
  leaveSlot: LeaveSlot | null;
};

export type BusyLevel = "empty" | "light" | "normal" | "busy";

/** 출퇴근 실제 기록 (GET /api/day/logs?month=YYYY-MM) */
export type DayClockLog = {
  /** YYYY-MM-DD */
  date: string;
  workForm: WorkForm;
  /** ISO 8601 (없으면 null) */
  clockInAt: string | null;
  clockOutAt: string | null;
};

export const EVENT_KIND_LABEL: Record<CalendarEventKind, string> = {
  work_day: "일근",
  work_night: "야근",
  work_night_out: "야출",
  work_exam: "시험일",
  holiday: "휴무",
  annual_leave: "연차",
  substitute_holiday: "대체휴무",
  substitute_half: "대체반차",
  substitute_quarter: "대체반반차",
  half_day: "반차",
  quarter_day: "반반차",
  other: "기타",
  personal: "개인",
};

export const WORK_EVENT_KINDS: CalendarEventKind[] = [
  "work_day",
  "work_night",
  "work_night_out",
  "work_exam",
  "holiday",
  "annual_leave",
  "substitute_holiday",
  "substitute_half",
  "substitute_quarter",
  "half_day",
  "quarter_day",
  "other",
];

export const PERSONAL_EVENT_KINDS: CalendarEventKind[] = ["personal"];

export function eventCategory(kind: CalendarEventKind): CalendarEventCategory {
  return kind === "personal" ? "personal" : "work";
}

export function isSubstituteEventKind(kind: CalendarEventKind): boolean {
  return (
    kind === "substitute_holiday" ||
    kind === "substitute_half" ||
    kind === "substitute_quarter"
  );
}

/** 연차·대체휴무·공휴일 등 하루 종일 휴무 */
export function isFullDayLeaveEventKind(kind: CalendarEventKind): boolean {
  return (
    kind === "holiday" ||
    kind === "annual_leave" ||
    kind === "substitute_holiday"
  );
}

export function busyLevel(taskCount: number): BusyLevel {
  if (taskCount <= 0) return "empty";
  if (taskCount <= 2) return "light";
  if (taskCount <= 5) return "normal";
  return "busy";
}
