/// <reference types="vite/client" />
import { v } from "convex/values";
import { describe, expect, test } from "vitest";

/**
 * Arguments no public function takes: whose secrets, under which keyring,
 * for what purpose and up to when are decided on the server.
 */
const FORBIDDEN_ARGS = new Set([
  "group",
  "tenant",
  "keyring",
  "userId",
  "user",
  "person",
  "purpose",
  "before",
  "owner",
]);

/** Fields no public function returns: a value or a data key. */
const FORBIDDEN_RETURNS = new Set(["value", "dek", "key", "plaintext"]);

type Registered = {
  isPublic?: boolean;
  exportArgs?: () => string;
  exportReturns?: () => string;
};

/**
 * Every field name in an exported validator, nested objects included, and
 * `<any>` for each part that could hold anything.
 */
function fieldNames(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const n of node) fieldNames(n, out);
  } else if (node && typeof node === "object") {
    const obj = node as Record<string, unknown>;
    if (obj.type === "any") out.push("<any>");
    if (obj.type === "object" && obj.value && typeof obj.value === "object") {
      for (const [name, field] of Object.entries(obj.value)) {
        out.push(name);
        fieldNames(field, out);
      }
    } else {
      for (const value of Object.values(obj)) fieldNames(value, out);
    }
  }
  return out;
}

/** What is wrong with a function's exported returns validator. */
function badReturns(exported: unknown): string[] {
  if (exported === null) return ["<no returns validator>"];
  return fieldNames(exported).filter(
    (f) => FORBIDDEN_RETURNS.has(f) || f === "<any>",
  );
}

const found = import.meta.glob<Record<string, unknown>>("./**/*.ts");
const sources = import.meta.glob<string>("./**/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});
// Function modules only: not tests, test setup, generated code or configs.
const isModule = (path: string) =>
  !/\.test\.ts$|test\.setup\.ts$|convex\.config\.ts$|auth\.config\.ts$|_generated\//.test(
    path,
  );

async function publicFunctions() {
  const out: { name: string; args: string[]; returns: unknown }[] = [];
  for (const [path, load] of Object.entries(found)) {
    if (!isModule(path)) continue;
    const mod = await load();
    for (const [name, fn] of Object.entries(mod)) {
      const reg = fn as Registered;
      if (reg?.isPublic !== true || typeof reg.exportArgs !== "function") {
        continue;
      }
      const args = JSON.parse(reg.exportArgs());
      out.push({
        name: `${path.slice(2, -3)}.${name}`,
        // No args validator at all: anything could be passed, so it fails.
        args: args?.type === "any" ? ["<no args validator>"] : fieldNames(args),
        returns: JSON.parse(reg.exportReturns?.() ?? "null"),
      });
    }
  }
  return out;
}

/** Sanity: the scans really see the app's public surface. */
const PUBLIC = [
  "activity.myActivity",
  "auth.signUpWithUsernamePassword",
  "check.runCheck",
  "release.releaseAndOpen",
  "rotate.rotateMyKey",
  "secrets.deleteAll",
  "secrets.deleteSecret",
  "secrets.listSecrets",
  "secrets.putSecret",
  "stored.storedRecords",
  "use.checkValue",
  "users.me",
];

/** The public functions Convex Auth builds: no builder call of ours. */
const FROM_CONVEX_AUTH = [
  "auth.isAuthenticated",
  "auth.refreshSession",
  "auth.signOut",
  "auth.signUpWithUsernamePassword",
];

/** Each public builder call in a module's source. */
const builderCalls = (source: string) => [
  ...source.matchAll(/(?<![.\w])(?:query|mutation|action)\(/g),
];

/**
 * Each public builder call whose handler is not wrapped in `surface`. A
 * call runs to its closing `});` or to the next builder call.
 */
function unsurfaced(path: string, source: string): string[] {
  const calls = builderCalls(source);
  return calls.flatMap((call, i) => {
    const at = call.index;
    const close = source.indexOf("\n});", at);
    const end = Math.min(
      close === -1 ? source.length : close,
      calls[i + 1]?.index ?? source.length,
    );
    if (/\bhandler:\s*surface\(/.test(source.slice(at, end))) return [];
    return [`${path}: ${source.slice(at, source.indexOf("\n", at))}`];
  });
}

describe("safety", () => {
  test("no public function takes a group, tenant, keyring, person, purpose or before", async () => {
    const fns = await publicFunctions();
    expect(fns.map((f) => f.name)).toEqual(expect.arrayContaining(PUBLIC));
    for (const fn of fns) {
      const bad = fn.args.filter(
        (a) => FORBIDDEN_ARGS.has(a) || a === "<no args validator>",
      );
      expect(bad, `${fn.name} takes ${bad.join(", ")}`).toEqual([]);
    }
  });

  test("no public function returns a value or a data key", async () => {
    const fns = await publicFunctions();
    expect(fns.map((f) => f.name)).toEqual(expect.arrayContaining(PUBLIC));
    for (const fn of fns) {
      const bad = badReturns(fn.returns);
      expect(bad, `${fn.name} returns ${bad.join(", ")}`).toEqual([]);
    }
  });

  test("every public handler runs inside surface", async () => {
    const own = Object.entries(sources).filter(([path]) => isModule(path));
    // Sanity: the scan reads the modules that declare public functions.
    expect(own.map(([path]) => path)).toContain("./users.ts");
    expect(own.flatMap(([path, s]) => unsurfaced(path, s))).toEqual([]);
    // The scan reads source text: an aliased or one-line builder would slip
    // past it, so it must have seen as many calls as there are functions.
    const names = (await publicFunctions()).map((f) => f.name);
    const fromAuth = names.filter((n) => n.startsWith("auth."));
    expect(fromAuth.sort()).toEqual(FROM_CONVEX_AUTH);
    expect(own.flatMap(([, s]) => builderCalls(s))).toHaveLength(
      names.length - fromAuth.length,
    );
  });

  test("admitPut takes the value's length, never the value", async () => {
    const { admitPut } = await import("./secrets");
    const { exportArgs } = admitPut as unknown as Required<Registered>;

    expect(fieldNames(JSON.parse(exportArgs()))).toEqual(["bytes"]);
  });

  test("the args scan catches a forbidden field, nested too", () => {
    const validator = v.object({
      a: v.object({ tenant: v.string() }),
      b: v.string(),
    }) as unknown as { json: unknown };
    expect(fieldNames(validator.json)).toEqual(["a", "tenant", "b"]);
  });

  test("the returns scan catches a forbidden field, nested too, any and none", () => {
    const json = (validator: unknown) => (validator as { json: unknown }).json;
    expect(
      badReturns(
        json(
          v.union(
            v.null(),
            v.array(v.object({ a: v.optional(v.object({ dek: v.bytes() })) })),
          ),
        ),
      ),
    ).toEqual(["dek"]);
    expect(
      badReturns(json(v.record(v.string(), v.object({ value: v.string() })))),
    ).toEqual(["value"]);
    expect(badReturns(json(v.object({ a: v.any() })))).toEqual(["<any>"]);
    expect(badReturns(null)).toEqual(["<no returns validator>"]);
  });

  test("the surface scan catches a missing wrapper", () => {
    for (const sample of [
      "export const a = query({\n  args: {},\n  handler: async () => 1,\n});",
      "export const b = mutation({ handler: async () => 1 });",
      "export const c = action(async () => 1);",
      // A wrapped neighbour doesn't cover an unwrapped one.
      "export const d = query({ handler: f });\nexport const e = query({ handler: surface(f) });",
    ]) {
      expect(unsurfaced("./x.ts", sample), sample).toHaveLength(1);
    }
    expect(
      unsurfaced(
        "./x.ts",
        'export const f = internalQuery({ handler: (ctx) => ctx.db.query("t") });\nexport const g = query({\n  handler: surface(async () => 1),\n});',
      ),
    ).toEqual([]);
  });

  test("internal functions are not scanned as public", async () => {
    const names = (await publicFunctions()).map((f) => f.name);
    for (const internal of ["admit.admit", "users.create", "users.exists"]) {
      expect(names).not.toContain(internal);
    }
  });
});
