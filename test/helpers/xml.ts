/**
 * A minimal XML well-formedness check for generated documents: one root,
 * balanced and properly nested tags, quoted attributes, and only the
 * predefined or numeric entities. Throws with the offset on the first problem.
 */
export function assertWellFormedXml(xml: string): void {
  let s = xml.replace(/^<\?xml[^?]*\?>/, "");
  const stack: string[] = [];
  let roots = 0;
  const NAME = "[A-Za-z_][\\w.:-]*";
  const tag = new RegExp(`^<(/?)(${NAME})((?:\\s+${NAME}\\s*=\\s*(?:"[^"<]*"|'[^'<]*'))*)\\s*(/?)>`);
  let pos = 0;
  const fail = (why: string) => {
    throw new Error(`Malformed XML at ${pos}: ${why}`);
  };
  const checkText = (t: string) => {
    for (const m of t.matchAll(/&([^;\s]*);?/g)) {
      if (!m[0].endsWith(";") || !/^(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+)$/.test(m[1]!)) fail(`bad entity ${m[0]}`);
    }
  };
  while (s.length > 0) {
    const lt = s.indexOf("<");
    const text = lt === -1 ? s : s.slice(0, lt);
    if (text.trim() !== "" && stack.length === 0) fail("text outside the root");
    checkText(text);
    if (lt === -1) break;
    pos += lt;
    s = s.slice(lt);
    const m = tag.exec(s);
    if (!m) fail(`bad tag ${s.slice(0, 40)}`);
    const [whole, close, name, attrs, selfClose] = m!;
    checkText(attrs!);
    if (close) {
      if (stack.pop() !== name) fail(`unexpected </${name}>`);
    } else {
      if (stack.length === 0 && ++roots > 1) fail("more than one root");
      if (!selfClose) stack.push(name!);
    }
    pos += whole.length;
    s = s.slice(whole.length);
  }
  if (stack.length > 0) fail(`unclosed <${stack.at(-1)}>`);
  if (roots !== 1) fail("no root element");
}
