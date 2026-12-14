import { requireViewer } from "@/lib/api-auth";
import { consumeRateLimit } from "@/lib/auth-rate-limit";
import {
  addLedgerEntry,
  deleteLedgerEntry,
  listLedgerMonth,
  listLedgerPhotos,
  listRestaurantReviews,
  setLedgerBudget,
  updateLedgerEntry,
  type LedgerEntryInput,
} from "@/lib/ledger-store";
import {
  VALID_EXPENSE_CATEGORIES,
  VALID_INCOME_CATEGORIES,
  VALID_PAYMENTS,
  type LedgerCategory,
  type LedgerKind,
  type LedgerPayment,
} from "@/lib/ledger-types";
import { todayKeyKst } from "@/lib/time";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

function parseEntryInput(raw: Record<string, unknown>): {
  ok: true;
  data: LedgerEntryInput;
} | {
  ok: false;
  error: string;
} {
  const kind: LedgerKind = raw.kind === "income" ? "income" : "expense";
  const rawDate =
    typeof raw.entryDate === "string" ? raw.entryDate.trim() : todayKeyKst();
  if (!DATE_RE.test(rawDate)) {
    return { ok: false, error: "날짜 형식이 올바르지 않아요." };
  }

  const rawCategory = typeof raw.category === "string" ? raw.category.trim() : "";
  const validCat =
    kind === "income"
      ? VALID_INCOME_CATEGORIES.has(rawCategory)
      : VALID_EXPENSE_CATEGORIES.has(rawCategory);
  if (!validCat) {
    return { ok: false, error: "카테고리를 선택해 주세요." };
  }

  const rawPayment = typeof raw.payment === "string" ? raw.payment.trim() : "card";
  const payment: LedgerPayment = VALID_PAYMENTS.has(rawPayment)
    ? (rawPayment as LedgerPayment)
    : "card";

  const amount = Math.round(Number(raw.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
    return { ok: false, error: "금액은 1원 이상으로 입력해 주세요." };
  }

  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title || title.length > 80) {
    return { ok: false, error: "항목(메뉴)을 1~80자로 입력해 주세요." };
  }

  const place =
    typeof raw.place === "string" ? raw.place.trim().slice(0, 60) : "";

  let rating: number | null = null;
  if (raw.rating !== null && raw.rating !== undefined && raw.rating !== "") {
    const r = Math.round(Number(raw.rating));
    if (!Number.isFinite(r) || r < 1 || r > 5) {
      return { ok: false, error: "별점은 1~5 사이여야 해요." };
    }
    rating = r;
  }

  const review =
    typeof raw.review === "string" ? raw.review.trim().slice(0, 300) : "";

  let photoUrl = "";
  if (typeof raw.photoUrl === "string" && raw.photoUrl.trim()) {
    const candidate = raw.photoUrl.trim();
    if (
      candidate.length > 400_000 ||
      !/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(candidate)
    ) {
      return {
        ok: false,
        error: "사진 형식이 올바르지 않거나 용량이 너무 커요.",
      };
    }
    photoUrl = candidate;
  }

  return {
    ok: true,
    data: {
      entryDate: rawDate,
      kind,
      category: rawCategory as LedgerCategory,
      payment,
      amount,
      title,
      place,
      rating,
      review,
      photoUrl,
    },
  };
}

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const view = url.searchParams.get("view");
  if (view === "places") {
    const data = await listRestaurantReviews(viewer.sub, viewer.stage);
    return Response.json(data, {
      headers: { "cache-control": "private, no-store" },
    });
  }
  if (view === "photos") {
    const data = await listLedgerPhotos(viewer.sub, viewer.stage);
    return Response.json(data, {
      headers: { "cache-control": "private, no-store" },
    });
  }

  const rawMonth = url.searchParams.get("month") || todayKeyKst().slice(0, 7);
  const monthKey = MONTH_RE.test(rawMonth)
    ? rawMonth
    : todayKeyKst().slice(0, 7);
  const data = await listLedgerMonth(viewer.sub, viewer.stage, monthKey);
  return Response.json(data, {
    headers: { "cache-control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json()) as Record<string, unknown>;
  const action = typeof body.action === "string" ? body.action : "";

  try {
    if (action === "add") {
      const parsed = parseEntryInput(body);
      if (!parsed.ok) {
        return Response.json({ error: parsed.error }, { status: 400 });
      }
      if (parsed.data.photoUrl) {
        const photoLimit = await consumeRateLimit(
          `ledger:photo:d:${viewer.sub}`,
          20,
          24 * 60 * 60_000,
        );
        if (!photoLimit.ok) {
          return Response.json(
            {
              error: `식사 사진 등록은 하루 20장까지예요. 내일 다시 시도해 주세요.`,
            },
            {
              status: 429,
              headers: {
                "cache-control": "private, no-store",
                "retry-after": String(photoLimit.retryAfterSec),
              },
            },
          );
        }
      }
      const entry = await addLedgerEntry(viewer.sub, viewer.stage, parsed.data);
      const monthKey =
        typeof body.month === "string" && MONTH_RE.test(body.month)
          ? body.month
          : entry.entryDate.slice(0, 7);
      const data = await listLedgerMonth(viewer.sub, viewer.stage, monthKey);
      return Response.json(
        { entry, ...data },
        { headers: { "cache-control": "private, no-store" } },
      );
    }

    if (action === "update") {
      const id = typeof body.id === "string" ? body.id.trim() : "";
      if (!id) {
        return Response.json({ error: "id_required" }, { status: 400 });
      }
      const parsed = parseEntryInput(body);
      if (!parsed.ok) {
        return Response.json({ error: parsed.error }, { status: 400 });
      }
      const entry = await updateLedgerEntry(
        viewer.sub,
        viewer.stage,
        id,
        parsed.data,
      );
      if (!entry) {
        return Response.json({ error: "내역을 찾지 못했어요." }, { status: 404 });
      }
      const monthKey =
        typeof body.month === "string" && MONTH_RE.test(body.month)
          ? body.month
          : entry.entryDate.slice(0, 7);
      const data = await listLedgerMonth(viewer.sub, viewer.stage, monthKey);
      return Response.json(
        { entry, ...data },
        { headers: { "cache-control": "private, no-store" } },
      );
    }

    if (action === "delete") {
      const id = typeof body.id === "string" ? body.id.trim() : "";
      if (!id) {
        return Response.json({ error: "id_required" }, { status: 400 });
      }
      const ok = await deleteLedgerEntry(viewer.sub, viewer.stage, id);
      if (!ok) {
        return Response.json({ error: "내역을 찾지 못했어요." }, { status: 404 });
      }
      const monthKey =
        typeof body.month === "string" && MONTH_RE.test(body.month)
          ? body.month
          : todayKeyKst().slice(0, 7);
      const data = await listLedgerMonth(viewer.sub, viewer.stage, monthKey);
      return Response.json(data, {
        headers: { "cache-control": "private, no-store" },
      });
    }

    if (action === "set_budget") {
      const monthKey =
        typeof body.month === "string" && MONTH_RE.test(body.month)
          ? body.month
          : todayKeyKst().slice(0, 7);
      const limit = Math.round(Number(body.monthlyLimit));
      if (!Number.isFinite(limit) || limit < 0 || limit > 1_000_000_000) {
        return Response.json(
          { error: "예산은 0원 이상 숫자로 입력해 주세요." },
          { status: 400 },
        );
      }
      await setLedgerBudget(viewer.sub, viewer.stage, monthKey, limit);
      const data = await listLedgerMonth(viewer.sub, viewer.stage, monthKey);
      return Response.json(data, {
        headers: { "cache-control": "private, no-store" },
      });
    }

    return Response.json({ error: "unknown_action" }, { status: 400 });
  } catch (error) {
    console.error("POST /api/ledger failed:", error);
    return Response.json(
      { error: "가계부 저장에 실패했어요." },
      { status: 500 },
    );
  }
}
