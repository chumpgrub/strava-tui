/**
 * `text` word-wrapped to `width` columns: line breaks in the text are kept,
 * runs of spaces collapse, and a word longer than the width is broken across
 * lines. Pure.
 */
export function wrapLines(text: string, width: number): string[] {
  const w = Math.max(1, width);
  const out: string[] = [];
  for (const para of text.replace(/\r\n?/g, "\n").split("\n")) {
    const words = para.split(/[ \t]+/).filter((x) => x.length > 0);
    let line = "";
    for (let word of words) {
      if (line && line.length + 1 + word.length <= w) {
        line += ` ${word}`;
        continue;
      }
      if (line) out.push(line);
      while (word.length > w) {
        out.push(word.slice(0, w));
        word = word.slice(w);
      }
      line = word;
    }
    out.push(line);
  }
  // Trailing blank lines carry nothing.
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out;
}
