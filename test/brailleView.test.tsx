import { render } from "ink-testing-library";
import stringWidth from "string-width";
import { expect, test } from "vitest";
import { BrailleView } from "../src/components/BrailleView.js";
import { plotChart } from "../src/render/chart.js";

test("rows render exactly the chart width, gutter included", () => {
  const x = Array.from({ length: 200 }, (_, i) => i);
  const r = plotChart(
    { x, y: x.map((i) => Math.sin(i / 10)) },
    { columns: 50, rows: 4, kind: "line", color: "#e5484d", xRange: [0, 199], formatY: (v) => v.toFixed(1) },
  );
  if (!r.fits || r.empty) throw new Error("expected a chart");
  const ui = render(<BrailleView cells={r.cells} gutter={r.gutter} overlay={10} />);
  const lines = (ui.lastFrame() ?? "").split("\n");
  expect(lines).toHaveLength(4);
  // Ink trims trailing blanks, so rows are at most the width, and the widest is exactly it.
  for (const l of lines) expect(stringWidth(l)).toBeLessThanOrEqual(50);
  expect(Math.max(...lines.map((l) => stringWidth(l)))).toBe(50);
  expect(lines[0]).toContain("1.0");
  ui.unmount();
});
