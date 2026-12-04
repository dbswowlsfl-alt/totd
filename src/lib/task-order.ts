/** 오늘 탭 시간순 삽입·비교용 시각 키 (HH:MM). 없으면 null. */
export function taskTimeKey(
  task: {
    scheduledDate?: string | null;
    scheduledTime?: string | null;
    dueDate?: string | null;
    time?: string | null;
  },
  viewDay: string,
): string | null {
  if (task.scheduledDate === viewDay && task.scheduledTime) {
    return task.scheduledTime;
  }
  if (task.dueDate === viewDay && task.time) {
    return task.time;
  }
  if (task.scheduledTime) return task.scheduledTime;
  if (task.time) return task.time;
  return null;
}

/**
 * 기존 할 일(이미 sortOrder 오름차순) 사이에 새 항목을 시간순으로 끼울 위치.
 * - 시간 있음: 더 늦은 시각 / 시간 없는 항목 앞
 * - 시간 없음: 맨 뒤
 */
export function findTimeInsertIndex(
  peersSorted: Array<{ timeKey: string | null }>,
  newTimeKey: string | null,
): number {
  if (newTimeKey == null) return peersSorted.length;
  for (let i = 0; i < peersSorted.length; i += 1) {
    const peerTime = peersSorted[i]?.timeKey ?? null;
    if (peerTime == null) return i;
    if (peerTime > newTimeKey) return i;
  }
  return peersSorted.length;
}
