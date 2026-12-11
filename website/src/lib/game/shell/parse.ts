/**
 * A small subset of shell syntax: words, quoting, $VAR expansion, pipes and
 * redirection. Enough for the pipelines ASM work actually uses
 * (`subfinder ... | httpx ... > live.txt`), and a clear message for the rest.
 */

export interface Redirect {
  /** 0 = stdin, 1 = stdout, 2 = stderr */
  fd: 0 | 1 | 2;
  /** A file name, "/dev/null", or "&1" (stderr into stdout). */
  target: string;
  append: boolean;
}

export interface Stage {
  argv: string[];
  redirects: Redirect[];
}

export type ParseResult =
  | { ok: true; stages: Stage[] }
  | { ok: false; error: string };

type Token =
  | { type: "word"; value: string }
  | { type: "op"; value: string };

const CHAINING_OPS = new Set(["&&", "||", ";", "&"]);

function expandVariable(
  input: string,
  at: number,
  env: Record<string, string>
): { value: string; end: number } | null {
  if (input[at + 1] === "{") {
    const close = input.indexOf("}", at + 2);
    if (close === -1) return null;
    const name = input.slice(at + 2, close);
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return null;
    return { value: env[name] ?? "", end: close + 1 };
  }
  const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(input.slice(at + 1));
  if (!match) return null;
  return { value: env[match[0]] ?? "", end: at + 1 + match[0].length };
}

function tokenize(
  input: string,
  env: Record<string, string>
): { tokens: Token[] } | { error: string } {
  const tokens: Token[] = [];
  let word = "";
  let inWord = false;
  let wordStart = 0;

  const startWord = (at: number) => {
    if (!inWord) {
      inWord = true;
      wordStart = at;
    }
  };
  const pushWord = () => {
    if (inWord) tokens.push({ type: "word", value: word });
    word = "";
    inWord = false;
  };

  let i = 0;
  while (i < input.length) {
    const c = input[i];

    if (c === " " || c === "\t" || c === "\n") {
      pushWord();
      i++;
      continue;
    }
    if (c === "#" && !inWord) break;

    if (c === "'") {
      const end = input.indexOf("'", i + 1);
      if (end === -1) {
        return { error: "bash: unexpected EOF while looking for matching `''" };
      }
      startWord(i);
      word += input.slice(i + 1, end);
      i = end + 1;
      continue;
    }

    if (c === '"') {
      startWord(i);
      i++;
      while (i < input.length && input[i] !== '"') {
        const ch = input[i];
        if (ch === "\\" && i + 1 < input.length && '"\\$`'.includes(input[i + 1])) {
          word += input[i + 1];
          i += 2;
          continue;
        }
        if (ch === "`") {
          return { error: "bash: command substitution isn't supported in this terminal" };
        }
        if (ch === "$") {
          if (input[i + 1] === "(") {
            return { error: "bash: command substitution isn't supported in this terminal" };
          }
          const expanded = expandVariable(input, i, env);
          if (expanded) {
            word += expanded.value;
            i = expanded.end;
            continue;
          }
        }
        word += ch;
        i++;
      }
      if (i >= input.length) {
        return { error: 'bash: unexpected EOF while looking for matching `"\'' };
      }
      i++;
      continue;
    }

    if (c === "\\") {
      startWord(i);
      if (i + 1 < input.length) word += input[i + 1];
      i += 2;
      continue;
    }

    if (c === "$") {
      if (input[i + 1] === "(") {
        return { error: "bash: command substitution isn't supported in this terminal" };
      }
      const expanded = expandVariable(input, i, env);
      startWord(i);
      if (expanded) {
        word += expanded.value;
        i = expanded.end;
      } else {
        word += c;
        i++;
      }
      continue;
    }

    if (c === "`") {
      return { error: "bash: command substitution isn't supported in this terminal" };
    }

    if (c === "|") {
      pushWord();
      if (input[i + 1] === "|") {
        tokens.push({ type: "op", value: "||" });
        i += 2;
      } else {
        tokens.push({ type: "op", value: "|" });
        i++;
      }
      continue;
    }

    if (c === "&") {
      pushWord();
      if (input[i + 1] === "&") {
        tokens.push({ type: "op", value: "&&" });
        i += 2;
      } else if (input[i + 1] === ">") {
        tokens.push({ type: "op", value: "&>" });
        i += 2;
      } else {
        tokens.push({ type: "op", value: "&" });
        i++;
      }
      continue;
    }

    if (c === ";") {
      pushWord();
      tokens.push({ type: "op", value: ";" });
      i++;
      continue;
    }

    if (c === ">") {
      // "2>" and "1>" redirect a numbered stream when the digit stands alone.
      let fd = "1";
      if (inWord && (word === "1" || word === "2") && i - wordStart === 1) {
        fd = word;
        word = "";
        inWord = false;
      } else {
        pushWord();
      }
      if (input[i + 1] === ">") {
        tokens.push({ type: "op", value: `${fd}>>` });
        i += 2;
      } else if (input[i + 1] === "&") {
        if (fd === "2" && input[i + 2] === "1") {
          tokens.push({ type: "op", value: "2>&1" });
          i += 3;
        } else {
          return { error: "bash: only 2>&1 is supported for redirecting one stream into another" };
        }
      } else {
        tokens.push({ type: "op", value: `${fd}>` });
        i++;
      }
      continue;
    }

    if (c === "<") {
      pushWord();
      if (input[i + 1] === "(") {
        return { error: "bash: process substitution <(...) isn't supported in this terminal" };
      }
      tokens.push({ type: "op", value: "<" });
      i++;
      continue;
    }

    if (c === "(" || c === ")") {
      return { error: `bash: syntax error near unexpected token \`${c}'` };
    }

    startWord(i);
    word += c;
    i++;
  }
  pushWord();
  return { tokens };
}

export function parseCommandLine(
  input: string,
  env: Record<string, string>
): ParseResult {
  const tokenized = tokenize(input, env);
  if ("error" in tokenized) return { ok: false, error: tokenized.error };

  const stages: Stage[] = [];
  let current: Stage = { argv: [], redirects: [] };
  let pending: Omit<Redirect, "target"> | null = null;

  for (const token of tokenized.tokens) {
    if (token.type === "word") {
      if (pending) {
        current.redirects.push({ ...pending, target: token.value });
        pending = null;
      } else {
        current.argv.push(token.value);
      }
      continue;
    }

    if (pending) {
      return { ok: false, error: `bash: syntax error near unexpected token \`${token.value}'` };
    }

    const op = token.value;
    if (CHAINING_OPS.has(op)) {
      return {
        ok: false,
        error: `This terminal runs one pipeline at a time. Run the commands separately, or chain tools with | instead of \`${op}'.`,
      };
    }
    if (op === "|") {
      if (current.argv.length === 0) {
        return { ok: false, error: "bash: syntax error near unexpected token `|'" };
      }
      stages.push(current);
      current = { argv: [], redirects: [] };
      continue;
    }
    if (op === "2>&1") {
      current.redirects.push({ fd: 2, target: "&1", append: false });
      continue;
    }
    if (op === "&>") {
      // Both streams to one file: record stdout, and send stderr after it.
      pending = { fd: 1, append: false };
      current.redirects.push({ fd: 2, target: "&1", append: false });
      continue;
    }
    if (op === "<") {
      pending = { fd: 0, append: false };
      continue;
    }
    const fd = op.startsWith("2") ? 2 : 1;
    pending = { fd, append: op.endsWith(">>") };
  }

  if (pending) {
    return { ok: false, error: "bash: syntax error near unexpected token `newline'" };
  }
  if (current.argv.length === 0) {
    if (stages.length > 0 || current.redirects.length > 0) {
      return { ok: false, error: "bash: syntax error near unexpected token `newline'" };
    }
    return { ok: true, stages: [] };
  }
  stages.push(current);
  return { ok: true, stages };
}
