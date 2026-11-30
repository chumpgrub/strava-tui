import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Write `xml` to `dir/name`, creating `dir` if needed. The file is written to
 * a temp file beside it and renamed over the target, so a failed write never
 * leaves a partial file and a re-export replaces the old one. Returns the path.
 */
export function writeGpx(dir: string, name: string, xml: string): string {
  const target = path.join(dir, name);
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(tmp, xml, "utf8");
    renameSync(tmp, target);
    return target;
  } catch (err) {
    try {
      rmSync(tmp, { force: true });
    } catch {
      // The temp file may never have been created.
    }
    throw err;
  }
}
