import { PassThrough } from "node:stream";
import { describe, expect, test } from "vitest";
import { PromptAborted, parseYesNo, readlinePrompter } from "../src/prompter.js";

/** A fake terminal: readline runs in terminal mode and echoes what's typed. */
function terminal() {
  const input = new PassThrough();
  const output = Object.assign(new PassThrough(), { isTTY: true, columns: 80 });
  let written = "";
  output.on("data", (c: Buffer) => (written += c.toString()));
  return { input, output, written: () => written };
}

describe("readlinePrompter", () => {
  test("ask echoes and returns the answer, or the default when empty", async () => {
    const t = terminal();
    const p = readlinePrompter(t.input, t.output);
    const a = p.ask("Client ID: ");
    t.input.write("12345\r");
    expect(await a).toBe("12345");
    const b = p.ask("Client ID [12345]: ", "12345");
    t.input.write("\r");
    expect(await b).toBe("12345");
    expect(t.written()).toContain("Client ID: ");
    expect(t.written()).toContain("12345");
  });

  test("askSecret writes the prompt but never the typed secret", async () => {
    const t = terminal();
    const p = readlinePrompter(t.input, t.output);
    const a = p.askSecret("Client Secret: ");
    t.input.write("s3cr3t-value\r");
    expect(await a).toBe("s3cr3t-value");
    expect(t.written()).toContain("Client Secret: ");
    expect(t.written()).not.toContain("s3cr");
    expect(t.written().endsWith("\n")).toBe(true);
  });

  test("confirm re-asks until y or n", async () => {
    const t = terminal();
    const p = readlinePrompter(t.input, t.output);
    const a = p.confirm("Replace them?", false);
    t.input.write("maybe\r");
    await new Promise((r) => setTimeout(r, 10));
    t.input.write("y\r");
    expect(await a).toBe(true);
    expect(t.written()).toContain("[y/N]");
    expect(t.written()).toContain('answer "y" or "n"');
  });

  test("closed stdin aborts with exit code 130", async () => {
    const t = terminal();
    const p = readlinePrompter(t.input, t.output);
    const a = p.ask("Client ID: ");
    t.input.end();
    const err = await a.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PromptAborted);
    expect((err as PromptAborted).exitCode).toBe(130);
  });

  test("Ctrl+C aborts", async () => {
    const t = terminal();
    const p = readlinePrompter(t.input, t.output);
    const a = p.askSecret("Client Secret: ");
    t.input.write("\x03");
    await expect(a).rejects.toBeInstanceOf(PromptAborted);
  });
});

test("parseYesNo", () => {
  expect(parseYesNo("", true)).toBe(true);
  expect(parseYesNo(" ", false)).toBe(false);
  expect(parseYesNo("Yes", false)).toBe(true);
  expect(parseYesNo("n", true)).toBe(false);
  expect(parseYesNo("x", true)).toBeUndefined();
});
