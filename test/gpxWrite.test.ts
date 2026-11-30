import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { writeGpx } from "../src/export/write.js";
import { tmpDir } from "./helpers/tmp.js";

describe("writeGpx", () => {
  test("creates the directory and its parents", () => {
    const dir = path.join(tmpDir(), "a", "b");
    const file = writeGpx(dir, "ride.gpx", "<gpx/>");
    expect(file).toBe(path.join(dir, "ride.gpx"));
    expect(readFileSync(file, "utf8")).toBe("<gpx/>");
  });

  test("a second export replaces the first", () => {
    const dir = tmpDir();
    writeGpx(dir, "ride.gpx", "<gpx>1</gpx>");
    writeGpx(dir, "ride.gpx", "<gpx>2</gpx>");
    expect(readdirSync(dir)).toEqual(["ride.gpx"]);
    expect(readFileSync(path.join(dir, "ride.gpx"), "utf8")).toBe("<gpx>2</gpx>");
  });

  test("a failed write throws and leaves no file", () => {
    const root = tmpDir();
    writeFileSync(path.join(root, "file"), "x");
    const dir = path.join(root, "file", "gpx");
    expect(() => writeGpx(dir, "ride.gpx", "<gpx/>")).toThrow();
    expect(readdirSync(root)).toEqual(["file"]);
  });

  test("a failed rename removes the temp file", () => {
    const dir = tmpDir();
    // A directory where the target should go makes the rename fail after the temp file is written.
    writeGpx(path.join(dir, "ride.gpx"), "inner.gpx", "<gpx/>");
    expect(() => writeGpx(dir, "ride.gpx", "<gpx/>")).toThrow();
    expect(readdirSync(dir)).toEqual(["ride.gpx"]);
  });
});
