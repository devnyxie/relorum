// Pure filter/sort state for the expenses transactions table - no JSX, so
// it's trivial to unit-test and to share between the URL-sync logic and
// the API client. Mirrors server/expenses/expenses.go's query param
// contract exactly (sortField/sortDir/expensesFilters) - keep the two in
// sync.

export type SortField = "date" | "amount" | "merchant" | "category";
export type SortDir = "asc" | "desc";
export type Direction = "credit" | "debit" | undefined;

export const PAGE_SIZE_OPTIONS = [25, 50, 100, 200] as const;
export type PageSize = (typeof PAGE_SIZE_OPTIONS)[number];

export interface ExpensesFilterState {
  sort: SortField;
  dir: SortDir;
  limit: PageSize;
  categories: string[];
  q: string;
  dateFrom: string; // "" = unset, else "YYYY-MM-DD"
  dateTo: string;
  amountMin: string;
  amountMax: string;
  direction: Direction;
  reported?: boolean;
  accounts: string[]; // bank account ids
  // The Expenses tab: one bank's figures, or null for every bank. A view,
  // not a filter - clearing filters keeps it.
  bank: string | null;
  // The tab of a manual account (cash, a bank Relorum can't reach), which
  // has a balance but no transactions; set instead of bank.
  manual: string | null;
}

// Balance-after is a running total, only coherent in the default
// chronological order - the table hides that column outside this sort,
// matching server/expenses/expenses.go's sortSpecs (which has no
// "balance" entry at all).
export function defaultSortDir(field: SortField): SortDir {
  return field === "merchant" || field === "category" ? "asc" : "desc";
}

export const DEFAULT_FILTERS: ExpensesFilterState = {
  sort: "date",
  dir: "desc",
  limit: 50,
  categories: [],
  q: "",
  dateFrom: "",
  dateTo: "",
  amountMin: "",
  amountMax: "",
  direction: undefined,
  reported: undefined,
  accounts: [],
  bank: null,
  manual: null,
};

// Every filter off; the sort and page size stay.
export function clearFilters(f: ExpensesFilterState): ExpensesFilterState {
  return { ...DEFAULT_FILTERS, sort: f.sort, dir: f.dir, limit: f.limit, bank: f.bank, manual: f.manual };
}

function isPageSize(n: number): n is PageSize {
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(n);
}

export function parseFiltersFromSearchParams(params: URLSearchParams): ExpensesFilterState {
  const sortRaw = params.get("sort");
  const sort: SortField =
    sortRaw === "amount" || sortRaw === "merchant" || sortRaw === "category" ? sortRaw : "date";
  const dirRaw = params.get("dir");
  const dir: SortDir = dirRaw === "asc" || dirRaw === "desc" ? dirRaw : defaultSortDir(sort);
  const limitRaw = Number(params.get("limit"));
  const limit: PageSize = isPageSize(limitRaw) ? limitRaw : DEFAULT_FILTERS.limit;
  const directionRaw = params.get("direction");
  const reportedRaw = params.get("reported");

  return {
    sort,
    dir,
    limit,
    categories: params.getAll("category"),
    q: params.get("q") ?? "",
    dateFrom: params.get("date_from") ?? "",
    dateTo: params.get("date_to") ?? "",
    amountMin: params.get("amount_min") ?? "",
    amountMax: params.get("amount_max") ?? "",
    direction: directionRaw === "credit" || directionRaw === "debit" ? directionRaw : undefined,
    reported: reportedRaw === "true" ? true : reportedRaw === "false" ? false : undefined,
    accounts: params.getAll("account"),
    bank: params.get("bank"),
    manual: params.get("manual"),
  };
}

export function filtersToSearchParams(f: ExpensesFilterState): URLSearchParams {
  const params = new URLSearchParams();
  if (f.sort !== "date") params.set("sort", f.sort);
  if (f.dir !== defaultSortDir(f.sort)) params.set("dir", f.dir);
  if (f.limit !== DEFAULT_FILTERS.limit) params.set("limit", String(f.limit));
  for (const c of f.categories) params.append("category", c);
  if (f.q) params.set("q", f.q);
  if (f.dateFrom) params.set("date_from", f.dateFrom);
  if (f.dateTo) params.set("date_to", f.dateTo);
  if (f.amountMin) params.set("amount_min", f.amountMin);
  if (f.amountMax) params.set("amount_max", f.amountMax);
  if (f.direction) params.set("direction", f.direction);
  if (f.reported !== undefined) params.set("reported", String(f.reported));
  for (const a of f.accounts) params.append("account", a);
  if (f.bank) params.set("bank", f.bank);
  if (f.manual) params.set("manual", f.manual);
  return params;
}

// A stable string key for the "did filters actually change" comparisons
// in use-transactions-page.ts - cheaper than a deep-equal and correct
// since ExpensesFilterState is flat + one string array.
export function filtersKey(f: ExpensesFilterState): string {
  return filtersToSearchParams(f).toString();
}

export function hasActiveFilters(f: ExpensesFilterState): boolean {
  return (
    f.categories.length > 0 ||
    f.q !== "" ||
    f.dateFrom !== "" ||
    f.dateTo !== "" ||
    f.amountMin !== "" ||
    f.amountMax !== "" ||
    f.direction !== undefined ||
    f.reported !== undefined ||
    f.accounts.length > 0
  );
}

function todayISO(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function monthStartISO(monthOffset: number): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + monthOffset);
  return d.toISOString().slice(0, 10);
}

function monthEndISO(monthOffset: number): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + monthOffset + 1);
  d.setDate(0);
  return d.toISOString().slice(0, 10);
}

export const DATE_PRESETS: { label: string; range: () => { dateFrom: string; dateTo: string } }[] = [
  { label: "Last 7 days", range: () => ({ dateFrom: todayISO(-7), dateTo: todayISO() }) },
  { label: "Last 30 days", range: () => ({ dateFrom: todayISO(-30), dateTo: todayISO() }) },
  { label: "This month", range: () => ({ dateFrom: monthStartISO(0), dateTo: todayISO() }) },
  {
    label: "Last month",
    range: () => ({ dateFrom: monthStartISO(-1), dateTo: monthEndISO(-1) }),
  },
];

// One removable chip per active filter, for the "what's applied right
// now" legibility row below the filter controls.
export interface FilterChip {
  key: string;
  label: string;
  clear: (f: ExpensesFilterState) => ExpensesFilterState;
}

export function activeFilterChips(f: ExpensesFilterState, accountLabel: (id: string) => string): FilterChip[] {
  const chips: FilterChip[] = [];
  for (const account of f.accounts) {
    chips.push({
      key: `account:${account}`,
      label: accountLabel(account),
      clear: (state) => ({ ...state, accounts: state.accounts.filter((a) => a !== account) }),
    });
  }
  for (const category of f.categories) {
    chips.push({
      key: `category:${category}`,
      label: category,
      clear: (state) => ({ ...state, categories: state.categories.filter((c) => c !== category) }),
    });
  }
  if (f.q) {
    chips.push({ key: "q", label: `"${f.q}"`, clear: (state) => ({ ...state, q: "" }) });
  }
  if (f.dateFrom || f.dateTo) {
    chips.push({
      key: "date",
      label: f.dateFrom && f.dateTo ? `${f.dateFrom} – ${f.dateTo}` : f.dateFrom || `until ${f.dateTo}`,
      clear: (state) => ({ ...state, dateFrom: "", dateTo: "" }),
    });
  }
  if (f.amountMin || f.amountMax) {
    chips.push({
      key: "amount",
      label:
        f.amountMin && f.amountMax
          ? `${f.amountMin}–${f.amountMax}`
          : f.amountMin
            ? `≥ ${f.amountMin}`
            : `≤ ${f.amountMax}`,
      clear: (state) => ({ ...state, amountMin: "", amountMax: "" }),
    });
  }
  if (f.direction) {
    chips.push({
      key: "direction",
      label: f.direction === "credit" ? "Money in" : "Money out",
      clear: (state) => ({ ...state, direction: undefined }),
    });
  }
  if (f.reported !== undefined) {
    chips.push({
      key: "reported",
      label: f.reported ? "Reported" : "Not reported",
      clear: (state) => ({ ...state, reported: undefined }),
    });
  }
  return chips;
}
