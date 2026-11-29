import { useStdout } from "ink";
import { useEffect, useState } from "react";

export interface TerminalSize {
  columns: number;
  rows: number;
}

const read = (stream: unknown): TerminalSize => {
  const s = stream as { columns?: number; rows?: number };
  return { columns: s.columns || 80, rows: s.rows || 24 };
};

/** Terminal size, re-rendering on resize. Falls back to 80×24 (deterministic in tests). */
export function useTerminalSize(): TerminalSize {
  const { stdout } = useStdout();
  const [size, setSize] = useState(() => read(stdout));
  useEffect(() => {
    const onResize = () => setSize(read(stdout));
    stdout.on("resize", onResize);
    return () => {
      stdout.off("resize", onResize);
    };
  }, [stdout]);
  return size;
}
