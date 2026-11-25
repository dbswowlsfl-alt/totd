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
