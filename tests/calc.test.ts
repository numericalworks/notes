import { describe, expect, test } from "bun:test";
import { evaluateCalc, renderCalcBlock } from "../src/calc";

function resultOf(source: string): string | null {
  const lines = evaluateCalc(source).filter((line) => line.kind === "calculation");
  const last = lines[lines.length - 1]!;
  expect(last.error).toBeNull();
  return last.result;
}

describe("calculator expressions", () => {
  test("basic arithmetic", () => {
    expect(resultOf("5 + 7")).toBe("12");
    expect(resultOf("1 + 2 * (3 - 4)")).toBe("-1");
    expect(resultOf("(2 + 13) / (17 + 23)")).toBe("0.375");
  });

  test("powers and unary minus", () => {
    expect(resultOf("3 ^ 3")).toBe("27");
    expect(resultOf("2 ^ 3 ^ 2")).toBe("512");
    expect(resultOf("-3 ^ 2")).toBe("-9");
    expect(resultOf("(-3) ^ 2")).toBe("9");
    expect(resultOf("2 ^ -3")).toBe("0.125");
  });

  test("factorial and modulo", () => {
    expect(resultOf("4!")).toBe("24");
    expect(resultOf("10! / (4! * 6!)")).toBe("210");
    expect(resultOf("42 mod 5")).toBe("2");
    expect(resultOf("3.75 mod 1.5")).toBe("0.75");
  });

  test("scientific functions and constants", () => {
    expect(resultOf("sqrt(20.25)")).toBe("4.5");
    expect(resultOf("log(1000)")).toBe("3");
    expect(resultOf("ln(E)")).toBe("1");
    expect(resultOf("abs(-7)")).toBe("7");
    expect(resultOf("sin(PI/2)")).toBe("1");
    expect(resultOf("cos(PI)")).toBe("-1");
    const asin = resultOf("asin(-0.5)");
    expect(asin).not.toBeNull();
    expect(Math.abs(Number(asin) + Math.PI / 6)).toBeLessThan(1e-12);
  });

  test("mixed numbers", () => {
    expect(resultOf("2 1/2 * 3 3/8 - 1 1/4")).toBe("7.1875");
  });

  test("variables and ans", () => {
    const lines = evaluateCalc("a = 3\nb = 5\nc = b ^ a\nans * 2\nans");
    expect(lines.map((line) => line.result)).toEqual(["3", "5", "125", "250", "250"]);
  });

  test("numbers may be written in other bases", () => {
    expect(resultOf("0x10 + 0x10")).toBe("32");
    expect(resultOf("0b1110")).toBe("14");
    expect(resultOf("0o20")).toBe("16");
  });
});

describe("calculator directives and comments", () => {
  test("comments and blank lines", () => {
    const lines = evaluateCalc("5 + 7 # add\n# just a note\n\n9");
    expect(lines[0]).toMatchObject({
      kind: "calculation",
      source: "5 + 7",
      comment: "# add",
      result: "12",
    });
    expect(lines[1]).toMatchObject({ kind: "comment", source: "", comment: "# just a note" });
    expect(lines[2]!.kind).toBe("blank");
    expect(lines[3]!.result).toBe("9");
  });

  test("base directives", () => {
    const lines = evaluateCalc(":hex\n255\n:oct\n8\n:bin\n5\n:dec\n10");
    expect(lines[1]!.result).toBe("0xFF");
    expect(lines[3]!.result).toBe("0o10");
    expect(lines[5]!.result).toBe("0b101");
    expect(lines[7]!.result).toBe("10");
  });

  test("format directives", () => {
    expect(resultOf(":format fix 2\n1/3")).toBe("0.33");
    expect(resultOf(":format sci 2\n123")).toBe("1.23e+2");
    expect(resultOf(":format norm 5\n1/3")).toBe("0.33333");
    expect(resultOf(":format frac\n3.75")).toBe("3 3/4");
    expect(resultOf(":format imp\n3.75")).toBe("15/4");
    expect(resultOf(":format frac\n-3.75")).toBe("-3 3/4");
    expect(resultOf(":format frac\n0.5")).toBe("1/2");
  });

  test("invalid directives report an error", () => {
    expect(evaluateCalc(":format fix")[0]!.error).toBe(":format fix needs decimal places from 0 to 100");
    expect(evaluateCalc(":nope")[0]!.error).toBe('Unknown directive ":nope"');
  });
});

describe("calculator errors", () => {
  test("errors do not stop later lines", () => {
    const lines = evaluateCalc("a = 1\n1 / 0\nans + 1\nunknown + 1\na + 1");
    expect(lines[1]!.error).toBe("Division by zero");
    expect(lines[2]!.result).toBe("2");
    expect(lines[3]!.error).toBe('Unknown variable "unknown"');
    expect(lines[4]!.result).toBe("2");
  });

  test("ans is undefined before the first result", () => {
    expect(evaluateCalc("ans + 1")[0]!.error).toBe("ans is not defined yet");
  });

  test("assignments cannot replace constants or functions", () => {
    expect(evaluateCalc("PI = 3")[0]!.error).toBe("PI is a constant");
    expect(evaluateCalc("sin = 3")[0]!.error).toBe("sin is a function");
    expect(evaluateCalc("x =")[0]!.error).toBe("Missing expression");
  });

  test("unknown characters are reported", () => {
    expect(evaluateCalc("1 < 2")[0]!.error).toBe('Unexpected character "<"');
  });
});

describe("calculator rendering", () => {
  test("renders each line with its result", () => {
    const html = renderCalcBlock("a = 3\nb = 5\nc = b ^ a");
    expect(html).toContain('role="group" aria-label="Calculator"');
    expect(html).toContain('<code class="md-calc-source">a = 3</code>');
    expect(html).toContain('<code class="md-calc-value">125</code>');
    expect(html).toContain('<span class="md-calc-eq" aria-hidden="true">=</span>');
  });

  test("keeps comments separate and escapes markup", () => {
    const html = renderCalcBlock("# <script>alert(1)</script>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('<span class="md-calc-comment">');
  });

  test("shows errors in the result column", () => {
    const html = renderCalcBlock("1 / 0");
    expect(html).toContain('<span class="md-calc-error">Division by zero</span>');
    expect(html).toContain("has-error");
  });
});
