import { DEFAULT_FILTERS, type Filters } from "./filter.js";
import { DEFAULT_SORT, type FeedSort, type SortColumn } from "./sort.js";

/** Feed UI state, owned by App so it survives opening a ride. */
export interface FeedUiState {
  selectedId?: number;
  /** Fallback when the selected ride disappears. */
  selectedIndex: number;
  /** Index of the first visible row. */
  offset: number;
  search: string;
  searchOpen: boolean;
  filters: Filters;
  panelOpen: boolean;
  sort: FeedSort;
  /** Header column that `s` sorts by; may be dropped from the layout (see `effectiveCursor`). */
  cursor: SortColumn;
  /** Weeks the side panel's chart is panned back from the range's right end. */
  chartOffset: number;
  sortMenuOpen: boolean;
}

export const INITIAL_FEED_STATE: FeedUiState = {
  selectedIndex: 0,
  offset: 0,
  search: "",
  searchOpen: false,
  filters: DEFAULT_FILTERS,
  panelOpen: false,
  sort: DEFAULT_SORT,
  cursor: "date",
  chartOffset: 0,
  sortMenuOpen: false,
};

/**
 * A new sort, keeping `selectedId` selected. The chart returns to the right end
 * unless the new sort is by date (where the selection keeps it in place).
 */
export function withSort(s: FeedUiState, sort: FeedSort, selectedId: number | undefined): FeedUiState {
  return { ...s, sort, selectedId: selectedId ?? s.selectedId, chartOffset: sort.column === "date" ? s.chartOffset : 0 };
}

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/** The selected row index for the current list. */
export function resolveIndex(state: FeedUiState, ids: readonly number[]): number {
  if (ids.length === 0) return 0;
  const byId = state.selectedId === undefined ? -1 : ids.indexOf(state.selectedId);
  return byId >= 0 ? byId : clamp(state.selectedIndex, 0, ids.length - 1);
}

/** Scroll offset that keeps `index` within a window of `height` rows. */
export function resolveOffset(offset: number, index: number, height: number, length: number): number {
  let o = clamp(offset, 0, Math.max(0, length - height));
  if (index < o) o = index;
  if (index >= o + height) o = index - height + 1;
  return Math.max(0, o);
}
