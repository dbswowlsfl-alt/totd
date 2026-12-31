import { requireViewer } from "@/lib/api-auth";
import { consumeRateLimit } from "@/lib/auth-rate-limit";
import {
  activateChecklistItem,
  addChecklistTemplate,
  addLearned,
  addRecurringTask,
  addTask,
  addTasksBatch,
  clockIn,
  clockOut,
  completeOpenTasks,
  deactivateChecklistItem,
  deleteChecklistTemplate,
  deleteLearned,
  deleteRecurringTask,
  getDayLog,
  resetChecklistTemplates,
  resetClock,
  resetManualPlanBlocks,
  setPlanRunChoice,
  skipPlanMealForDay,
  restorePlanMealForDay,
  syncWorkPlanLayout,
  rolloverOpenTasks,
  seedChecklistTemplates,
  setRoutineChecks,
  setWorkForm,
  toggleRecurringTask,
} from "@/lib/day-store";
import { nextDateKey } from "@/lib/schedule";
import { todayKeyKst } from "@/lib/time";
import type {
  LeaveSlot,
  RecurringCadence,
  TaskCategory,
  WorkForm,
} from "@/lib/types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const day = url.searchParams.get("date") || todayKeyKst();
  const log = await getDayLog(viewer.sub, viewer.stage, day);
  return Response.json(log, {
    headers: { "cache-control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json()) as {
    action?: string;
    date?: string;
    title?: string;
    time?: string;
    category?: TaskCategory;
    dueDate?: string;
    scheduledDate?: string | null;
    scheduledTime?: string;
    scheduledEndTime?: string;
    linkMemo?: string;
    labelId?: string | null;
    learned?: string;
    learningId?: string;
    workForm?: WorkForm;
    workNote?: string;
    clockInTime?: string;
    leaveSlot?: LeaveSlot | null;
    rollover?: boolean;
    rolloverTo?: string;
    completeOpen?: boolean;
    checks?: Record<string, unknown>;
    label?: string;
    taskTitle?: string;
    askTime?: boolean;
    startTime?: string;
    endTime?: string;
    templateId?: string;
    itemId?: string;
    ruleId?: string;
    cadence?: RecurringCadence;
    weekdays?: number[];
    monthDays?: number[];
    enabled?: boolean;
    items?: Array<{
      targetDay?: string;
      title?: string;
      scheduledTime?: string;
      scheduledEndTime?: string;
    }>;
  };
  const day = body.date || todayKeyKst();

  try {
    if (body.action === "set_routine_checks") {
      if (
        !body.checks ||
        typeof body.checks !== "object" ||
        Array.isArray(body.checks)
      ) {
        return Response.json({ error: "checks_required" }, { status: 400 });
      }
      const entries = Object.entries(body.checks);
      if (entries.length === 0 || entries.length > 30) {
        return Response.json({ error: "invalid_checks" }, { status: 400 });
      }
      const clean: Record<string, boolean> = {};
      for (const [key, value] of entries) {
        if (
          typeof key !== "string" ||
          key.length === 0 ||
          key.length > 64 ||
          typeof value !== "boolean"
        ) {
          return Response.json({ error: "invalid_checks" }, { status: 400 });
        }
        clean[key] = value;
      }
      const log = await setRoutineChecks(viewer.sub, viewer.stage, day, clean);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "add_checklist_template") {
      const label = body.label?.trim() ?? "";
      if (!label) {
        return Response.json({ error: "label_required" }, { status: 400 });
      }
      const log = await addChecklistTemplate(viewer.sub, viewer.stage, day, {
        label,
        taskTitle: body.taskTitle,
        askTime: body.askTime,
        startTime: body.startTime,
        endTime: body.endTime,
      });
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "add_recurring_task") {
      const title = body.title?.trim() ?? "";
      if (!title) {
        return Response.json({ error: "title_required" }, { status: 400 });
      }
      const log = await addRecurringTask(viewer.sub, viewer.stage, day, {
        title,
        cadence: body.cadence,
        weekdays: Array.isArray(body.weekdays) ? body.weekdays : [],
        monthDays: Array.isArray(body.monthDays) ? body.monthDays : [],
        startTime: body.startTime,
        endTime: body.endTime,
      });
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "toggle_recurring_task") {
      if (
        !body.ruleId ||
        !UUID_RE.test(body.ruleId) ||
        typeof body.enabled !== "boolean"
      ) {
        return Response.json({ error: "invalid_recurring_toggle" }, { status: 400 });
      }
      const log = await toggleRecurringTask(
        viewer.sub,
        viewer.stage,
        day,
        body.ruleId,
        body.enabled,
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "delete_recurring_task") {
      if (!body.ruleId || !UUID_RE.test(body.ruleId)) {
        return Response.json({ error: "rule_id_required" }, { status: 400 });
      }
      const log = await deleteRecurringTask(
        viewer.sub,
        viewer.stage,
        day,
        body.ruleId,
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "delete_checklist_template") {
      if (!body.templateId || !UUID_RE.test(body.templateId)) {
        return Response.json({ error: "template_id_required" }, { status: 400 });
      }
      const log = await deleteChecklistTemplate(
        viewer.sub,
        viewer.stage,
        day,
        body.templateId,
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "seed_checklist_templates") {
      const log = await seedChecklistTemplates(viewer.sub, viewer.stage, day);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "reset_checklist_templates") {
      const log = await resetChecklistTemplates(viewer.sub, viewer.stage, day);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "activate_checklist") {
      if (!body.templateId || !UUID_RE.test(body.templateId)) {
        return Response.json({ error: "template_id_required" }, { status: 400 });
      }
      const log = await activateChecklistItem(
        viewer.sub,
        viewer.stage,
        day,
        body.templateId,
      );
      if (!log) return Response.json({ error: "not_found" }, { status: 404 });
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "deactivate_checklist") {
      if (!body.itemId || !UUID_RE.test(body.itemId)) {
        return Response.json({ error: "item_id_required" }, { status: 400 });
      }
      const log = await deactivateChecklistItem(
        viewer.sub,
        viewer.stage,
        day,
        body.itemId,
      );
      if (!log) return Response.json({ error: "not_found" }, { status: 404 });
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "set_work_form") {
      if (!body.workForm) {
        return Response.json({ error: "work_form_required" }, { status: 400 });
      }
      const log = await setWorkForm(
        viewer.sub,
        viewer.stage,
        day,
        body.workForm,
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "clock_in") {
      const log = await clockIn(
        viewer.sub,
        viewer.stage,
        day,
        body.workForm,
        body.leaveSlot ?? null,
        {
          workNote: body.workNote,
          clockInTime: body.clockInTime,
        },
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "clock_out") {
      const current = await getDayLog(viewer.sub, viewer.stage, day);
      if (!current.clockInAt) {
        return Response.json(
          { error: "먼저 출근해주세요." },
          { status: 400 },
        );
      }
      if (!current.clockOutAt) {
        if (body.completeOpen) {
          await completeOpenTasks(viewer.sub, viewer.stage, day);
        } else if (body.rollover) {
          const target =
            body.rolloverTo &&
            /^\d{4}-\d{2}-\d{2}$/.test(body.rolloverTo) &&
            body.rolloverTo > day
              ? body.rolloverTo
              : nextDateKey(day);
          await rolloverOpenTasks(viewer.sub, viewer.stage, day, target);
        }
      }
      const log = await clockOut(viewer.sub, viewer.stage, day);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "reset_clock") {
      const log = await resetClock(viewer.sub, viewer.stage, day);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "add_tasks_batch") {
      if (
        !Array.isArray(body.items) ||
        body.items.length === 0 ||
        body.items.length > 31
      ) {
        return Response.json({ error: "items_required" }, { status: 400 });
      }
      const clean = body.items
        .map((item) => ({
          targetDay:
            typeof item?.targetDay === "string" ? item.targetDay.trim() : "",
          title: typeof item?.title === "string" ? item.title.trim() : "",
          scheduledTime:
            typeof item?.scheduledTime === "string"
              ? item.scheduledTime.trim()
              : "",
          scheduledEndTime:
            typeof item?.scheduledEndTime === "string"
              ? item.scheduledEndTime.trim()
              : "",
        }))
        .filter((item) => item.title.length > 0);
      if (clean.length === 0) {
        return Response.json({ error: "title_required" }, { status: 400 });
      }
      const log = await addTasksBatch(viewer.sub, viewer.stage, day, clean);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "add_task") {
      const title = body.title?.trim() ?? "";
      if (!title) {
        return Response.json({ error: "title_required" }, { status: 400 });
      }
      const log = await addTask(
        viewer.sub,
        viewer.stage,
        day,
        title,
        body.time ?? "",
        {
          category: body.category,
          dueDate: body.dueDate,
          scheduledDate: body.scheduledDate,
          scheduledTime: body.scheduledTime,
          scheduledEndTime: body.scheduledEndTime,
          linkMemo: body.linkMemo,
          labelId: body.labelId,
        },
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "add_learned") {
      const text = (body.learned ?? "").trim();
      if (text.length > 2000) {
        return Response.json(
          { error: "메모는 2000자 이하로 적어 주세요." },
          { status: 400, headers: { "cache-control": "private, no-store" } },
        );
      }
      const limited = await consumeRateLimit(
        `learned:user:${viewer.sub}`,
        30,
        60 * 60_000,
      );
      if (!limited.ok) {
        return Response.json(
          { error: "잠시 뒤에 다시 등록해 주세요." },
          {
            status: 429,
            headers: {
              "cache-control": "private, no-store",
              "retry-after": String(limited.retryAfterSec),
            },
          },
        );
      }
      const log = await addLearned(
        viewer.sub,
        viewer.stage,
        day,
        text,
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "delete_learned") {
      if (!body.learningId) {
        return Response.json({ error: "learning_id_required" }, { status: 400 });
      }
      const log = await deleteLearned(
        viewer.sub,
        viewer.stage,
        body.learningId,
      );
      if (!log) {
        return Response.json({ error: "not_found" }, { status: 404 });
      }
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "sync_work_plan_layout") {
      const form = body.workForm;
      if (!form || typeof form !== "string") {
        return Response.json({ error: "work_form_required" }, { status: 400 });
      }
      await syncWorkPlanLayout(
        viewer.sub,
        viewer.stage,
        day,
        form as WorkForm,
      );
      const log = await getDayLog(viewer.sub, viewer.stage, day);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "skip_plan_meal") {
      const log = await skipPlanMealForDay(viewer.sub, viewer.stage, day);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "restore_plan_meal") {
      const log = await restorePlanMealForDay(viewer.sub, viewer.stage, day);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "plan_run_begin" || body.action === "plan_run_decline") {
      const log = await setPlanRunChoice(
        viewer.sub,
        viewer.stage,
        day,
        body.action === "plan_run_begin" ? "begin" : "decline",
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "reset_plan_layout") {
      const limited = await consumeRateLimit(
        `reset_plan:user:${viewer.sub}`,
        8,
        60 * 60_000,
      );
      if (!limited.ok) {
        return Response.json(
          { error: "잠시 뒤에 다시 시도해 주세요." },
          {
            status: 429,
            headers: {
              "cache-control": "private, no-store",
              "retry-after": String(limited.retryAfterSec),
            },
          },
        );
      }
      const log = await resetManualPlanBlocks(viewer.sub, viewer.stage, day);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    // 하위 호환: 예전 단일 textarea 저장 → 비어 있지 않으면 한 건 추가
    if (body.action === "save_learned") {
      const text = (body.learned ?? "").trim();
      if (!text) {
        return Response.json(await getDayLog(viewer.sub, viewer.stage, day), {
          headers: { "cache-control": "private, no-store" },
        });
      }
      if (text.length > 2000) {
        return Response.json(
          { error: "메모는 2000자 이하로 적어 주세요." },
          { status: 400, headers: { "cache-control": "private, no-store" } },
        );
      }
      const limited = await consumeRateLimit(
        `learned:user:${viewer.sub}`,
        30,
        60 * 60_000,
      );
      if (!limited.ok) {
        return Response.json(
          { error: "잠시 뒤에 다시 등록해 주세요." },
          {
            status: 429,
            headers: {
              "cache-control": "private, no-store",
              "retry-after": String(limited.retryAfterSec),
            },
          },
        );
      }
      const log = await addLearned(viewer.sub, viewer.stage, day, text);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    return Response.json({ error: "unknown_action" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    return Response.json({ error: message }, { status: 400 });
  }
}
