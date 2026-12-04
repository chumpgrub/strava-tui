import { render } from "ink-testing-library";
import { describe, expect, test, vi } from "vitest";
import { FilterPanel } from "../src/components/FilterPanel.js";
import type { CachedGear, FeedRide } from "../src/db/repo.js";
import { DEFAULT_FILTERS, type Filters } from "../src/feed/filter.js";

const KEY = { up: "\u001B[A", down: "\u001B[B", right: "\u001B[C", left: "\u001B[D", enter: "\r", backspace: "\u007F" };
const tick = (ms = 15) => new Promise((r) => setTimeout(r, ms));

const ride = (sportType: string, trainer = false) => ({ sportType, trainer }) as FeedRide;
const RIDES = [ride("Ride"), ride("MountainBikeRide"), ride("VirtualRide")];
const GEAR: CachedGear[] = [
  { id: "b1", name: "Tarmac", retired: false },
  { id: "b2", name: "Stumpjumper", retired: false },
];

function panel(filters: Filters = DEFAULT_FILTERS) {
  const onApply = vi.fn<(f: Filters) => void>();
  const ui = render(<FilterPanel filters={filters} units="metric" gear={GEAR} rides={RIDES} onApply={onApply} onCancel={() => {}} />);
  return { ui, onApply };
}

async function press(ui: ReturnType<typeof render>, ...keys: string[]) {
  for (const k of keys) {
    ui.stdin.write(k);
    await tick();
  }
}

const lines = (ui: ReturnType<typeof render>) => (ui.lastFrame() ?? "").split("\n");
/** The selected field's label, e.g. "Type". */
const selectedField = (ui: ReturnType<typeof render>) =>
  lines(ui)
    .find((l) => l.includes("› "))
    ?.match(/› (Date range|From|To|Type|Bike|Min distance)/)?.[1];
/** The value shown on a field's row, without the ‹ › around a selected choice. */
const valueOf = (ui: ReturnType<typeof render>, label: string) =>
  lines(ui)
    .find((l) => new RegExp(`(›|\\s) ${label}\\s`).test(l))!
    .replace(/^.*?(Date range|From|To|Type|Bike|Min distance)\s+/, "")
    .replace(/[‹›│]/g, "")
    .trim();

describe("filter panel keys", () => {
  test("opens on the date range; the hint names both sets of keys", async () => {
    const { ui } = panel();
    await tick();
    expect(selectedField(ui)).toBe("Date range");
    expect(ui.lastFrame()).toContain("↑/↓ j/k move · ←/→ h/l change · Enter apply · Esc cancel");
    ui.unmount();
  });

  test("vim keys and arrows are interchangeable", async () => {
    const vim = panel();
    await press(vim.ui, "j", "j", "k", KEY.down, KEY.up);
    const arrows = panel();
    await press(arrows.ui, KEY.down, KEY.down, KEY.up, KEY.down, KEY.up);
    expect(selectedField(vim.ui)).toBe("Type");
    expect(selectedField(arrows.ui)).toBe("Type");
    vim.ui.unmount();
    arrows.ui.unmount();
  });

  test("moving wraps around both ways", async () => {
    const { ui } = panel();
    await press(ui, "k");
    expect(selectedField(ui)).toBe("Min distance");
    await press(ui, "j");
    expect(selectedField(ui)).toBe("Date range");
    ui.unmount();
  });

  test("h and l cycle choices backwards and forwards, wrapping", async () => {
    const { ui } = panel();
    await press(ui, "h");
    expect(valueOf(ui, "Date range")).toBe("custom");
    await press(ui, "l");
    expect(valueOf(ui, "Date range")).toBe("all time");
    // Bike: any → Tarmac → Stumpjumper.
    await press(ui, "j", "j", "l", "l");
    expect(valueOf(ui, "Bike")).toBe("Stumpjumper");
    ui.unmount();
  });

  test("vim keys choose a type and apply it", async () => {
    const { ui, onApply } = panel();
    // all → indoor → outdoor → road → mtb
    await press(ui, "j", "l", "l", "l", "l", KEY.enter);
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ type: "mtb" }));
    ui.unmount();
  });

  test("j and k leave a text field without typing", async () => {
    const { ui, onApply } = panel();
    await press(ui, "k", "5", "0", "k");
    expect(selectedField(ui)).toBe("Bike");
    expect(valueOf(ui, "Min distance")).toBe("50");
    await press(ui, "j", "j");
    expect(selectedField(ui)).toBe("Date range");
    expect(valueOf(ui, "Min distance")).toBe("50");
    await press(ui, KEY.enter);
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ minDistance: 50 }));
    ui.unmount();
  });

  test("h and l do nothing on a text field", async () => {
    const { ui } = panel();
    await press(ui, "k", "4", "2", "h", "l", "h");
    expect(selectedField(ui)).toBe("Min distance");
    expect(valueOf(ui, "Min distance")).toBe("42");
    ui.unmount();
  });

  test("letters are ignored in text fields, typed or pasted", async () => {
    const { ui, onApply } = panel();
    // date → custom, then the From field.
    await press(ui, "h", "j", ..."2026-0h1l-01".split(""));
    expect(selectedField(ui)).toBe("From");
    expect(valueOf(ui, "From")).toBe("2026-01-01");
    // A paste arrives as one string.
    await press(ui, "j", "2026-x02-y01.");
    expect(selectedField(ui)).toBe("To");
    expect(valueOf(ui, "To")).toBe("2026-02-01");
    await press(ui, KEY.enter);
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ date: "custom", from: "2026-01-01", to: "2026-02-01" }));
    ui.unmount();
  });

  test("dates don't take a dot; the minimum distance doesn't take a dash", async () => {
    const { ui } = panel();
    await press(ui, "k", "-", "1", "2", ".", "5", "-");
    expect(valueOf(ui, "Min distance")).toBe("12.5");
    ui.unmount();
  });

  test("arrows still edit text: the cursor moves, Backspace deletes before it", async () => {
    const { ui } = panel();
    await press(ui, "k", "5", "0", KEY.left, ".");
    expect(valueOf(ui, "Min distance")).toBe("5.0");
    // "5.0", cursor at the end → "5." → cursor before "." → "." with the cursor at the start.
    await press(ui, KEY.right, KEY.backspace, KEY.left, KEY.backspace);
    expect(valueOf(ui, "Min distance")).toBe(".");
    // Backspace at the start does nothing; typing inserts there.
    await press(ui, KEY.backspace, "3");
    expect(valueOf(ui, "Min distance")).toBe("3.");
    ui.unmount();
  });

  test("a text field reopens with the cursor at the end", async () => {
    const { ui } = panel();
    await press(ui, "k", "1", "2", KEY.left, KEY.left, "j", "k", "3");
    expect(valueOf(ui, "Min distance")).toBe("123");
    ui.unmount();
  });

  test("an empty text field shows its placeholder", async () => {
    const { ui } = panel();
    await press(ui, "k");
    expect(valueOf(ui, "Min distance")).toBe("0 km");
    ui.unmount();
  });
});
