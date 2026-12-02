import { Box, Text, useInput } from "ink";
import { useCallback, useMemo } from "react";
import { FilterPanel } from "../components/FilterPanel.js";
import { FRAME, Frame } from "../components/Frame.js";
import type { KeyHelp } from "../components/HelpOverlay.js";
import { SearchBar } from "../components/SearchBar.js";
import { WeeklySparkline } from "../components/Sparkline.js";
import { MARKER_WIDTH, Table } from "../components/Table.js";
import { WeeklyChart } from "../components/WeeklyChart.js";
import type { Units } from "../config.js";
import type { CachedGear, FeedRide } from "../db/repo.js";
import { COLUMNS, type Layout as ColumnLayout, effectiveCursor, layoutColumns, sortableColumns } from "../feed/columns.js";
import { applyFilters, describeFilters, isFiltered } from "../feed/filter.js";
import { feedLayout, flatLayout } from "../feed/layout.js";
import { isDefaultSort, nextSort, sortRides } from "../feed/sort.js";
import { type FeedUiState, resolveIndex, resolveOffset } from "../feed/state.js";
import { weeklyDistance } from "../feed/weekly.js";
import { grouped } from "../format.js";
import type { SyncState } from "../sync/engine.js";

export const FEED_KEYS: KeyHelp = [
  ["j / ↓", "next ride"],
  ["k / ↑", "previous ride"],
  ["g / G", "first / last ride"],
  ["PgDn / PgUp", "one screen down / up"],
  ["← / →", "choose column"],
  ["s", "sort by column / reverse"],
  ["Enter", "open ride"],
  ["F", "fitness, fatigue and form"],
  ["/", "search by name"],
  ["f", "filters"],
  ["Esc", "clear search"],
];

export function Feed(props: {
  rides: readonly FeedRide[];
  gear: readonly CachedGear[];
  units: Units;
  now: Date;
  size: { columns: number; rows: number };
  sync: SyncState;
  backfillComplete: boolean;
  state: FeedUiState;
  setState: (update: (s: FeedUiState) => FeedUiState) => void;
  onOpen: (id: number) => void;
  /** Open the Fitness screen (`F`). */
  onFitness?: () => void;
  /** False while help is open or another screen is on top. */
  isActive: boolean;
}) {
  const { state, setState, units, now } = props;
  const knownGear = useMemo(() => new Set(props.gear.map((g) => g.id)), [props.gear]);
  const bikeName = (id: string) => props.gear.find((g) => g.id === id)?.name ?? id;

  const visible = useMemo(
    () => sortRides(applyFilters(props.rides, state.filters, state.search, { now, units, knownGear }), state.sort),
    // `now` is left out on purpose: it changes every render, and date presets only need day precision
    [props.rides, state.filters, state.search, state.sort, units, knownGear],
  );
  const totals = useMemo(() => weeklyDistance(props.rides, now), [props.rides]); // `now`: see above
  const ids = useMemo(() => visible.map((r) => r.id), [visible]);

  const width = props.size.columns - 2; /* padding */
  const filtered = isFiltered(state.filters);
  const isSortHidden = (l: ColumnLayout) => !isDefaultSort(state.sort) && !l.columns.some((c) => c.id === state.sort.column);
  const extrasFor = (l: ColumnLayout) => (state.search !== "" || filtered || isSortHidden(l) ? 1 : 0) + (state.searchOpen ? 1 : 0);

  // The summary line depends on which columns fit, and the width depends on
  // whether the table is framed: lay out framed first, and again unframed for the flat step.
  let layout = layoutColumns(width - FRAME - MARKER_WIDTH);
  let feed = feedLayout(props.size.rows, extrasFor(layout));
  if (feed.step === "flat") {
    layout = layoutColumns(width - MARKER_WIDTH);
    feed = flatLayout(props.size.rows, extrasFor(layout));
  }
  const framed = feed.step !== "flat";
  const cursor = effectiveCursor(state.cursor, layout);
  const sortHidden = isSortHidden(layout);
  const summaryLine = state.search !== "" || filtered || sortHidden;
  const height = feed.tableRows;

  const index = resolveIndex(state, ids);
  const offset = resolveOffset(state.offset, index, height, ids.length);

  const moveTo = (i: number) => {
    if (ids.length === 0) return;
    const next = Math.min(Math.max(i, 0), ids.length - 1);
    setState((s) => ({ ...s, selectedId: ids[next], selectedIndex: next, offset: resolveOffset(offset, next, height, ids.length) }));
  };

  const moveCursor = (delta: number) => {
    const cols = sortableColumns(layout);
    const next = cols[Math.min(Math.max(cols.indexOf(cursor) + delta, 0), cols.length - 1)]!;
    setState((s) => ({ ...s, cursor: next }));
  };

  useInput(
    (input, key) => {
      if (input === "j" || key.downArrow) moveTo(index + 1);
      else if (input === "k" || key.upArrow) moveTo(index - 1);
      else if (input === "g") moveTo(0);
      else if (input === "G") moveTo(ids.length - 1);
      else if (key.pageDown) moveTo(index + height);
      else if (key.pageUp) moveTo(index - height);
      else if (key.leftArrow) moveCursor(-1);
      else if (key.rightArrow) moveCursor(1);
      else if (input === "s")
        // Pin the selected ride by id, so the same ride stays selected once re-sorted.
        setState((s) => ({ ...s, cursor, sort: nextSort(s.sort, cursor), selectedId: ids[index] ?? s.selectedId }));
      else if (key.return) {
        const id = ids[index];
        if (id !== undefined) props.onOpen(id);
      } else if (input === "F") props.onFitness?.();
      else if (input === "/") setState((s) => ({ ...s, searchOpen: true }));
      else if (input === "f") setState((s) => ({ ...s, panelOpen: true }));
      else if (key.escape && state.search !== "") setState((s) => ({ ...s, search: "", selectedIndex: 0, offset: 0 }));
    },
    { isActive: props.isActive && !state.searchOpen && !state.panelOpen },
  );

  // Must keep a stable identity: TextInput re-reports its value from an effect
  // whenever `onChange` changes, which would undo a cleared search.
  const onSearchChange = useCallback(
    (search: string) =>
      setState((s) => (s.search === search ? s : { ...s, search, selectedId: undefined, selectedIndex: 0, offset: 0 })),
    [setState],
  );
  const onSearchClose = useCallback(
    (keep: boolean) =>
      setState((s) => ({ ...s, searchOpen: false, ...(keep ? {} : { search: "", selectedIndex: 0, offset: 0 }) })),
    [setState],
  );

  if (state.panelOpen && props.isActive) {
    return (
      <FilterPanel
        filters={state.filters}
        units={units}
        gear={props.gear}
        rides={props.rides}
        onCancel={() => setState((s) => ({ ...s, panelOpen: false }))}
        onApply={(filters) =>
          setState((s) => ({ ...s, filters, panelOpen: false, selectedId: undefined, selectedIndex: 0, offset: 0 }))
        }
      />
    );
  }

  const summary = [
    state.search !== "" ? `search: ${state.search}` : undefined,
    filtered ? `filters: ${describeFilters(state.filters, units, bikeName)}` : undefined,
    sortHidden
      ? `sort: ${COLUMNS.find((c) => c.id === state.sort.column)!.title} ${state.sort.dir === "desc" ? "▼" : "▲"}`
      : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  let body: React.ReactNode;
  if (props.rides.length === 0) {
    body =
      props.sync.status === "syncing" ? (
        <Text>Syncing your rides… {grouped(props.sync.stored)} so far</Text>
      ) : props.backfillComplete ? (
        <Text>No rides found on Strava.</Text>
      ) : (
        <Text>
          No rides cached yet. Press <Text color="cyan">r</Text> to sync.
        </Text>
      );
  } else if (visible.length === 0) {
    body = (
      <Text>
        No rides match.{" "}
        <Text dimColor>
          {state.search !== "" ? "Esc clears the search" : ""}
          {state.search !== "" && filtered ? "; " : ""}
          {filtered ? "f changes the filters" : ""}.
        </Text>
      </Text>
    );
  } else {
    body = (
      <Table rides={visible} layout={layout} units={units} now={now} selectedIndex={index} offset={offset} height={height} sort={state.sort} cursor={cursor} />
    );
  }

  // One tree for every step (the frame goes bare when flat), so a step change
  // while typing in the search box doesn't remount it.
  return (
    <Box flexDirection="column">
      {framed ? (
        <WeeklyChart totals={totals} units={units} width={width} barRows={feed.barRows} axis={feed.step === "full"} />
      ) : (
        <WeeklySparkline totals={totals} units={units} />
      )}
      <Frame title={`Rides · ${grouped(visible.length)}`} width={width} bare={!framed}>
        {summaryLine && (
        <Text color="yellow" wrap="truncate-end">
          {summary}
          <Text dimColor>
            {" "}
            ({grouped(visible.length)} of {grouped(props.rides.length)})
          </Text>
        </Text>
      )}
      {state.searchOpen && props.isActive && (
        <SearchBar value={state.search} onChange={onSearchChange} onClose={onSearchClose} />
      )}
        {body}
      </Frame>
    </Box>
  );
}

