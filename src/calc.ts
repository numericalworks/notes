/**
 * Block calculator for `calc` fenced code blocks.
 *
 * Each line is evaluated in order and the result is shown beside it. The syntax
 * follows Logseq's calculator: arithmetic, `^`, `!`, `mod`, functions, `PI`/`E`,
 * comments starting with `#`, and `:hex`/`:oct`/`:bin`/`:dec` and `:format`
 * directives. The previous result is available as `ans`.
 */

import { escapeHtml } from "./html";

const NUMBER_PATTERN =
  /^(?:0[xX][0-9a-fA-F]+|0[bB][01]+|0[oO][0-7]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/;
const IDENT_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*/;
const ASSIGN_PATTERN = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)\s*(.*)$/;
const RESERVED_CONSTANTS = new Set(["PI", "E"]);

const FUNCTIONS: Record<string, (value: number) => number> = {
  sqrt: Math.sqrt,
  log: Math.log10,
  ln: Math.log,
  exp: Math.exp,
  abs: Math.abs,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
};

type FormatMode = "normal" | "fixed" | "scientific" | "fraction" | "improper";

interface FormatState {
  mode: FormatMode;
  parameter: number;
}

interface CalcState {
  variables: Map<string, number>;
  ans: number;
  hasAns: boolean;
  base: number;
  format: FormatState;
}

type Token =
  | { type: "number"; value: number }
  | { type: "ident"; value: string }
  | { type: "op"; value: string }
  | { type: "eof" };

export type CalcLineKind = "blank" | "comment" | "directive" | "calculation";

export interface CalcLine {
  kind: CalcLineKind;
  source: string;
  comment: string;
  result: string | null;
  error: string | null;
}

class CalcError extends Error {}

function parseNumber(raw: string): number {
  if (/^0[xX]/.test(raw)) return parseInt(raw.slice(2), 16);
  if (/^0[bB]/.test(raw)) return parseInt(raw.slice(2), 2);
  if (/^0[oO]/.test(raw)) return parseInt(raw.slice(2), 8);
  return Number(raw);
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;

  while (index < source.length) {
    const char = source[index]!;
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    const rest = source.slice(index);
    const number = NUMBER_PATTERN.exec(rest);
    if (number) {
      const raw = number[0];
      tokens.push({ type: "number", value: parseNumber(raw) });
      index += raw.length;
      continue;
    }

    const identifier = IDENT_PATTERN.exec(rest);
    if (identifier) {
      tokens.push({ type: "ident", value: identifier[0] });
      index += identifier[0].length;
      continue;
    }

    if ("+-*/^!%(),".includes(char)) {
      tokens.push({ type: "op", value: char });
      index += 1;
      continue;
    }

    throw new CalcError(`Unexpected character "${char}"`);
  }

  tokens.push({ type: "eof" });
  return tokens;
}

function describeToken(token: Token): string {
  if (token.type === "number") return `number ${token.value}`;
  if (token.type === "ident") return `"${token.value}"`;
  if (token.type === "op") return `"${token.value}"`;
  return "end of expression";
}

class Parser {
  private index = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly state: CalcState,
  ) {}

  parse(): number {
    const value = this.parseExpression();
    const token = this.peek();
    if (token.type !== "eof") throw new CalcError(`Unexpected ${describeToken(token)}`);
    return value;
  }

  private peek(): Token {
    return this.tokens[this.index]!;
  }

  private next(): Token {
    const token = this.tokens[this.index]!;
    if (token.type !== "eof") this.index += 1;
    return token;
  }

  private matchOp(value: string): boolean {
    const token = this.peek();
    if (token.type === "op" && token.value === value) {
      this.index += 1;
      return true;
    }
    return false;
  }

  private matchWord(value: string): boolean {
    const token = this.peek();
    if (token.type === "ident" && token.value.toLowerCase() === value) {
      this.index += 1;
      return true;
    }
    return false;
  }

  private expectOp(value: string): void {
    if (!this.matchOp(value)) throw new CalcError(`Expected "${value}"`);
  }

  private parseExpression(): number {
    let value = this.parseTerm();
    for (;;) {
      if (this.matchOp("+")) value += this.parseTerm();
      else if (this.matchOp("-")) value -= this.parseTerm();
      else return value;
    }
  }

  private parseTerm(): number {
    let value = this.parseUnary();
    for (;;) {
      if (this.matchOp("*")) value *= this.parseUnary();
      else if (this.matchOp("/")) {
        const divisor = this.parseUnary();
        if (divisor === 0) throw new CalcError("Division by zero");
        value /= divisor;
      } else if (this.matchOp("%") || this.matchWord("mod")) {
        const divisor = this.parseUnary();
        if (divisor === 0) throw new CalcError("Division by zero");
        value %= divisor;
      } else {
        return value;
      }
    }
  }

  private parseUnary(): number {
    if (this.matchOp("+")) return this.parseUnary();
    if (this.matchOp("-")) return -this.parseUnary();
    return this.parsePower();
  }

  private parsePower(): number {
    const base = this.parsePostfix();
    if (this.matchOp("^")) {
      const exponent = this.parseUnary();
      const result = Math.pow(base, exponent);
      if (Number.isNaN(result)) throw new CalcError("Result is not a real number");
      return result;
    }
    return base;
  }

  private parsePostfix(): number {
    let value = this.parsePrimary();
    while (this.matchOp("!")) value = factorial(value);
    return value;
  }

  private parsePrimary(): number {
    const token = this.peek();

    if (token.type === "number") {
      this.next();

      // Mixed number: `2 1/2` means 2 + 1/2.
      const numerator = this.peek();
      const slash = this.tokens[this.index + 1];
      const denominator = this.tokens[this.index + 2];
      if (
        numerator.type === "number" &&
        slash?.type === "op" &&
        slash.value === "/" &&
        denominator?.type === "number"
      ) {
        this.next();
        this.next();
        this.next();
        if (denominator.value === 0) throw new CalcError("Division by zero");
        return token.value + numerator.value / denominator.value;
      }

      return token.value;
    }

    if (token.type === "op" && token.value === "(") {
      this.next();
      const value = this.parseExpression();
      this.expectOp(")");
      return value;
    }

    if (token.type === "ident") {
      this.next();

      if (this.matchOp("(")) {
        const argument = this.parseExpression();
        this.expectOp(")");
        const fn = FUNCTIONS[token.value];
        if (!fn) throw new CalcError(`Unknown function "${token.value}"`);
        const result = fn(argument);
        if (Number.isNaN(result)) {
          throw new CalcError(`"${token.value}" is not defined for ${formatNormal(argument, 16)}`);
        }
        return result;
      }

      if (token.value === "PI") return Math.PI;
      if (token.value === "E") return Math.E;

      if (token.value.toLowerCase() === "ans") {
        if (!this.state.hasAns) throw new CalcError("ans is not defined yet");
        return this.state.ans;
      }

      const value = this.state.variables.get(token.value);
      if (value === undefined) throw new CalcError(`Unknown variable "${token.value}"`);
      return value;
    }

    throw new CalcError(
      token.type === "eof" ? "Unexpected end of expression" : `Unexpected ${describeToken(token)}`,
    );
  }
}

function factorial(value: number): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new CalcError("Factorial requires a non-negative integer");
  }
  if (value > 170) throw new CalcError("Factorial is too large");

  let result = 1;
  for (let i = 2; i <= value; i += 1) result *= i;
  return result;
}

function significantDigits(text: string): number {
  const mantissa = text.replace(/^-/, "").split(/[eE]/)[0] ?? "";
  return mantissa.replace(".", "").replace(/^0+/, "").replace(/0+$/, "").length;
}

function formatNormal(value: number, precision: number): string {
  if (value === 0) return "0";

  const significant = Math.min(Math.max(Math.trunc(precision), 1), 21);
  // Prefer JavaScript's shortest round-trip representation; only round when it
  // carries more digits than requested (e.g. 0.1 + 0.2 -> 0.30000000000000004).
  const shortest = value.toString();
  if (significantDigits(shortest) <= significant) return shortest === "-0" ? "0" : shortest;

  const rounded = Number(value.toPrecision(significant)).toString();
  return rounded === "-0" ? "0" : rounded;
}

function formatFixed(value: number, places: number): string {
  const text = value.toFixed(places);
  return Number(text) === 0 && text.startsWith("-") ? text.slice(1) : text;
}

function formatScientific(value: number, places: number): string {
  const text = value.toExponential(places);
  return Number(text) === 0 && text.startsWith("-") ? text.slice(1) : text;
}

function formatInBase(value: number, base: number): string {
  if (!Number.isInteger(value)) return formatNormal(value, 16);
  const sign = value < 0 ? "-" : "";
  const digits = Math.abs(value).toString(base).toUpperCase();
  const prefix = base === 16 ? "0x" : base === 8 ? "0o" : base === 2 ? "0b" : "";
  return `${sign}${prefix}${digits}`;
}

function bestFraction(value: number, maxDenominator: number): { numerator: number; denominator: number } {
  const sign = value < 0 ? -1 : 1;
  let x = Math.abs(value);
  let previousNumerator = 0;
  let numerator = 1;
  let previousDenominator = 1;
  let denominator = 0;

  for (let i = 0; i < 64; i += 1) {
    const whole = Math.floor(x);
    const nextNumerator = whole * numerator + previousNumerator;
    const nextDenominator = whole * denominator + previousDenominator;
    if (nextDenominator > maxDenominator) break;

    previousNumerator = numerator;
    numerator = nextNumerator;
    previousDenominator = denominator;
    denominator = nextDenominator;

    const remainder = x - whole;
    if (remainder < Number.EPSILON) break;
    x = 1 / remainder;
  }

  if (denominator === 0) return { numerator: 0, denominator: 1 };
  return { numerator: sign * numerator, denominator };
}

function formatFraction(value: number, maxDenominator: number, improper: boolean): string {
  const { numerator, denominator } = bestFraction(value, maxDenominator);

  // A nonzero value rounded to 0/1 means no usable fraction exists at this limit.
  if (numerator === 0 && value !== 0) return formatNormal(value, 16);
  if (denominator === 1) return String(numerator);
  if (improper) return `${numerator}/${denominator}`;

  const sign = numerator < 0 ? "-" : "";
  const absolute = Math.abs(numerator);
  const whole = Math.floor(absolute / denominator);
  const remainder = absolute % denominator;
  if (whole === 0) return `${sign}${remainder}/${denominator}`;
  if (remainder === 0) return `${sign}${whole}`;
  return `${sign}${whole} ${remainder}/${denominator}`;
}

function formatValue(value: number, state: CalcState): string {
  if (state.base !== 10) {
    if (Number.isInteger(value)) return formatInBase(value, state.base);
    return formatNormal(value, 16);
  }

  switch (state.format.mode) {
    case "fixed":
      return formatFixed(value, state.format.parameter);
    case "scientific":
      return formatScientific(value, state.format.parameter);
    case "fraction":
      return formatFraction(value, state.format.parameter, false);
    case "improper":
      return formatFraction(value, state.format.parameter, true);
    case "normal":
    default:
      return formatNormal(value, state.format.parameter);
  }
}

function applyFormat(args: string[], state: CalcState): string | null {
  const modes: Record<string, FormatMode> = {
    norm: "normal",
    normal: "normal",
    fix: "fixed",
    fixed: "fixed",
    sci: "scientific",
    scientific: "scientific",
    frac: "fraction",
    fraction: "fraction",
    imp: "improper",
    improper: "improper",
  };

  const mode = modes[(args[0] ?? "").toLowerCase()];
  if (!mode) return "Usage: :format norm|fix|sci|frac|imp [parameter]";

  const raw = args[1];
  const parsed = raw === undefined ? undefined : Number(raw);
  const parameter = parsed !== undefined && Number.isInteger(parsed) ? parsed : undefined;

  switch (mode) {
    case "normal": {
      const precision = raw === undefined ? 16 : parameter;
      if (precision === undefined || precision < 1 || precision > 21) {
        return ":format norm needs a precision from 1 to 21";
      }
      state.format = { mode, parameter: precision };
      return null;
    }
    case "fixed": {
      if (parameter === undefined || parameter < 0 || parameter > 100) {
        return ":format fix needs decimal places from 0 to 100";
      }
      state.format = { mode, parameter };
      return null;
    }
    case "scientific": {
      const places = raw === undefined ? 6 : parameter;
      if (places === undefined || places < 0 || places > 100) {
        return ":format sci needs decimal places from 0 to 100";
      }
      state.format = { mode, parameter: places };
      return null;
    }
    case "fraction":
    case "improper": {
      const maxDenominator = raw === undefined ? 4095 : parameter;
      if (maxDenominator === undefined || maxDenominator < 1) {
        return ":format frac needs a positive maximum denominator";
      }
      state.format = { mode, parameter: maxDenominator };
      return null;
    }
  }
}

function applyDirective(source: string, state: CalcState): string | null {
  const match = /^:([A-Za-z]+)(?:\s+(.*))?$/.exec(source);
  if (!match) return "Unknown directive";

  const name = match[1]!.toLowerCase();
  const args = (match[2] ?? "").trim().split(/\s+/).filter(Boolean);

  switch (name) {
    case "bin":
      state.base = 2;
      return null;
    case "oct":
      state.base = 8;
      return null;
    case "hex":
      state.base = 16;
      return null;
    case "dec":
      state.base = 10;
      return null;
    case "base": {
      const base = Number(args[0]);
      if (!Number.isInteger(base) || base < 2 || base > 36) {
        return ":base needs an integer from 2 to 36";
      }
      state.base = base;
      return null;
    }
    case "format":
    case "fmt":
      return applyFormat(args, state);
    default:
      return `Unknown directive ":${name}"`;
  }
}

function splitComment(line: string): { code: string; comment: string } {
  const index = line.indexOf("#");
  if (index === -1) return { code: line, comment: "" };
  return { code: line.slice(0, index), comment: line.slice(index).trimEnd() };
}

function evaluateExpression(source: string, state: CalcState): number {
  return new Parser(tokenize(source), state).parse();
}

function evaluateLine(line: string, state: CalcState): CalcLine {
  const { code, comment } = splitComment(line);
  const source = code.trim();

  if (!source) {
    return {
      kind: comment ? "comment" : "blank",
      source: "",
      comment,
      result: null,
      error: null,
    };
  }

  if (source.startsWith(":")) {
    return {
      kind: "directive",
      source,
      comment,
      result: null,
      error: applyDirective(source, state),
    };
  }

  const assignment = ASSIGN_PATTERN.exec(source);
  try {
    if (assignment) {
      const name = assignment[1]!;
      if (RESERVED_CONSTANTS.has(name)) throw new CalcError(`${name} is a constant`);
      if (FUNCTIONS[name]) throw new CalcError(`${name} is a function`);
    }

    const expression = assignment ? assignment[2]! : source;
    if (!expression.trim()) throw new CalcError("Missing expression");

    let value = evaluateExpression(expression, state);
    value = value === 0 ? 0 : value;
    if (!Number.isFinite(value)) throw new CalcError("Result is not finite");

    if (assignment) state.variables.set(assignment[1]!, value);
    state.ans = value;
    state.hasAns = true;

    return {
      kind: "calculation",
      source,
      comment,
      result: formatValue(value, state),
      error: null,
    };
  } catch (error) {
    return {
      kind: "calculation",
      source,
      comment,
      result: null,
      error: error instanceof CalcError ? error.message : String(error),
    };
  }
}

export function evaluateCalc(source: string): CalcLine[] {
  const state: CalcState = {
    variables: new Map(),
    ans: 0,
    hasAns: false,
    base: 10,
    format: { mode: "normal", parameter: 16 },
  };

  return source.split(/\r?\n/).map((line) => evaluateLine(line, state));
}

function renderLine(line: CalcLine): string {
  if (line.kind === "blank") return '<div class="md-calc-gap" aria-hidden="true"></div>';

  const source = line.source ? `<code class="md-calc-source">${escapeHtml(line.source)}</code>` : "";
  const comment = line.comment ? `<span class="md-calc-comment">${escapeHtml(line.comment)}</span>` : "";
  const input = `<span class="md-calc-input">${source}${comment}</span>`;

  if (line.kind === "comment" || line.kind === "directive") {
    const error = line.error ? `<span class="md-calc-error">${escapeHtml(line.error)}</span>` : "";
    return `<div class="md-calc-line is-note${line.error ? " has-error" : ""}">${input}${error}</div>`;
  }

  const output = line.error
    ? `<span class="md-calc-error">${escapeHtml(line.error)}</span>`
    : `<span class="md-calc-eq" aria-hidden="true">=</span><code class="md-calc-value">${escapeHtml(line.result ?? "")}</code>`;

  return `<div class="md-calc-line${line.error ? " has-error" : ""}">${input}<span class="md-calc-output">${output}</span></div>`;
}

export function renderCalcBlock(source: string): string {
  const rows = evaluateCalc(source).map(renderLine).join("");
  return `<div class="md-calc" role="group" aria-label="Calculator">${rows}</div>`;
}
