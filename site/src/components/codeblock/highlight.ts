import { classic, fade, type Segment, type TorphPlugin } from "torph";

export type Kind =
  | "comment"
  | "string"
  | "keyword"
  | "number"
  | "tag"
  | "type"
  | "function"
  | "punctuation";

export const KINDS: readonly Kind[] = [
  "comment",
  "string",
  "keyword",
  "number",
  "tag",
  "type",
  "function",
  "punctuation",
];

const KEYWORDS = new Set(
  `as async await break case catch class const continue default delete do else export extends false finally for from function if import in instanceof let new null of return static super switch this throw true try type typeof undefined var void while yield`.split(
    " ",
  ),
);

// Tried in order at each point: a comment or string swallows anything that looks like code inside it.
const RULES: [Kind | "word" | undefined, RegExp][] = [
  ["comment", /\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/y],
  ["string", /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/y],
  ["tag", /(?<=<\/?)[A-Za-z][\w.-]*/y],
  ["number", /\d[\d_]*(?:\.\d+)?\b/y],
  ["word", /[A-Za-z_$][\w$]*/y],
  ["punctuation", /[{}()[\];,.<>/=:?!+\-*&|]/y],
  [undefined, /\s|[^\s\w$]+|[\w$]+/y],
];

const wordKind = (word: string, next: string | undefined): Kind | undefined =>
  KEYWORDS.has(word)
    ? "keyword"
    : next === "("
      ? "function"
      : /^[A-Z]/.test(word)
        ? "type"
        : undefined;

/** One piece of code: no space inside it, so the morph can cut on the same lines a layout would. */
export type Token = { string: string; kind?: Kind };

export function tokenize(code: string): Token[] {
  const out: Token[] = [];
  for (let at = 0; at < code.length; ) {
    for (const [rule, pattern] of RULES) {
      pattern.lastIndex = at;
      const match = pattern.exec(code)?.[0];
      if (!match) continue;
      at += match.length;
      const kind = rule === "word" ? wordKind(match, code[at]) : rule;
      // A comment or string with spaces in it is drawn as its words, each in its colour.
      for (const string of match.split(/(\s)/))
        if (string)
          out.push(/^\s$/.test(string) ? { string } : { string, kind });
      break;
    }
  }
  return out;
}

/** Longest common subsequence of two lists, as index pairs in order. */
function common(a: string[], b: string[]): [number, number][] {
  const dp = a.map(() => new Array<number>(b.length + 1).fill(0));
  dp.push(new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i]![j] =
        a[i] === b[j]
          ? dp[i + 1]![j + 1]! + 1
          : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) i++;
    else j++;
  }
  return pairs;
}

/** Neighbours of one colour as one box, a space riding with the token before it: fewer boxes to measure and move. */
function pieces(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (const { string, kind } of tokens) {
    const last = out[out.length - 1];
    const space = /^[^\S\n]$/.test(string);
    if (
      last &&
      string !== "\n" &&
      last.string !== "\n" &&
      (space || kind === last.kind)
    )
      last.string += string;
    else out.push({ string, kind: space ? undefined : kind });
  }
  return out.map(({ string, kind }) => ({
    string: string.replace(/[^\S\n]/g, " "),
    kind,
  }));
}

const FADE = fade().animate.text;

/**
 * Code in its colours as it morphs: each run of one colour is a box whose kind its colour keys off,
 * kept at rest so the colours stay, and matched run for run so shared code slides.
 */
export const highlight = (): TorphPlugin => ({
  ...classic(),
  name: "highlight",
  boxes: () => true,
  kinds: {
    ...classic().kinds,
    ...Object.fromEntries(KINDS.map((kind) => [kind, FADE])),
  },
  whole: (value, { previous, id }) => {
    const next = pieces(tokenize(value));
    const kept = new Map(
      common(
        previous.map((s) => s.string),
        next.map((t) => t.string),
      ).map(([o, n]) => [n, previous[o]!.id]),
    );
    return next.map(
      (token, i): Segment => ({ ...token, id: kept.get(i) ?? id() }),
    );
  },
});
