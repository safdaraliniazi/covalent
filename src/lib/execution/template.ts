const TOKEN_RE = /\{\{\s*([^{}]+?)\s*\}\}/g;

// Reserved root used by the secrets vault: `{{secrets.NAME}}`. Kept as a
// constant so the resolver and the validation in `app/actions/secrets.ts`
// can't drift. Secret names follow a stricter grammar than node slugs and
// can't collide with one — slugs can't start with the literal "secrets" and
// also have that exact suffix unless a user names a node "secrets", in which
// case the secrets vault wins (documented behavior).
const SECRETS_NAMESPACE = "secrets";

export type StepContextEntry = {
  status: number;
  statusText: string;
  body: unknown;
  headers: Record<string, string>;
};

export type ResolverContext = Record<string, StepContextEntry>;

export type SecretsMap = Record<string, string>;

export type ResolveResult = {
  value: string;
  missing: string[];
};

/**
 * Replace `{{ ref.path.to.value }}` tokens in `input` against `ctx`.
 * Unresolved tokens are left in place and reported via `missing`.
 *
 * `ref` is the first dotted segment. Callers populate `ctx` with entries
 * keyed by BOTH the stable internal nodeId and the human-readable slug, so
 * either `{{n_xxx.body.id}}` or `{{LoginAPI.body.id}}` resolves to the same
 * step outcome.
 *
 * Supported path syntax:
 *   LoginAPI.body.users.0.email
 *   n_abc.body.users[0].email
 *   LoginAPI.status
 *   LoginAPI.statusText
 *   LoginAPI.headers.content-type
 *   secrets.STAGING_TOKEN
 */
export function resolveTemplate(
  input: string,
  ctx: ResolverContext,
  secrets: SecretsMap = {}
): ResolveResult {
  if (!input) return { value: input, missing: [] };
  const missing: string[] = [];
  const value = input.replace(TOKEN_RE, (full, raw: string) => {
    const ref = raw.trim();
    const resolved = lookup(ref, ctx, secrets);
    if (resolved === undefined) {
      missing.push(ref);
      return full;
    }
    return stringifyValue(resolved);
  });
  return { value, missing };
}

/** Return the list of `{{ ... }}` references inside the input string. */
export function scanReferences(input: string): string[] {
  if (!input) return [];
  return Array.from(input.matchAll(TOKEN_RE), (m) => m[1].trim());
}

function lookup(
  ref: string,
  ctx: ResolverContext,
  secrets: SecretsMap
): unknown {
  const dot = ref.indexOf(".");
  if (dot === -1) return undefined;
  const root = ref.slice(0, dot);
  const path = ref.slice(dot + 1);
  // `{{secrets.NAME}}` takes priority over a node named "secrets". The
  // namespace is reserved (see action validation), so the only way a node
  // ends up named "secrets" is a manual edit of the graph JSON.
  if (root === SECRETS_NAMESPACE) {
    return Object.prototype.hasOwnProperty.call(secrets, path)
      ? secrets[path]
      : undefined;
  }
  const entry = ctx[root];
  if (!entry) return undefined;
  return getPath(entry, path);
}

// Path resolver — intentionally simple. Splits on `.` (after rewriting
// `[N]` indexing into `.N`) and walks the resulting tokens with bracket
// indexing on the current value.
//
// Known limitations (acceptable trade-offs given the templating UX, not bugs
// worth complicating the grammar to fix):
//
//  1. Keys that contain a literal `.` are unreachable — `body.user.email`
//     can't address a payload of `{ "user.email": "x" }` because the dot
//     splits the path. Workaround: target the parent and use the value in
//     JS / a Code node if/when those land.
//
//  2. The `[N]` rewrite only matches `[\d+]`. `body[0][1]` works (rewritten
//     to `body.0.1`), but `body["0"]` or `body[-1]` does not — the brackets
//     fall through as literal characters and the lookup fails.
//
//  3. Indexing a non-array object with a numeric token returns whatever lives
//     at that string key (e.g. `{ "0": "x" }[".0"]` resolves), which is
//     desirable for `headers[0]` over `{ "0": "..." }` but means a numeric
//     token never disambiguates "array index" vs "stringy numeric key".
//
//  4. No support for negative indices, slices, wildcards, filters, or any
//     JSONPath-style syntax. The grammar is `name (.name | [N])*`.
function getPath(root: unknown, path: string): unknown {
  const tokens = path
    .replace(/\[(\d+)\]/g, ".$1")
    .split(".")
    .filter(Boolean);
  let current: unknown = root;
  for (const t of tokens) {
    if (current === null || current === undefined) return undefined;
    if (typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[t];
  }
  return current;
}

function stringifyValue(v: unknown): string {
  if (v === null || v === undefined) return String(v);
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
}
