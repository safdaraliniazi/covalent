// Strip secret values out of any string we're about to persist or stream.
// The Run table holds the resolved request and response so users can inspect
// failures — but with secrets templated in, the resolved bytes contain the
// live key. We replace the literal value, not the `{{secrets.X}}` token, so
// redaction also catches the case where the same string happens to appear in
// a response body (e.g. an echo endpoint returning the auth header back).

const PLACEHOLDER = "***";

/**
 * Replace every secret value occurrence inside `input` with `***`. Secrets
 * are scanned longest-first so a secret that contains another secret as a
 * substring doesn't partially leak via the shorter pass.
 */
export function redactSecrets(input: string, secrets: Record<string, string>): string {
  if (!input) return input;
  const values = Object.values(secrets)
    .filter((v) => v && v.length >= 4) // skip trivially-short values to avoid mangling unrelated text
    .sort((a, b) => b.length - a.length);
  if (values.length === 0) return input;

  let out = input;
  for (const v of values) {
    // String#replaceAll on a string argument is a literal replace — no regex
    // escaping needed, and no chance of the value being interpreted as a
    // regex special character.
    out = out.split(v).join(PLACEHOLDER);
  }
  return out;
}
