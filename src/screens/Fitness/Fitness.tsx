import { Box, Text, useInput } from "ink";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type FitnessTrend,
  type Period,
  type PeriodTotal,
  fitnessChange,
  fitnessTrend,
  formLabel,
  methodCounts,
  periodTotals,
  pointOn,
  rampRate,
} from "../../analysis/fitness.js";
import { BrailleView } from "../../components/BrailleView.js";
import type { KeyHelp } from "../../components/HelpOverlay.js";
import type { Units } from "../../config.js";
import type { LoadService, LoadSnapshot, Thresholds } from "../../fitness/loads.js";
import { dayNumber, distance, duration, elevation, grouped, localToday } from "../../format.js";
import { type ChartResult, GUTTER, axisRow, plotChart } from "../../render/chart.js";
import { ACCENT, FITNESS_COLORS } from "../../render/palette.js";
import type { DetailService } from "../../sync/detail.js";
import { AxisRow } from "../RideDetail/Charts.js";
import { columnOf } from "../RideDetail/chartData.js";
import {
  RANGES,
  type RangeKey,
  cursorForRange,
  dateTicks,
  dayAxis,
  dayMonth,
  monthYear,
  moveCursor,
  rangeDays,
  readoutFor,
  signed,
} from "./fitnessData.js";

export const FITNESS_KEYS: KeyHelp = [
  ["1–4", "range: 6 weeks, 3 months, 1 year, all"],
  ["h / ←, l / →", "move the cursor one column"],
  ["H / L", "move the cursor 10 columns"],
  ["g / G", "first / last day of the range"],
  ["w", "weekly / monthly totals"],
  ["Esc", "back to the feed"],
];

/** Rows used by the shell around the screen: header, main padding, status bar. */
const SHELL_ROWS = 5;
/** Re-render at most this often while loads or streams are landing. */
export const COALESCE_MS = 250;

/** Minimum plot rows per chart (each also has a label row), and the totals' minimum (spacer, header, 2 periods). */
const MIN = { fitness: 4, load: 3, form: 3, totals: 4 } as const;
/** How tall charts grow while the totals table is shown; the rest goes to the table. */
const GROW = { fitness: 8, form: 5, load: 5 } as const;

export interface FitnessLayout {
  /** Plot rows per chart; 0 when hidden. */
  fitness: number;
  form: number;
  load: number;
  /** Rows for the totals block (spacer, header, periods); 0 when hidden. */
  totals: number;
  tooSmall: boolean;
}

/**
 * Share `height` rows: fixed lines first, then the fitness and load charts,
 * the form chart (dropped second) and the totals (dropped first). Charts grow
 * a little when there's room; the totals table takes the rest.
 */
export function fitnessLayout(height: number, fixedRows: number): FitnessLayout {
  const budget = height - fixedRows;
  const core = 1 + MIN.fitness + 1 + MIN.load;
  if (budget < core) return { fitness: 0, form: 0, load: 0, totals: 0, tooSmall: true };
  const withForm = core + 1 + MIN.form;
  const showForm = budget >= withForm;
  const showTotals = showForm && budget >= withForm + MIN.totals;
  const l: FitnessLayout = { fitness: MIN.fitness, form: showForm ? MIN.form : 0, load: MIN.load, totals: 0, tooSmall: false };
  let extra = budget - (showForm ? withForm : core) - (showTotals ? MIN.totals : 0);
  if (showTotals) {
    const grow = (key: "fitness" | "form" | "load") => {
      const n = Math.min(extra, GROW[key] - l[key]);
      l[key] += n;
      extra -= n;
    };
    grow("fitness");
    grow("form");
    grow("load");
    l.totals = MIN.totals + extra;
  } else l.fitness += extra;
  return l;
}

/** The load snapshot, refreshed on open, when rides' streams arrive and after syncs, re-rendered at most every 250 ms. */
function useLoads(loads: LoadService, detail: Pick<DetailService, "subscribe">, version: unknown): LoadSnapshot {
  const [snap, setSnap] = useState(() => {
    void loads.refresh();
    return loads.getSnapshot();
  });

  useEffect(() => {
    let render: ReturnType<typeof setTimeout> | null = null;
    let refresh: ReturnType<typeof setTimeout> | null = null;
    const offLoads = loads.subscribe(() => {
      render ??= setTimeout(() => {
        render = null;
        setSnap(loads.getSnapshot());
      }, COALESCE_MS);
    });
    const offDetail = detail.subscribe(() => {
      refresh ??= setTimeout(() => {
        refresh = null;
        void loads.refresh();
      }, COALESCE_MS);
    });
    setSnap(loads.getSnapshot());
    return () => {
      offLoads();
      offDetail();
      if (render) clearTimeout(render);
      if (refresh) clearTimeout(refresh);
    };
  }, [loads, detail]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void loads.refresh();
  }, [loads, version]);

  return snap;
}

function Muted(props: { children: React.ReactNode }) {
  return (
    <Text dimColor wrap="wrap">
      {props.children}
    </Text>
  );
}

function RangeSelector(props: { active: RangeKey }) {
  return (
    <>
      {RANGES.map((r, i) => {
        const on = r.key === props.active;
        const label = `${i + 1} ${r.label}`;
        return (
          <Text key={r.key} bold={on} color={on ? ACCENT : undefined} dimColor={!on}>
            {/* Brackets mark the active range without relying on colour. */}
            {on ? ` [${label}]` : `  ${label} `}
          </Text>
        );
      })}
    </>
  );
}

function Title(props: { range: RangeKey }) {
  return (
    <Text wrap="truncate-end">
      <Text bold>Fitness</Text>
      <Text dimColor> · estimates, computed locally ·</Text>
      <RangeSelector active={props.range} />
    </Text>
  );
}

function Cards(props: { trend: FitnessTrend }) {
  const { trend } = props;
  const p = pointOn(trend, trend.today);
  const ctl = p?.ctl ?? 0;
  const atl = p?.atl ?? 0;
  const tsb = p?.tsb ?? 0;
  const sep = <Text dimColor>  ·  </Text>;
  return (
    <Text wrap="truncate-end">
      Fitness <Text bold color={FITNESS_COLORS.ctl}>{signed(ctl)}</Text>
      <Text dimColor> ({signed(fitnessChange(trend), { plus: true })} in 7 days)</Text>
      {sep}
      Fatigue <Text bold color={FITNESS_COLORS.atl}>{signed(atl)}</Text>
      {sep}
      Form <Text bold>{signed(tsb)}</Text> {formLabel(tsb)}
      {sep}
      Ramp <Text bold>{signed(rampRate(trend), { plus: true, decimals: 1 })}</Text> per week
    </Text>
  );
}

const FTP_SOURCE = { config: "config", strava: "Strava" } as const;
const LTHR_SOURCE = { config: "config", "strava-zones": "estimated from Strava zones", "max-hr": "estimated from max HR" } as const;

/** The sources line's text: thresholds and where they came from, then the range's rides by load method. */
export function sourcesText(t: Thresholds, c: ReturnType<typeof methodCounts>): string {
  const ftp = t.ftp ? `FTP ${t.ftp.watts} W (${FTP_SOURCE[t.ftp.source]})` : "FTP unknown";
  const lthr = t.lthr ? `LTHR ${t.lthr.bpm} bpm (${LTHR_SOURCE[t.lthr.source]})` : "LTHR unknown";
  const counts = `${grouped(c.power)} power, ${grouped(c.hr)} HR, ${grouped(c.estimate)} estimated (low confidence), ${grouped(c.none)} no load`;
  return `${ftp} · ${lthr} · in range: ${counts}`;
}

/** Rows a wrapped line of single-width text takes at `width` columns, allowing for word wrap's ragged edge. */
const wrappedRows = (text: string, width: number) => (text.length <= width ? 1 : Math.ceil(text.length / Math.max(1, width - 12)));

function Readout(props: { trend: FitnessTrend; day: number }) {
  const r = readoutFor(props.trend, props.day);
  const dot = <Text dimColor> · </Text>;
  return (
    <Text wrap="truncate-end">
      <Text color={ACCENT}>▸ </Text>
      <Text bold>{r.date}</Text>
      {r.point ? (
        <>
          {dot}CTL {signed(r.point.ctl)}
          {dot}ATL {signed(r.point.atl)}
          {dot}TSB {signed(r.point.tsb)}
          {dot}load {grouped(r.load)}
          {r.rest ? (
            <>
              {dot}
              <Text dimColor>rest day</Text>
            </>
          ) : (
            r.rides.map((ride, i) => (
              <Text key={i}>
                {dot}
                {ride.name} <Text bold>{ride.value}</Text>
              </Text>
            ))
          )}
        </>
      ) : (
        <>
          {dot}
          <Text dimColor>before the first ride</Text>
        </>
      )}
    </Text>
  );
}

function Chart(props: { label: React.ReactNode; plot: ChartResult; rows: number; col: number }) {
  const { plot } = props;
  return (
    <Box flexDirection="column">
      <Text wrap="truncate-end">
        {" ".repeat(GUTTER)}
        {props.label}
      </Text>
      {plot.fits && !plot.empty ? (
        <BrailleView cells={plot.cells} gutter={plot.gutter} overlay={props.col} />
      ) : (
        <Box height={props.rows}>
          <Text dimColor>{" ".repeat(GUTTER)}No rides in this range.</Text>
        </Box>
      )}
    </Box>
  );
}

const COLS = [
  { title: "", width: 10, align: "left" },
  { title: "Rides", width: 6, align: "right" },
  { title: "Distance", width: 11, align: "right" },
  { title: "Time", width: 10, align: "right" },
  { title: "Elevation", width: 11, align: "right" },
  { title: "Load", width: 7, align: "right" },
] as const;

const cell = (s: string, i: number) => {
  const c = COLS[i]!;
  const v = s.length > c.width ? s.slice(0, c.width) : s;
  return c.align === "left" ? v.padEnd(c.width) : v.padStart(c.width);
};

function Totals(props: { periods: PeriodTotal[]; period: Period; units: Units; rows: number }) {
  const shown = props.periods.slice(0, Math.max(0, props.rows - 2));
  const header = COLS.map((c, i) => cell(i === 0 ? (props.period === "week" ? "Week of" : "Month") : c.title, i)).join("");
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text bold wrap="truncate-end">
        {header}
        <Text dimColor>  w: {props.period === "week" ? "months" : "weeks"}</Text>
      </Text>
      {shown.map((p) => {
        const values = [
          props.period === "week" ? dayMonth(p.start) : monthYear(p.start),
          grouped(p.rides),
          distance(p.distanceM, props.units),
          duration(p.movingTimeS),
          elevation(p.elevationGainM, props.units),
          grouped(p.load),
        ];
        return (
          <Text key={p.start} wrap="truncate-end" dimColor={p.rides === 0}>
            {values.map(cell).join("")}
          </Text>
        );
      })}
    </Box>
  );
}

export function Fitness(props: {
  loads: LoadService;
  detail: Pick<DetailService, "subscribe">;
  /** Streams progress, for the backfill note. */
  streamsProgress: () => { fetched: number; total: number };
  units: Units;
  now: Date;
  size: { columns: number; rows: number };
  /** Changes when a sync adds or removes rides. */
  version: unknown;
  onBack: () => void;
  isActive: boolean;
}) {
  const snap = useLoads(props.loads, props.detail, props.version);
  const today = dayNumber(localToday(props.now));
  const [range, setRange] = useState<RangeKey>("3m");
  const [cursor, setCursor] = useState(today);
  const [period, setPeriod] = useState<Period>("week");

  const trend = useMemo(() => fitnessTrend(snap.rides, today), [snap, today]);
  const days = rangeDays(range, today, trend.firstDay);
  const ax = useMemo(() => dayAxis(days), [days[0], days[1]]);
  const width = Math.max(20, props.size.columns - 2);
  const plotColumns = width - GUTTER;
  const day = Math.min(Math.max(cursor, days[0]), days[1]);

  useInput(
    (input, key) => {
      const n = Number(input);
      if (key.escape) props.onBack();
      else if (Number.isInteger(n) && n >= 1 && n <= RANGES.length) {
        const next = RANGES[n - 1]!.key;
        setRange(next);
        setCursor((c) => cursorForRange(c, rangeDays(next, today, trend.firstDay), today));
      } else if (input === "h" || key.leftArrow) setCursor(moveCursor(ax, day, -1, plotColumns));
      else if (input === "l" || key.rightArrow) setCursor(moveCursor(ax, day, 1, plotColumns));
      else if (input === "H") setCursor(moveCursor(ax, day, -10, plotColumns));
      else if (input === "L") setCursor(moveCursor(ax, day, 10, plotColumns));
      else if (input === "g") setCursor(days[0]);
      else if (input === "G") setCursor(days[1]);
      else if (input === "w") setPeriod((p) => (p === "week" ? "month" : "week"));
    },
    { isActive: props.isActive },
  );

  const counts = useMemo(() => methodCounts(snap.rides, days), [snap, days[0], days[1]]);
  const progress = useMemo(() => props.streamsProgress(), [snap]); // re-read whenever loads change
  const lthrNote = snap.thresholds.lthr === null && counts.power > 0;
  const backfillNote = progress.fetched < progress.total;
  const height = Math.max(4, props.size.rows - SHELL_ROWS);
  const sources = sourcesText(snap.thresholds, counts);
  // Title, cards, readout and the x axis, plus the sources line (wrapped) and any notes.
  const fixedRows = 4 + wrappedRows(sources, width) + (lthrNote ? 1 : 0) + (backfillNote ? 1 : 0);
  const layout = fitnessLayout(height, fixedRows);

  const plots = useMemo(() => {
    const x = ax.x;
    const values = (f: (p: NonNullable<ReturnType<typeof pointOn>>) => number) =>
      Array.from(x, (d) => {
        const p = pointOn(trend, d);
        return p ? f(p) : null;
      });
    const base = { columns: width, xRange: ax.range, formatY: (v: number) => signed(v) } as const;
    return {
      fitness: plotChart(
        [
          { x, y: values((p) => p.ctl), color: FITNESS_COLORS.ctl },
          { x, y: values((p) => p.atl), color: FITNESS_COLORS.atl },
        ],
        { ...base, rows: Math.max(2, layout.fitness), kind: "line" },
      ),
      form: plotChart({ x, y: values((p) => p.tsb) }, { ...base, rows: Math.max(2, layout.form), kind: "line", color: FITNESS_COLORS.form, zeroLine: true }),
      load: plotChart({ x, y: values((p) => p.load) }, { ...base, rows: Math.max(2, layout.load), kind: "area", color: FITNESS_COLORS.load }),
    };
  }, [trend, ax, width, layout.fitness, layout.form, layout.load]);

  const totals = useMemo(() => periodTotals(snap.rides, days, period), [snap, days[0], days[1], period]);

  if (snap.rides.length === 0) {
    return (
      <Box flexDirection="column">
        <Title range={range} />
        <Text>No rides yet. They appear here after the first sync.</Text>
      </Box>
    );
  }

  const noLoads = snap.pending === 0 && snap.rides.every((r) => r.load === null);
  const notes = (
    <>
      {lthrNote && (
        <Text color="yellow" wrap="truncate-end">
          Heart-rate rides have no load: set lthr or max_hr in config.toml.
        </Text>
      )}
      {backfillNote && (
        <Text dimColor wrap="truncate-end">
          Streams cached for {grouped(progress.fetched)} of {grouped(progress.total)} rides; the rest are being fetched in
          the background.
        </Text>
      )}
    </>
  );

  if (noLoads) {
    return (
      <Box flexDirection="column">
        <Title range={range} />
        <Text dimColor wrap="wrap">{sources}</Text>
        {notes}
        <Box marginTop={1}>
          <Muted>
            None of the cached rides has a training load yet. Indoor rides with power need an FTP (set on Strava, or ftp in
            config.toml). Rides with heart rate need an LTHR: set lthr or max_hr in config.toml, or set heart-rate zones on
            Strava.
          </Muted>
        </Box>
      </Box>
    );
  }

  const col = columnOf(ax, day - ax.range[0], plotColumns);
  const tooSmall = layout.tooSmall || !plots.fitness.fits || !plots.load.fits;

  return (
    <Box flexDirection="column">
      <Title range={range} />
      <Cards trend={trend} />
      <Text dimColor wrap="wrap">{sources}</Text>
      {notes}
      <Readout trend={trend} day={day} />
      {tooSmall ? (
        <Muted>The terminal is too small to show the fitness charts.</Muted>
      ) : (
        <>
          <Chart
            label={
              <>
                <Text color={FITNESS_COLORS.ctl}>━ Fitness (CTL)</Text>
                <Text>   </Text>
                <Text color={FITNESS_COLORS.atl}>━ Fatigue (ATL)</Text>
              </>
            }
            plot={plots.fitness}
            rows={layout.fitness}
            col={col}
          />
          {layout.form > 0 && (
            <Chart
              label={
                <>
                  <Text color={FITNESS_COLORS.form}>Form (TSB)</Text>
                  <Text dimColor> · the grey line is 0: above it fresh, below it fatigued</Text>
                </>
              }
              plot={plots.form}
              rows={layout.form}
              col={col}
            />
          )}
          <Chart label={<Text color={FITNESS_COLORS.load}>Daily load</Text>} plot={plots.load} rows={layout.load} col={col} />
          <AxisRow unit="" row={axisRow(dateTicks(ax.range, plotColumns), plotColumns, col)} col={col} />
          {layout.totals > 0 && <Totals periods={totals} period={period} units={props.units} rows={layout.totals} />}
        </>
      )}
    </Box>
  );
}
