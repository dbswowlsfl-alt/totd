import { requireViewer } from "@/lib/api-auth";
import { listLedgerAll, listRestaurantReviews } from "@/lib/ledger-store";
import { CATEGORY_LABEL, PAYMENT_LABEL } from "@/lib/ledger-types";
import { todayKeyKst } from "@/lib/time";
import { buildXlsxWorkbook } from "@/lib/xlsx-writer";

const MONTH_RE = /^\d{4}-\d{2}$/;

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const scope = url.searchParams.get("scope");
  const rawMonth = url.searchParams.get("month") || todayKeyKst().slice(0, 7);
  const monthFilter =
    scope === "all" ? undefined : MONTH_RE.test(rawMonth) ? rawMonth : todayKeyKst().slice(0, 7);

  const [entries, placesData] = await Promise.all([
    listLedgerAll(viewer.sub, viewer.stage, monthFilter),
    listRestaurantReviews(viewer.sub, viewer.stage),
  ]);

  let totalExpense = 0;
  let totalIncome = 0;
  const catStats = new Map<string, { count: number; total: number }>();

  const detailRows: (string | number | null | { type: "number"; value: number; style?: number })[][] = [
    ["날짜", "구분", "카테고리", "결제수단", "항목 / 메뉴", "식당 / 장소", "금액(원)", "별점", "리뷰 / 메모"],
  ];

  for (const e of entries) {
    const signedAmount = e.kind === "income" ? e.amount : -e.amount;
    if (e.kind === "income") {
      totalIncome += e.amount;
    } else {
      totalExpense += e.amount;
      const cur = catStats.get(e.category) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += e.amount;
      catStats.set(e.category, cur);
    }
    detailRows.push([
      e.entryDate,
      e.kind === "income" ? "수입" : "지출",
      CATEGORY_LABEL[e.category] ?? e.category,
      PAYMENT_LABEL[e.payment] ?? e.payment,
      e.title,
      e.place || "",
      signedAmount,
      e.rating ? `${"★".repeat(e.rating)} (${e.rating})` : "",
      e.review || "",
    ]);
  }

  detailRows.push([]);
  detailRows.push(["요약", "총 수입", "", "", "", "", totalIncome, "", ""]);
  detailRows.push(["요약", "총 지출", "", "", "", "", -totalExpense, "", ""]);
  detailRows.push(["요약", "순수익(수입-지출)", "", "", "", "", totalIncome - totalExpense, "", ""]);

  const summaryRows: (string | number | null)[][] = [
    ["카테고리 (지출)", "건수", "합계(원)", "비중(%)"],
  ];
  const sortedCats = Array.from(catStats.entries()).sort(
    (a, b) => b[1].total - a[1].total,
  );
  for (const [cat, stat] of sortedCats) {
    const pct =
      totalExpense > 0
        ? Math.round((stat.total / totalExpense) * 1000) / 10
        : 0;
    summaryRows.push([
      CATEGORY_LABEL[cat as keyof typeof CATEGORY_LABEL] ?? cat,
      stat.count,
      stat.total,
      `${pct}%`,
    ]);
  }

  const placeRows: (string | number | null | { type: "number"; value: number; style?: number })[][] = [
    ["식당 / 장소", "방문 횟수", "평균 별점", "평균 금액(원)", "최근 방문일", "최근 메뉴", "최근 리뷰"],
  ];
  const sortedPlaces = [...placesData.places].sort(
    (a, b) =>
      (b.avgRating ?? 0) - (a.avgRating ?? 0) || b.visitCount - a.visitCount,
  );
  for (const p of sortedPlaces) {
    const latestReview = p.reviews.find((r) => r.review.trim())?.review ?? "";
    placeRows.push([
      p.place,
      p.visitCount,
      p.avgRating !== null ? { type: "number", value: p.avgRating, style: 3 } : "",
      p.avgPrice,
      p.lastVisit,
      p.lastMenu,
      latestReview,
    ]);
  }

  const workbook = buildXlsxWorkbook([
    {
      name: "가계부 내역",
      columns: [13, 8, 12, 11, 22, 18, 14, 12, 30],
      rows: detailRows,
    },
    {
      name: "카테고리 요약",
      columns: [16, 10, 15, 11],
      rows: summaryRows,
    },
    {
      name: "식당 리뷰",
      columns: [20, 11, 11, 14, 13, 20, 32],
      rows: placeRows,
    },
  ]);

  const fileTag = monthFilter ?? "all";
  const filename = `totd-ledger-${fileTag}.xlsx`;

  return new Response(new Uint8Array(workbook), {
    status: 200,
    headers: {
      "content-type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
    },
  });
}
