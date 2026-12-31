/** One `[[CURRENCIES]]` table from a `stellar.toml`. Only the fields we verify against. */
export interface TomlCurrency {
  code?: string;
  issuer?: string;
}

/** Cuts a trailing `# comment`, ignoring `#` inside quoted strings. */
function stripComment(line: string): string {
  let quote: string | null = null;
  for (let index = 0; index < line.length; index++) {
    const char = line.charAt(index);
    if (quote !== null) {
      if (char === '\\' && quote === '"') {
        index++;
      } else if (char === quote) {
        quote = null;
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '#') {
      return line.slice(0, index);
    }
  }
  return line;
}

function parseString(raw: string): string | undefined {
  const value = raw.trim();
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\(["\\])/g, '$1');
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1);
  }
  return undefined;
}

/**
 * Reads the `code` and `issuer` of every `[[CURRENCIES]]` table in a `stellar.toml`.
 *
 * This is a small, forgiving reader for the one table SEP-0001 verification needs, not a
 * full TOML parser: it understands table headers, `key = "value"` pairs with basic or
 * literal strings, and comments. Anything else is ignored rather than thrown on.
 */
export function parseCurrencies(toml: string): TomlCurrency[] {
  const currencies: TomlCurrency[] = [];
  let current: TomlCurrency | null = null;

  for (const rawLine of toml.split(/\r?\n/)) {
    const line = stripComment(rawLine).trim();
    if (line === '') continue;

    if (line.startsWith('[')) {
      if (/^\[\[\s*CURRENCIES\s*\]\]$/.test(line)) {
        current = {};
        currencies.push(current);
      } else {
        current = null;
      }
      continue;
    }

    if (current === null) continue;
    const separator = line.indexOf('=');
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim();
    const value = parseString(line.slice(separator + 1));
    if (value === undefined) continue;
    if (key === 'code') current.code = value;
    if (key === 'issuer') current.issuer = value;
  }

  return currencies;
}

/** True when the list holds an entry with exactly this code AND this issuer. */
export function hasCurrency(currencies: TomlCurrency[], code: string, issuer: string): boolean {
  return currencies.some((currency) => currency.code === code && currency.issuer === issuer);
}
