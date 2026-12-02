import { describe, expect, it } from "vitest";
import { wrapLines } from "../src/render/wrap.js";

describe("wrapLines", () => {
  it("wraps on word boundaries", () => {
    expect(wrapLines("the quick brown fox jumps", 10)).toEqual(["the quick", "brown fox", "jumps"]);
  });

  it("keeps line breaks and blank lines between paragraphs", () => {
    expect(wrapLines("one\n\ntwo\r\nthree", 20)).toEqual(["one", "", "two", "three"]);
  });

  it("hard-breaks words longer than the width", () => {
    expect(wrapLines("a abcdefghijkl b", 5)).toEqual(["a", "abcde", "fghij", "kl b"]);
  });

  it("collapses runs of spaces and drops trailing blank lines", () => {
    expect(wrapLines("a   b\n\n", 10)).toEqual(["a b"]);
  });

  it("is empty for empty text", () => {
    expect(wrapLines("", 10)).toEqual([]);
  });
});
