/**
 * Feature flags — flip off to hide UI without a DB rollback.
 *
 * 오늘 탭 캘린더 실험 롤백:
 *   git reset --hard ee5abf45a124246e0a44cfb990ebe47e9bc59df4
 *   (오늘 탭에 미니캘린더 넣기 직전 = 업무·선택 마감일만 있는 상태)
 */
export const FEATURE_TASK_WORK_DESK = true;

/** 오늘 탭 마감 시트(달력 피크). false면 시트/마감 버튼만 숨김 */
export const FEATURE_TODAY_DUE_SHEET = true;

/**
 * 첫 페이지(출근 전 화면) 토스 스타일 단계별 슬라이딩 플로우
 * - 휴무 탭 제거 (캘린더 휴무 자동 반영) · 일근 / 야근 / 기타 근무 등록(→)
 * - 평일/주말 근무시간 자동 반영 + 늦은 출근 시각 보정
 * - 롤백: 이 플래그를 false로 끄거나 `git revert` / `git reset --hard 64fc7a2`
 */
export const FEATURE_TOSS_CLOCKIN_FLOW = true;

/**
 * 미니 캘린더 `리스트`형 안 A(아젠다·타임라인형) + 빠른 필터(전체/일시/마감)
 * - 평소 상단 날짜 칩 숨김(드래그 시 자동 표시), 오늘 날짜 자동 스크롤
 * - 롤백: 이 플래그를 false로 끄면 기존 카드 중첩 리스트로 즉시 복귀
 */
export const FEATURE_AGENDA_MINI_LIST = true;

/**
 * 미니 캘린더 `리스트`형 다이어리 스타일 (날짜 이동 드래그 제거)
 * - 왼편에 날짜를 쭉 나열하고 오른편에 할 일/일정을 블럭식으로 배치
 * - 달력 탭에서만 드래그 날짜 이동 지원
 * - 롤백: 이 플래그를 false로 끄면 직전 아젠다 리스트로 즉시 복귀
 */
export const FEATURE_DIARY_MINI_LIST = true;

/**
 * 미니 캘린더 & 일반 캘린더 `월` / `주` 뷰 전환
 * - 롤백: 이 플래그를 false로 끄면 기존 월간 전용 뷰로 즉시 복귀
 */
export const FEATURE_CALENDAR_WEEK_VIEW = true;

/**
 * 시험 설정: 세로 업무 마스터·디테일(단계|요일), 토스트·복사·필터 등
 * - 롤백: `FEATURE_EXAM_SETUP_MASTER_DETAIL = false` 로 즉시 가로 칩 위저드로 복귀
 */
export const FEATURE_EXAM_SETUP_MASTER_DETAIL = true;

/**
 * 시험 설정 요일: 업무 탭 시 2주 미니달력(오늘 탭 스타일)으로 날짜 배정
 * - 롤백: `FEATURE_EXAM_PREP_MINI_CALENDAR = false` → 1·2주차 칸 그리드
 */
/** false면 요일 배정에 1·2·3주차 칸 그리드(권장). true면 미니달력 모달. */
export const FEATURE_EXAM_PREP_MINI_CALENDAR = false;

/**
 * 시험일 할 일: 링크/메모(히스토리) — 오늘 탭 linkMemo 스타일
 * - 롤백: `FEATURE_EXAM_TASK_LINK_MEMO = false`
 */
export const FEATURE_EXAM_TASK_LINK_MEMO = true;

/**
 * 할 일 listRank(키보드 1–9) · 고정→순위→시간 정렬
 * - 롤백: `FEATURE_TASK_LIST_RANK = false`
 */
export const FEATURE_TASK_LIST_RANK = true;

/**
 * 오늘 탭 실행 블록 서브탭 (8:30·30분 단위, 자동 배치)
 * - 롤백: `FEATURE_TODAY_PLAN_BLOCKS = false`
 */
export const FEATURE_TODAY_PLAN_BLOCKS = true;

/**
 * 시험일 서브탭(오늘|흐름) + 드래그/일괄 날짜 이동
 * - 롤백: `FEATURE_EXAM_TAB_V2 = false`
 */
export const FEATURE_EXAM_TAB_V2 = true;
