import { TextInput } from "@inkjs/ui";
import { Box, Text, useInput } from "ink";
import { useCallback, useMemo, useState } from "react";
import type { Units } from "../config.js";
import type { CachedGear, FeedRide } from "../db/repo.js";
import { type BikeFilter, type DatePreset, type Environment, type Filters, isValidDate } from "../feed/filter.js";
import { distanceUnit } from "../format.js";

interface Option<T> {
  label: string;
  value: T;
}

const DATE_OPTIONS: Option<DatePreset>[] = [
  { label: "all time", value: "all" },
  { label: "last 30 days", value: "30d" },
  { label: "last 90 days", value: "90d" },
  { label: "this year", value: "year" },
  { label: "custom", value: "custom" },
];

const ENV_OPTIONS: Option<Environment>[] = [
  { label: "all", value: "all" },
  { label: "outdoor", value: "outdoor" },
  { label: "indoor", value: "indoor" },
];

const sameBike = (a: BikeFilter, b: BikeFilter) =>
  a.kind === b.kind && (a.kind !== "gear" || (b.kind === "gear" && a.id === b.id));

export function bikeOptions(gear: readonly CachedGear[], rides: readonly FeedRide[]): Option<BikeFilter>[] {
  const known = new Set(gear.map((g) => g.id));
  const opts: Option<BikeFilter>[] = [{ label: "any", value: { kind: "any" } }];
  for (const g of gear) opts.push({ label: g.retired ? `${g.name} (retired)` : g.name, value: { kind: "gear", id: g.id } });
  if (rides.some((r) => r.gearId && !known.has(r.gearId))) opts.push({ label: "unknown bike", value: { kind: "unknown" } });
  opts.push({ label: "no bike", value: { kind: "none" } });
  return opts;
}

type FieldId = "date" | "from" | "to" | "env" | "bike" | "min";

interface Draft {
  date: DatePreset;
  from: string;
  to: string;
  env: Environment;
  bike: BikeFilter;
  min: string;
}

function cycle<T>(options: Option<T>[], current: T, delta: number, eq: (a: T, b: T) => boolean = (a, b) => a === b): T {
  const i = Math.max(0, options.findIndex((o) => eq(o.value, current)));
  return options[(i + delta + options.length) % options.length]!.value;
}

/** Modal filter form: ↑/↓/Tab move, ←/→ change, Enter applies, Esc cancels. */
export function FilterPanel(props: {
  filters: Filters;
  units: Units;
  gear: readonly CachedGear[];
  rides: readonly FeedRide[];
  onApply: (f: Filters) => void;
  onCancel: () => void;
}) {
  const bikes = useMemo(() => bikeOptions(props.gear, props.rides), [props.gear, props.rides]);
  const [draft, setDraft] = useState<Draft>(() => ({
    date: props.filters.date,
    from: props.filters.from ?? "",
    to: props.filters.to ?? "",
    env: props.filters.env,
    bike: props.filters.bike,
    min: props.filters.minDistance ? String(props.filters.minDistance) : "",
  }));
  const [field, setField] = useState<FieldId>("date");
  const [errors, setErrors] = useState<Partial<Record<FieldId, string>>>({});

  const fields: FieldId[] = draft.date === "custom" ? ["date", "from", "to", "env", "bike", "min"] : ["date", "env", "bike", "min"];
  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  // Stable, no-op-when-unchanged handlers: TextInput re-reports its value from
  // an effect whenever `onChange` changes identity.
  const setText = useCallback(
    (key: "from" | "to" | "min", v: string) => setDraft((d) => (d[key] === v ? d : { ...d, [key]: v })),
    [],
  );
  const onFrom = useCallback((v: string) => setText("from", v), [setText]);
  const onTo = useCallback((v: string) => setText("to", v), [setText]);
  const onMin = useCallback((v: string) => setText("min", v), [setText]);
  const textHandlers = { from: onFrom, to: onTo, min: onMin };

  const apply = () => {
    const errs: Partial<Record<FieldId, string>> = {};
    if (draft.date === "custom") {
      if (draft.from && !isValidDate(draft.from)) errs.from = "use YYYY-MM-DD";
      if (draft.to && !isValidDate(draft.to)) errs.to = "use YYYY-MM-DD";
      if (!errs.from && !errs.to && draft.from && draft.to && draft.from > draft.to) errs.to = "must be on or after the from date";
    }
    const min = draft.min.trim() === "" ? 0 : Number(draft.min);
    if (!Number.isFinite(min) || min < 0) errs.min = "enter a number, or leave empty";
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    props.onApply({
      date: draft.date,
      from: draft.date === "custom" && draft.from ? draft.from : undefined,
      to: draft.date === "custom" && draft.to ? draft.to : undefined,
      env: draft.env,
      bike: draft.bike,
      minDistance: min > 0 ? min : undefined,
    });
  };

  useInput((_input, key) => {
    if (key.escape) return props.onCancel();
    if (key.return) return apply();
    const i = fields.indexOf(field);
    if (key.downArrow || (key.tab && !key.shift)) return setField(fields[(i + 1) % fields.length]!);
    if (key.upArrow || (key.tab && key.shift)) return setField(fields[(i - 1 + fields.length) % fields.length]!);
    const delta = key.rightArrow ? 1 : key.leftArrow ? -1 : 0;
    if (delta === 0) return;
    if (field === "date") update({ date: cycle(DATE_OPTIONS, draft.date, delta) });
    else if (field === "env") update({ env: cycle(ENV_OPTIONS, draft.env, delta) });
    else if (field === "bike") update({ bike: cycle(bikes, draft.bike, delta, sameBike) });
  });

  const label = (id: FieldId, text: string) => (
    <Box width={16}>
      <Text color={field === id ? "cyan" : undefined} bold={field === id}>
        {field === id ? "› " : "  "}
        {text}
      </Text>
    </Box>
  );
  const choice = <T,>(id: FieldId, options: Option<T>[], value: T, eq?: (a: T, b: T) => boolean) => {
    const current = options.find((o) => (eq ? eq(o.value, value) : o.value === value))?.label ?? "?";
    return <Text>{field === id ? `‹ ${current} ›` : current}</Text>;
  };
  const text = (id: FieldId, key: "from" | "to" | "min", placeholder: string) => (
    <Box>
      {field === id ? (
        <TextInput defaultValue={draft[key]} placeholder={placeholder} onChange={textHandlers[key]} />
      ) : (
        <Text dimColor={!draft[key]}>{draft[key] || placeholder}</Text>
      )}
      {errors[id] && <Text color="red"> {errors[id]}</Text>}
    </Box>
  );

  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1}>
      <Text bold>Filters</Text>
      <Box>
        {label("date", "Date range")}
        {choice("date", DATE_OPTIONS, draft.date)}
      </Box>
      {draft.date === "custom" && (
        <>
          <Box>
            {label("from", "From")}
            {text("from", "from", "YYYY-MM-DD")}
          </Box>
          <Box>
            {label("to", "To")}
            {text("to", "to", "YYYY-MM-DD")}
          </Box>
        </>
      )}
      <Box>
        {label("env", "Environment")}
        {choice("env", ENV_OPTIONS, draft.env)}
      </Box>
      <Box>
        {label("bike", "Bike")}
        {choice("bike", bikes, draft.bike, sameBike)}
      </Box>
      <Box>
        {label("min", `Min distance`)}
        {text("min", "min", `0 ${distanceUnit(props.units)}`)}
      </Box>
      <Text dimColor>↑/↓ move · ←/→ change · Enter apply · Esc cancel</Text>
    </Box>
  );
}
