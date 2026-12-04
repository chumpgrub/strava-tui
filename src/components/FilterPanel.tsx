import { Box, Text, useInput } from "ink";
import { useMemo, useState } from "react";
import type { Units } from "../config.js";
import type { CachedGear, FeedRide } from "../db/repo.js";
import { type BikeFilter, type DatePreset, type Filters, isValidDate, type TypeFilter } from "../feed/filter.js";
import { distanceUnit } from "../format.js";
import { OUTDOOR_TYPES, rideCategory } from "../ride.js";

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

/** All, indoor and outdoor, then the outdoor types present in the cache (plus the applied one), in display order. */
export function typeOptions(rides: readonly FeedRide[], current: TypeFilter): Option<TypeFilter>[] {
  const present = new Set<string | undefined>();
  for (const r of rides) present.add(rideCategory(r));
  const opts: Option<TypeFilter>[] = [
    { label: "all", value: "all" },
    { label: "indoor", value: "indoor" },
    { label: "outdoor", value: "outdoor" },
  ];
  for (const t of OUTDOOR_TYPES) if (present.has(t.id) || t.id === current) opts.push({ label: t.label, value: t.id });
  return opts;
}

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

type FieldId = "date" | "from" | "to" | "type" | "bike" | "min";

interface Draft {
  date: DatePreset;
  from: string;
  to: string;
  type: TypeFilter;
  bike: BikeFilter;
  min: string;
}

/** Characters each text field accepts: anything else typed or pasted into it is dropped. */
const DATE_CHARS = /[0-9-]/;
const NUMBER_CHARS = /[0-9.]/;

/**
 * A one-line text field that only accepts `accept` characters, so the panel's
 * letter keys (`h`/`j`/`k`/`l`) are never typed into it. Controlled; looks like
 * `@inkjs/ui`'s `TextInput` (inverse cursor, dim placeholder). Mount it only
 * while its field is selected: it takes every key it's sent, and starts with
 * the cursor at the end.
 */
export function FilterField(props: { value: string; onChange: (v: string) => void; accept: RegExp; placeholder: string }) {
  const { value } = props;
  const [cursor, setCursor] = useState(value.length);
  const at = Math.min(cursor, value.length);

  useInput((input, key) => {
    if (key.leftArrow) return setCursor(Math.max(0, at - 1));
    if (key.rightArrow) return setCursor(Math.min(value.length, at + 1));
    if (key.backspace || key.delete) {
      if (at === 0) return;
      props.onChange(value.slice(0, at - 1) + value.slice(at));
      return setCursor(at - 1);
    }
    if (key.ctrl || key.meta || key.return || key.escape || key.tab || key.upArrow || key.downArrow) return;
    // Pasted text arrives as one string: keep its accepted characters.
    const text = [...input].filter((c) => props.accept.test(c)).join("");
    if (!text) return;
    props.onChange(value.slice(0, at) + text + value.slice(at));
    setCursor(at + text.length);
  });

  if (!value) {
    return (
      <Text>
        <Text inverse>{props.placeholder[0] ?? " "}</Text>
        <Text dimColor>{props.placeholder.slice(1)}</Text>
      </Text>
    );
  }
  return (
    <Text>
      {value.slice(0, at)}
      <Text inverse>{value[at] ?? " "}</Text>
      {value.slice(at + 1)}
    </Text>
  );
}

function cycle<T>(options: Option<T>[], current: T, delta: number, eq: (a: T, b: T) => boolean = (a, b) => a === b): T {
  const i = Math.max(0, options.findIndex((o) => eq(o.value, current)));
  return options[(i + delta + options.length) % options.length]!.value;
}

/** Modal filter form: ↑/↓/j/k/Tab move, ←/→/h/l change, Enter applies, Esc cancels. */
export function FilterPanel(props: {
  filters: Filters;
  units: Units;
  gear: readonly CachedGear[];
  rides: readonly FeedRide[];
  onApply: (f: Filters) => void;
  onCancel: () => void;
}) {
  const bikes = useMemo(() => bikeOptions(props.gear, props.rides), [props.gear, props.rides]);
  const types = useMemo(() => typeOptions(props.rides, props.filters.type), [props.rides, props.filters.type]);
  const [draft, setDraft] = useState<Draft>(() => ({
    date: props.filters.date,
    from: props.filters.from ?? "",
    to: props.filters.to ?? "",
    type: props.filters.type,
    bike: props.filters.bike,
    min: props.filters.minDistance ? String(props.filters.minDistance) : "",
  }));
  const [field, setField] = useState<FieldId>("date");
  const [errors, setErrors] = useState<Partial<Record<FieldId, string>>>({});

  const fields: FieldId[] = draft.date === "custom" ? ["date", "from", "to", "type", "bike", "min"] : ["date", "type", "bike", "min"];
  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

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
      type: draft.type,
      bike: draft.bike,
      minDistance: min > 0 ? min : undefined,
    });
  };

  useInput((input, key) => {
    if (key.escape) return props.onCancel();
    if (key.return) return apply();
    // Vim keys only as plain letters. On a text field the field drops them, so they're never typed.
    const vim = key.ctrl || key.meta ? "" : input;
    const i = fields.indexOf(field);
    if (vim === "j" || key.downArrow || (key.tab && !key.shift)) return setField(fields[(i + 1) % fields.length]!);
    if (vim === "k" || key.upArrow || (key.tab && key.shift)) return setField(fields[(i - 1 + fields.length) % fields.length]!);
    // On a text field these do nothing here: the arrows move its text cursor, and h/l are ignored.
    const delta = vim === "l" || key.rightArrow ? 1 : vim === "h" || key.leftArrow ? -1 : 0;
    if (delta === 0) return;
    if (field === "date") update({ date: cycle(DATE_OPTIONS, draft.date, delta) });
    else if (field === "type") update({ type: cycle(types, draft.type, delta) });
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
  const text = (id: FieldId, key: "from" | "to" | "min", accept: RegExp, placeholder: string) => (
    <Box>
      {field === id ? (
        <FilterField value={draft[key]} accept={accept} placeholder={placeholder} onChange={(v) => update({ [key]: v })} />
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
            {text("from", "from", DATE_CHARS, "YYYY-MM-DD")}
          </Box>
          <Box>
            {label("to", "To")}
            {text("to", "to", DATE_CHARS, "YYYY-MM-DD")}
          </Box>
        </>
      )}
      <Box>
        {label("type", "Type")}
        {choice("type", types, draft.type)}
      </Box>
      <Box>
        {label("bike", "Bike")}
        {choice("bike", bikes, draft.bike, sameBike)}
      </Box>
      <Box>
        {label("min", `Min distance`)}
        {text("min", "min", NUMBER_CHARS, `0 ${distanceUnit(props.units)}`)}
      </Box>
      <Text dimColor>↑/↓ j/k move · ←/→ h/l change · Enter apply · Esc cancel</Text>
    </Box>
  );
}
