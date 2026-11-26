export type LedgerKind = "expense" | "income";

export type LedgerExpenseCategory =
  | "lunch"
  | "food"
  | "cafe"
  | "transport"
  | "shopping"
  | "living"
  | "health"
  | "culture"
  | "etc";

export type LedgerIncomeCategory = "salary" | "bonus" | "side" | "income_etc";

export type LedgerCategory = LedgerExpenseCategory | LedgerIncomeCategory;

export type LedgerPayment = "card" | "pay" | "transfer" | "cash";

export type LedgerEntry = {
  id: string;
  entryDate: string; // YYYY-MM-DD
  kind: LedgerKind;
  category: LedgerCategory;
  payment: LedgerPayment;
  amount: number;
  title: string;
  place: string;
  rating: number | null;
  review: string;
  photoUrl: string;
  createdAt: number;
};

export type LedgerMonthSummary = {
  monthKey: string; // YYYY-MM
  totalExpense: number;
  totalIncome: number;
  prevMonthExpense: number;
  prevMonthIncome: number;
  net: number;
  todayExpense: number;
  todayIncome: number;
  monthlyLimit: number;
  byCategory: Record<string, number>;
};

export type LedgerMonthResponse = {
  entries: LedgerEntry[];
  summary: LedgerMonthSummary;
};

export type RestaurantReviewItem = {
  id: string;
  entryDate: string;
  title: string;
  amount: number;
  rating: number | null;
  review: string;
  photoUrl: string;
  category: LedgerCategory;
};

export type RestaurantSummary = {
  place: string;
  visitCount: number;
  ratedCount: number;
  avgRating: number | null;
  avgPrice: number;
  lastVisit: string;
  lastMenu: string;
  latestPhoto: string;
  reviews: RestaurantReviewItem[];
};

export type PlacesResponse = {
  places: RestaurantSummary[];
  recentPlaces: string[];
  recentTitles: string[];
};

export type PhotosResponse = {
  photos: LedgerEntry[];
};

export const EXPENSE_CATEGORIES: {
  id: LedgerExpenseCategory;
  label: string;
  supportsPlace?: boolean;
}[] = [
  { id: "lunch", label: "점심", supportsPlace: true },
  { id: "food", label: "식비", supportsPlace: true },
  { id: "cafe", label: "카페·간식", supportsPlace: true },
  { id: "transport", label: "교통" },
  { id: "shopping", label: "쇼핑" },
  { id: "living", label: "생활·주거" },
  { id: "health", label: "의료·건강" },
  { id: "culture", label: "문화·여가" },
  { id: "etc", label: "기타" },
];

export const INCOME_CATEGORIES: {
  id: LedgerIncomeCategory;
  label: string;
}[] = [
  { id: "salary", label: "급여" },
  { id: "bonus", label: "상여·수당" },
  { id: "side", label: "부수입" },
  { id: "income_etc", label: "기타수입" },
];

export const PAYMENT_OPTIONS: { id: LedgerPayment; label: string }[] = [
  { id: "card", label: "카드" },
  { id: "pay", label: "간편결제" },
  { id: "transfer", label: "계좌이체" },
  { id: "cash", label: "현금" },
];

export const CATEGORY_LABEL: Record<LedgerCategory, string> = {
  lunch: "점심",
  food: "식비",
  cafe: "카페·간식",
  transport: "교통",
  shopping: "쇼핑",
  living: "생활·주거",
  health: "의료·건강",
  culture: "문화·여가",
  etc: "기타",
  salary: "급여",
  bonus: "상여·수당",
  side: "부수입",
  income_etc: "기타수입",
};

export const PAYMENT_LABEL: Record<LedgerPayment, string> = {
  card: "카드",
  pay: "간편결제",
  transfer: "계좌이체",
  cash: "현금",
};

export const VALID_EXPENSE_CATEGORIES = new Set<string>(
  EXPENSE_CATEGORIES.map((c) => c.id),
);
export const VALID_INCOME_CATEGORIES = new Set<string>(
  INCOME_CATEGORIES.map((c) => c.id),
);
export const VALID_PAYMENTS = new Set<string>(
  PAYMENT_OPTIONS.map((p) => p.id),
);

export const DEFAULT_ROULETTE_MENUS: string[] = [
  "김치찌개",
  "제육볶음",
  "돈까스",
  "순대국밥",
  "초밥",
  "쌀국수",
  "라멘",
  "파스타",
  "비빔밥",
  "냉면",
  "칼국수",
  "떡볶이·분식",
  "짜장면·짬뽕",
  "햄버거",
  "샐러드·포케",
  "샤브샤브",
];

export function formatKrw(amount: number): string {
  return `${Math.round(amount).toLocaleString("ko-KR")}원`;
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}
