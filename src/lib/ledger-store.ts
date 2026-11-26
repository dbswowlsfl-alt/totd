import { randomUUID } from "node:crypto";
import { sql } from "@/lib/db";
import {
  shiftMonthKey,
  VALID_EXPENSE_CATEGORIES,
  VALID_INCOME_CATEGORIES,
  VALID_PAYMENTS,
  type LedgerCategory,
  type LedgerEntry,
  type LedgerKind,
  type LedgerMonthResponse,
  type LedgerPayment,
  type PhotosResponse,
  type PlacesResponse,
  type RestaurantSummary,
} from "@/lib/ledger-types";
import { todayKeyKst } from "@/lib/time";

type LedgerRow = {
  id: string;
  entry_date: string | Date;
  kind: string;
  category: string;
  payment: string;
  amount: number | string;
  title: string;
  place: string;
  rating: number | null;
  review: string;
  photo_url?: string | null;
  created_at: string | Date;
};

type BudgetRow = {
  month_key: string;
  monthly_limit: number | string;
};

function toDateKey(value: string | Date): string {
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function mapEntry(row: LedgerRow): LedgerEntry {
  const kind: LedgerKind = row.kind === "income" ? "income" : "expense";
  const category = (
    kind === "income"
      ? VALID_INCOME_CATEGORIES.has(row.category)
        ? row.category
        : "income_etc"
      : VALID_EXPENSE_CATEGORIES.has(row.category)
        ? row.category
        : "etc"
  ) as LedgerCategory;
  const payment = (
    VALID_PAYMENTS.has(row.payment) ? row.payment : "card"
  ) as LedgerPayment;
  return {
    id: row.id,
    entryDate: toDateKey(row.entry_date),
    kind,
    category,
    payment,
    amount: Number(row.amount) || 0,
    title: row.title,
    place: row.place ?? "",
    rating:
      row.rating !== null && row.rating !== undefined
        ? Math.min(5, Math.max(1, Number(row.rating)))
        : null,
    review: row.review ?? "",
    photoUrl: row.photo_url ?? "",
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.getTime()
        : new Date(row.created_at).getTime(),
  };
}

function monthBounds(monthKey: string): { from: string; nextFrom: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  const today = todayKeyKst();
  const year = m ? Number(m[1]) : Number(today.slice(0, 4));
  const month = m ? Number(m[2]) : Number(today.slice(5, 7));
  const clampedMonth = Math.min(12, Math.max(1, month));
  const from = `${year}-${String(clampedMonth).padStart(2, "0")}-01`;
  const nextYear = clampedMonth === 12 ? year + 1 : year;
  const nextMonth = clampedMonth === 12 ? 1 : clampedMonth + 1;
  const nextFrom = `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`;
  return { from, nextFrom };
}

function addDaysKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export async function listLedgerMonth(
  ownerSub: string,
  stage: string,
  monthKey: string,
): Promise<LedgerMonthResponse> {
  const { from, nextFrom } = monthBounds(monthKey);
  const safeMonthKey = from.slice(0, 7);
  const prevBounds = monthBounds(shiftMonthKey(safeMonthKey, -1));
  const today = todayKeyKst();

  const [rows, budgetRows, todayRows, prevRows] = await Promise.all([
    sql<LedgerRow>(
      `select id, entry_date::text, kind, category, payment, amount,
              title, place, rating, review, photo_url, created_at
       from ledger_entries
       where owner_sub = $1 and stage = $2
         and entry_date >= $3::date and entry_date < $4::date
       order by entry_date desc, created_at desc`,
      [ownerSub, stage, from, nextFrom],
    ),
    sql<BudgetRow>(
      `select month_key, monthly_limit
       from ledger_budgets
       where owner_sub = $1 and stage = $2
         and month_key in ($3, 'default')`,
      [ownerSub, stage, safeMonthKey],
    ),
    sql<{ kind: string; total: number | string }>(
      `select kind, coalesce(sum(amount), 0)::bigint as total
       from ledger_entries
       where owner_sub = $1 and stage = $2 and entry_date = $3::date
       group by kind`,
      [ownerSub, stage, today],
    ),
    sql<{ kind: string; total: number | string }>(
      `select kind, coalesce(sum(amount), 0)::bigint as total
       from ledger_entries
       where owner_sub = $1 and stage = $2
         and entry_date >= $3::date and entry_date < $4::date
       group by kind`,
      [ownerSub, stage, prevBounds.from, prevBounds.nextFrom],
    ),
  ]);

  const entries = rows.map(mapEntry);
  let totalExpense = 0;
  let totalIncome = 0;
  const byCategory: Record<string, number> = {};

  for (const e of entries) {
    if (e.kind === "income") {
      totalIncome += e.amount;
    } else {
      totalExpense += e.amount;
      byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount;
    }
  }

  let todayExpense = 0;
  let todayIncome = 0;
  for (const row of todayRows) {
    if (row.kind === "income") todayIncome = Number(row.total) || 0;
    else todayExpense = Number(row.total) || 0;
  }

  let prevMonthExpense = 0;
  let prevMonthIncome = 0;
  for (const row of prevRows) {
    if (row.kind === "income") prevMonthIncome = Number(row.total) || 0;
    else prevMonthExpense = Number(row.total) || 0;
  }

  const exactBudget = budgetRows.find((b) => b.month_key === safeMonthKey);
  const defaultBudget = budgetRows.find((b) => b.month_key === "default");
  const monthlyLimit = Number(
    exactBudget?.monthly_limit ?? defaultBudget?.monthly_limit ?? 0,
  );

  return {
    entries,
    summary: {
      monthKey: safeMonthKey,
      totalExpense,
      totalIncome,
      prevMonthExpense,
      prevMonthIncome,
      net: totalIncome - totalExpense,
      todayExpense,
      todayIncome,
      monthlyLimit,
      byCategory,
    },
  };
}

export async function listLedgerAll(
  ownerSub: string,
  stage: string,
  monthKey?: string,
): Promise<LedgerEntry[]> {
  if (monthKey && /^\d{4}-\d{2}$/.test(monthKey)) {
    const { from, nextFrom } = monthBounds(monthKey);
    const rows = await sql<LedgerRow>(
      `select id, entry_date::text, kind, category, payment, amount,
              title, place, rating, review, created_at
       from ledger_entries
       where owner_sub = $1 and stage = $2
         and entry_date >= $3::date and entry_date < $4::date
       order by entry_date desc, created_at desc`,
      [ownerSub, stage, from, nextFrom],
    );
    return rows.map(mapEntry);
  }
  const rows = await sql<LedgerRow>(
    `select id, entry_date::text, kind, category, payment, amount,
            title, place, rating, review, created_at
     from ledger_entries
     where owner_sub = $1 and stage = $2
     order by entry_date desc, created_at desc
     limit 5000`,
    [ownerSub, stage],
  );
  return rows.map(mapEntry);
}

export type LedgerEntryInput = {
  entryDate: string;
  kind: LedgerKind;
  category: LedgerCategory;
  payment: LedgerPayment;
  amount: number;
  title: string;
  place?: string;
  rating?: number | null;
  review?: string;
  photoUrl?: string;
};

export async function addLedgerEntry(
  ownerSub: string,
  stage: string,
  input: LedgerEntryInput,
): Promise<LedgerEntry> {
  const id = randomUUID();
  const rows = await sql<LedgerRow>(
    `insert into ledger_entries
      (id, owner_sub, stage, entry_date, kind, category, payment, amount, title, place, rating, review, photo_url)
     values ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     returning id, entry_date::text, kind, category, payment, amount,
               title, place, rating, review, photo_url, created_at`,
    [
      id,
      ownerSub,
      stage,
      input.entryDate,
      input.kind,
      input.category,
      input.payment,
      input.amount,
      input.title,
      input.place ?? "",
      input.rating ?? null,
      input.review ?? "",
      input.photoUrl ?? "",
    ],
  );
  return mapEntry(rows[0]!);
}

export async function updateLedgerEntry(
  ownerSub: string,
  stage: string,
  id: string,
  input: LedgerEntryInput,
): Promise<LedgerEntry | null> {
  const rows = await sql<LedgerRow>(
    `update ledger_entries
     set entry_date = $4::date,
         kind = $5,
         category = $6,
         payment = $7,
         amount = $8,
         title = $9,
         place = $10,
         rating = $11,
         review = $12,
         photo_url = $13
     where owner_sub = $1 and stage = $2 and id = $3
     returning id, entry_date::text, kind, category, payment, amount,
               title, place, rating, review, photo_url, created_at`,
    [
      ownerSub,
      stage,
      id,
      input.entryDate,
      input.kind,
      input.category,
      input.payment,
      input.amount,
      input.title,
      input.place ?? "",
      input.rating ?? null,
      input.review ?? "",
      input.photoUrl ?? "",
    ],
  );
  return rows[0] ? mapEntry(rows[0]) : null;
}

export async function deleteLedgerEntry(
  ownerSub: string,
  stage: string,
  id: string,
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `delete from ledger_entries
     where owner_sub = $1 and stage = $2 and id = $3
     returning id`,
    [ownerSub, stage, id],
  );
  return rows.length > 0;
}

export async function setLedgerBudget(
  ownerSub: string,
  stage: string,
  monthKey: string,
  monthlyLimit: number,
): Promise<number> {
  const key = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : "default";
  await sql(
    `insert into ledger_budgets (owner_sub, stage, month_key, monthly_limit, updated_at)
     values ($1, $2, $3, $4, now())
     on conflict (owner_sub, stage, month_key)
     do update set monthly_limit = excluded.monthly_limit, updated_at = now()`,
    [ownerSub, stage, key, monthlyLimit],
  );
  // 기본 예산도 함께 갱신해 다음 달에도 이어서 적용되도록 함
  if (key !== "default") {
    await sql(
      `insert into ledger_budgets (owner_sub, stage, month_key, monthly_limit, updated_at)
       values ($1, $2, 'default', $3, now())
       on conflict (owner_sub, stage, month_key)
       do update set monthly_limit = excluded.monthly_limit, updated_at = now()`,
      [ownerSub, stage, monthlyLimit],
    );
  }
  return monthlyLimit;
}

export async function listRestaurantReviews(
  ownerSub: string,
  stage: string,
): Promise<PlacesResponse> {
  const rows = await sql<LedgerRow>(
    `select id, entry_date::text, kind, category, payment, amount,
            title, place, rating, review, photo_url, created_at
     from ledger_entries
     where owner_sub = $1 and stage = $2
       and kind = 'expense'
       and (place <> '' or category in ('lunch', 'food', 'cafe'))
     order by entry_date desc, created_at desc
     limit 1000`,
    [ownerSub, stage],
  );

  const entries = rows.map(mapEntry);
  const cutoff = addDaysKey(todayKeyKst(), -5);
  const recentPlacesSet = new Set<string>();
  const recentTitlesSet = new Set<string>();

  const grouped = new Map<
    string,
    {
      displayName: string;
      visitCount: number;
      ratingSum: number;
      ratedCount: number;
      priceSum: number;
      lastVisit: string;
      lastMenu: string;
      latestPhoto: string;
      reviews: RestaurantSummary["reviews"];
    }
  >();

  for (const e of entries) {
    if (e.entryDate >= cutoff) {
      if (e.place.trim()) recentPlacesSet.add(e.place.trim().toLowerCase());
      if (e.title.trim()) recentTitlesSet.add(e.title.trim().toLowerCase());
    }
    const rawPlace = e.place.trim();
    if (!rawPlace) continue;
    const key = rawPlace.toLowerCase();
    let bucket = grouped.get(key);
    if (!bucket) {
      bucket = {
        displayName: rawPlace,
        visitCount: 0,
        ratingSum: 0,
        ratedCount: 0,
        priceSum: 0,
        lastVisit: e.entryDate,
        lastMenu: e.title,
        latestPhoto: e.photoUrl,
        reviews: [],
      };
      grouped.set(key, bucket);
    }
    if (!bucket.latestPhoto && e.photoUrl) {
      bucket.latestPhoto = e.photoUrl;
    }
    bucket.visitCount += 1;
    bucket.priceSum += e.amount;
    if (e.rating !== null) {
      bucket.ratingSum += e.rating;
      bucket.ratedCount += 1;
    }
    bucket.reviews.push({
      id: e.id,
      entryDate: e.entryDate,
      title: e.title,
      amount: e.amount,
      rating: e.rating,
      review: e.review,
      photoUrl: e.photoUrl,
      category: e.category,
    });
  }

  const places: RestaurantSummary[] = Array.from(grouped.values()).map((b) => ({
    place: b.displayName,
    visitCount: b.visitCount,
    ratedCount: b.ratedCount,
    avgRating:
      b.ratedCount > 0
        ? Math.round((b.ratingSum / b.ratedCount) * 10) / 10
        : null,
    avgPrice: Math.round(b.priceSum / b.visitCount),
    lastVisit: b.lastVisit,
    lastMenu: b.lastMenu,
    latestPhoto: b.latestPhoto,
    reviews: b.reviews,
  }));

  return {
    places,
    recentPlaces: Array.from(recentPlacesSet),
    recentTitles: Array.from(recentTitlesSet),
  };
}

export async function listLedgerPhotos(
  ownerSub: string,
  stage: string,
): Promise<PhotosResponse> {
  const rows = await sql<LedgerRow>(
    `select id, entry_date::text, kind, category, payment, amount,
            title, place, rating, review, photo_url, created_at
     from ledger_entries
     where owner_sub = $1 and stage = $2
       and photo_url <> ''
     order by entry_date desc, created_at desc
     limit 300`,
    [ownerSub, stage],
  );
  return { photos: rows.map(mapEntry) };
}
