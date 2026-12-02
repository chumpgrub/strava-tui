import { Box, Text, useInput } from "ink";
import { useCallback, useMemo } from "react";
import { FilterPanel } from "../components/FilterPanel.js";
import { FRAME, Frame } from "../components/Frame.js";
import type { KeyHelp } from "../components/HelpOverlay.js";
import { SearchBar } from "../components/SearchBar.js";
import { WeeklySparkline } from "../components/Sparkline.js";
import { MARKER_WIDTH, Table } from "../components/Table.js";
import { CalendarHeatmap } from "../components/CalendarHeatmap.js";
import { RideCard, useRideCard } from "../components/RideCard.js";
import { SortMenu } from "../components/SortMenu.js";
import { Tiles } from "../components/Tiles.js";
import { panelStatsLine, plotWidth, statsLine, WeeklyChart } from "../components/WeeklyChart.js";
import type { Units } from "../config.js";
import type { CachedGear, FeedRide, Repo } from "../db/repo.js";
import { COLUMNS, type Layout as ColumnLayout, effectiveCursor, layoutColumns, sortableColumns } from "../feed/columns.js";
import { applyFilters, describeFilters, isFiltered } from "../feed/filter.js";
import { calendarCells } from "../feed/calendar.js";
import { feedLayout, flatLayout, PANEL_GAP, panelLayout, panelWidth, SHELL_ROWS } from "../feed/layout.js";
import { lensDays, lensMetric, lensName, lensWeeks, METRIC_TITLES, tiles, weekCapacity, weekRange, weekWindow } from "../feed/lens.js";
import { isDefaultSort, nextSort, sortRides } from "../feed/sort.js";
import { type FeedUiState, resolveIndex, resolveOffset, withSort } from "../feed/state.js";
import { mondayOf, WEEKS, weeklyDistance } from "../feed/weekly.js";
import { dayNumber, grouped, localToday, parseLocalDate } from "../format.js";
import { barWidth } from "../render/bars.js";
import type { SyncState } from "../sync/engine.js";

export const FEED_KEYS: KeyHelp = [
  ["j / ↓", "next ride"],
  ["k / ↑", "previous ride"],
  ["g / G", "first / last ride"],
  ["PgDn / PgUp", "one screen down / up"],
  ["← / →", "choose column"],
  ["s", "sort by column / reverse"],
  ["S", "sort menu (every field)"],
  ["Enter", "open ride"],
  ["F", "fitness, fatigue and form"],
  ["/", "search by name"],
  ["f", "filters"],
  ["Esc", "clear search"],
];

const rideDay = (r: Pick<FeedRide, "startDateLocal">) => dayNumber(parseLocalDate(r.startDateLocal));

export function Feed(props: {
  rides: readonly FeedRide[];
  gear: readonly CachedGear[];
  /** Reads the selected ride's card fields (side panel only). */
  repo: Pick<Repo, "getActivity">;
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

  // The lens: the rides the table lists, in the cache's order (sort doesn't change it).
  const lens = useMemo(
    () => applyFilters(props.rides, state.filters, state.search, { now, units, knownGear }),
    // `now` is left out on purpose: it changes every render, and date presets only need day precision
    [props.rides, state.filters, state.search, units, knownGear],
  );
  const visible = useMemo(() => sortRides(lens, state.sort), [lens, state.sort]);
  const totals = useMemo(() => weeklyDistance(props.rides, now), [props.rides]); // `now`: see above
  const ids = useMemo(() => visible.map((r) => r.id), [visible]);

  const width = props.size.columns - 2; /* padding */
  const filtered = isFiltered(state.filters);
  const isSortHidden = (l: ColumnLayout) => !isDefaultSort(state.sort) && !l.columns.some((c) => c.id === state.sort.column);
  const extrasFor = (l: ColumnLayout) => (state.search !== "" || filtered || isSortHidden(l) ? 1 : 0) + (state.searchOpen ? 1 : 0);

  // The side panel, when the terminal is wide and tall enough for it.
  const panelLay = panelWidth(props.size.columns) > 0 ? panelLayout(props.size.rows) : null;
  const panelW = panelLay ? panelWidth(props.size.columns) : 0;
  const tableWidth = panelLay ? width - PANEL_GAP - panelW : width;

  // The summary line depends on which columns fit, and the width depends on
  // whether the table is framed: lay out framed first, and again unframed for the flat step.
  let layout = layoutColumns(tableWidth - FRAME - MARKER_WIDTH, panelLay !== null);
  let feed = feedLayout(props.size.rows, extrasFor(layout), panelLay !== null);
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

  // The panel's chart: the date filter's weeks, panned to the selected ride's week under date sort.
  const metric = lensMetric(state.filters);
  const range = useMemo(() => weekRange(state.filters, lens, now), [state.filters, lens]); // `now`: see above
  const weeks = useMemo(() => lensWeeks(lens, metric, range), [lens, metric, range]);
  const capacity = weekCapacity(plotWidth(panelW));
  const dateSort = state.sort.column === "date";
  const weekOf = (r: FeedRide | undefined) => (r && dateSort ? mondayOf(rideDay(r)) : null);
  const win = weekWindow(range, weekOf(visible[index]), state.chartOffset, capacity);

  const moveTo = (i: number) => {
    if (ids.length === 0) return;
    const next = Math.min(Math.max(i, 0), ids.length - 1);
    // Write the chart's resolved offset back, so it pans from where it is (and stays put on return).
    const chartOffset = panelLay ? weekWindow(range, weekOf(visible[next]), win.offset, capacity).offset : state.chartOffset;
    setState((s) => ({
      ...s,
      selectedId: ids[next],
      selectedIndex: next,
      offset: resolveOffset(offset, next, height, ids.length),
      chartOffset,
    }));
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
        setState((s) => ({ ...withSort(s, nextSort(s.sort, cursor), ids[index]), cursor }));
      else if (input === "S") setState((s) => ({ ...s, sortMenuOpen: true }));
      else if (key.return) {
        const id = ids[index];
        if (id !== undefined) props.onOpen(id);
      } else if (input === "F") props.onFitness?.();
      else if (input === "/") setState((s) => ({ ...s, searchOpen: true }));
      else if (input === "f") setState((s) => ({ ...s, panelOpen: true }));
      else if (key.escape && state.search !== "") setState((s) => ({ ...s, search: "", selectedIndex: 0, offset: 0, chartOffset: 0 }));
    },
    { isActive: props.isActive && !state.searchOpen && !state.panelOpen && !state.sortMenuOpen },
  );

  const selectedRide = visible[index];
  const card = useRideCard(props.repo, panelLay ? selectedRide?.id : undefined, props.rides);

  // Must keep a stable identity: TextInput re-reports its value from an effect
  // whenever `onChange` changes, which would undo a cleared search.
  const onSearchChange = useCallback(
    (search: string) =>
      setState((s) => (s.search === search ? s : { ...s, search, selectedId: undefined, selectedIndex: 0, offset: 0, chartOffset: 0 })),
    [setState],
  );
  const onSearchClose = useCallback(
    (keep: boolean) =>
      setState((s) => ({ ...s, searchOpen: false, ...(keep ? {} : { search: "", selectedIndex: 0, offset: 0, chartOffset: 0 }) })),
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
          setState((s) => ({ ...s, filters, panelOpen: false, selectedId: undefined, selectedIndex: 0, offset: 0, chartOffset: 0 }))
        }
      />
    );
  }

  if (state.sortMenuOpen && props.isActive) {
    return (
      <SortMenu
        sort={state.sort}
        onCancel={() => setState((s) => ({ ...s, sortMenuOpen: false }))}
        onChoose={(column) =>
          setState((s) => ({ ...withSort(s, nextSort(s.sort, column), ids[index]), cursor: column, sortMenuOpen: false }))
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

  let panel: React.ReactNode = null;
  if (panelLay) {
    const today = dayNumber(localToday(now));
    const start = (win.firstWeek - range.first) / 7;
    const inView = weeks.slice(start, start + win.count);
    const plot = plotWidth(panelW);
    const current = mondayOf(today);
    const thisWeek = current >= range.first && current <= range.last ? weeks[(current - range.first) / 7]! : null;
    const toDay = Math.min(range.toDay, today);
    const span = { fromDay: Math.max(win.firstWeek, range.fromDay), toDay: Math.min(win.firstWeek + win.count * 7 - 1, toDay) };
    const name = lensName(state.filters, state.search, units, bikeName);
    panel = (
      <Box flexDirection="column" width={panelW} marginLeft={PANEL_GAP} flexShrink={0}>
        <Tiles tiles={tiles(lens, state.filters, units)} title={name} width={panelW} />
        <WeeklyChart
          weeks={inView}
          firstMonday={win.firstWeek}
          metric={metric}
          units={units}
          title={`Weekly ${METRIC_TITLES[metric]}`}
          width={panelW}
          barRows={panelLay.barRows}
          axis
          stats={panelStatsLine(inView, thisWeek, span, metric, units)}
          highlight={win.selected}
          note={lens.length === 0 ? "No rides match." : undefined}
        />
        {panelLay.calendarRows > 0 ? (
          <CalendarHeatmap
            cells={calendarCells(
              lensDays(lens, metric, span.fromDay, span.toDay),
              win.firstWeek,
              win.count,
              barWidth(win.count, plot),
              { fromDay: range.fromDay, toDay },
              selectedRide ? rideDay(selectedRide) : null,
            )}
            width={panelW}
          />
        ) : null}
        <RideCard
          card={card}
          gearName={(id) => props.gear.find((g) => g.id === id)?.name ?? null}
          units={units}
          now={now}
          width={panelW}
          mapRows={panelLay.mapRows}
        />
      </Box>
    );
  }

  // One tree for every step and for the panel (the band goes when the panel
  // shows, and the frame goes bare when flat), so a layout change while typing
  // in the search box doesn't remount it.
  return (
    <Box flexDirection="row">
      <Box flexDirection="column">
        {panelLay ? null : framed ? (
          <WeeklyChart
            weeks={totals.weeks}
            firstMonday={totals.firstMonday}
            metric="distance"
            units={units}
            title={`Weekly distance · ${WEEKS} weeks`}
            width={width}
            barRows={feed.barRows}
            axis={feed.step === "full"}
            stats={statsLine(totals, units)}
          />
        ) : (
          <WeeklySparkline totals={totals} units={units} />
        )}
        <Frame
          title={`Rides · ${grouped(visible.length)}`}
          width={tableWidth}
          height={panelLay ? props.size.rows - SHELL_ROWS : undefined}
          bare={!framed}
        >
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
      {panel}
    </Box>
  );
}
