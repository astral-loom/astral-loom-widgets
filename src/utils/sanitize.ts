/**
 * Sanitizers for untrusted values the widgets render: icon URLs from asset
 * metadata, and on-chain strings such as memos, asset codes and descriptions.
 */

// Browsers drop ASCII tab, newline and carriage return anywhere in a URL and
// trim leading C0 controls and spaces, so a scheme can be split across them
// ("java\tscript:"). Remove them before the scheme is judged.
// eslint-disable-next-line no-control-regex
const URL_IGNORED_CHARACTERS = /[\u0000-\u001F\u007F]/g;

/**
 * Returns a URL safe to use as an `<img src>`, or `null` when it must not be used.
 *
 * Only two forms pass: an absolute `https:` URL, and a same-origin path that
 * starts with a single `/`. Every other scheme is refused, which covers the
 * script-bearing JavaScript and VBScript schemes, every `data:` URL
 * including `data:image/svg+xml`, plain `http:`, and protocol-relative
 * `//host` URLs whose scheme the page would choose.
 */
export function sanitizeImageUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const cleaned = url.replace(URL_IGNORED_CHARACTERS, '').trim();
  if (!cleaned) return null;

  if (cleaned.startsWith('/')) {
    // "//host" and "/\host" are protocol-relative in browsers, not paths.
    if (cleaned.startsWith('//') || cleaned.startsWith('/\\')) return null;
    return cleaned;
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }
  return parsed.protocol === 'https:' ? parsed.href : null;
}

// Explicit embeddings and overrides (U+202A..U+202E), isolates (U+2066..U+2069)
// and the implicit marks (U+200E, U+200F, U+061C): each can reorder how the
// surrounding text is displayed, which is how a memo or asset code is spoofed.
const BIDI_CONTROLS = /[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/g;

// C0 and C1 control characters plus DEL. A tab or line break becomes a space
// so words do not run together; the rest are removed.
// eslint-disable-next-line no-control-regex
const LINE_BREAKS = /[\t\n\r\u000B\u000C\u0085\u2028\u2029]+/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F]/g;

/**
 * Prepares an untrusted string for display as plain text.
 *
 * Strips BiDi embedding, override, isolate and mark characters and control
 * characters, turns line breaks into single spaces, and trims the result.
 * When `maxLength` is given, the text is cut to that many code points (so a
 * surrogate pair is never split) and ends in an ellipsis if anything was cut.
 * React already escapes markup, so this is about what the reader sees, not
 * about HTML injection.
 */
export function sanitizeDisplayText(text: unknown, maxLength?: number): string {
  if (typeof text !== 'string') return '';
  const cleaned = text
    .replace(BIDI_CONTROLS, '')
    .replace(LINE_BREAKS, ' ')
    .replace(CONTROL_CHARACTERS, '')
    .trim();

  if (maxLength === undefined || !Number.isFinite(maxLength)) return cleaned;
  const limit = Math.max(0, Math.trunc(maxLength));
  const codePoints = Array.from(cleaned);
  if (codePoints.length <= limit) return cleaned;
  if (limit === 0) return '';
  return `${codePoints
    .slice(0, limit - 1)
    .join('')
    .trimEnd()}\u2026`;
}
