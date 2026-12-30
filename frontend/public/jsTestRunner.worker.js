// Disposable Web Worker — runs generated JavaScript unit tests safely client-side (Jest/Vitest + assert shim).

function stripImportsAndExports(src) {
  return String(src || "")
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*;?\s*$/gm, "")
    .replace(/^\s*const\s+\{[^}]*\}\s*=\s*require\([^)]+\)\s*;?\s*$/gm, "")
    .replace(/^\s*const\s+\w+\s*=\s*require\([^)]+\)\s*;?\s*$/gm, "")
    .replace(/^\s*export\s+default\s+/gm, "")
    .replace(/^\s*export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/gm, "")
    .replace(/\bmodule\.exports\s*=\s*[^;\n]+;?/g, "");
}

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
}

function makeExpect(received) {
  const check = (neg, cond, msg) => {
    if (neg ? cond : !cond) {
      throw new Error(msg);
    }
  };
  const build = (neg) => ({
    get not() {
      return build(!neg);
    },
    toBe(expected) {
      check(neg, Object.is(received, expected), `Expected ${JSON.stringify(received)} ${neg ? "not " : ""}to be ${JSON.stringify(expected)}`);
    },
    toEqual(expected) {
      check(neg, deepEqual(received, expected), `Expected ${JSON.stringify(received)} ${neg ? "not " : ""}to equal ${JSON.stringify(expected)}`);
    },
    toStrictEqual(expected) {
      check(neg, deepEqual(received, expected), `Expected ${JSON.stringify(received)} ${neg ? "not " : ""}to strictly equal ${JSON.stringify(expected)}`);
    },
    toBeTruthy() {
      check(neg, Boolean(received), `Expected ${JSON.stringify(received)} ${neg ? "not " : ""}to be truthy`);
    },
    toBeFalsy() {
      check(neg, !received, `Expected ${JSON.stringify(received)} ${neg ? "not " : ""}to be falsy`);
    },
    toBeNull() {
      check(neg, received === null, `Expected ${JSON.stringify(received)} ${neg ? "not " : ""}to be null`);
    },
    toBeUndefined() {
      check(neg, received === undefined, `Expected ${JSON.stringify(received)} ${neg ? "not " : ""}to be undefined`);
    },
    toBeDefined() {
      check(neg, received !== undefined, `Expected value ${neg ? "not " : ""}to be defined`);
    },
    toBeCloseTo(expected, digits = 2) {
      const ok = Math.abs(Number(received) - Number(expected)) < Math.pow(10, -digits) / 2;
      check(neg, ok, `Expected ${received} ${neg ? "not " : ""}to be close to ${expected}`);
    },
    toBeGreaterThan(expected) {
      check(neg, received > expected, `Expected ${received} ${neg ? "not " : ""}to be > ${expected}`);
    },
    toBeLessThan(expected) {
      check(neg, received < expected, `Expected ${received} ${neg ? "not " : ""}to be < ${expected}`);
    },
    toContain(item) {
      const ok = typeof received === "string" || Array.isArray(received) ? received.includes(item) : false;
      check(neg, ok, `Expected ${JSON.stringify(received)} ${neg ? "not " : ""}to contain ${JSON.stringify(item)}`);
    },
    toHaveLength(len) {
      check(neg, received?.length === len, `Expected length ${received?.length} ${neg ? "not " : ""}to be ${len}`);
    },
    toThrow(match) {
      let threw = false;
      let errMsg = "";
      try {
        received();
      } catch (err) {
        threw = true;
        errMsg = String(err?.message || err);
      }
      if (!neg) {
        if (!threw) throw new Error("Expected function to throw, but it did not.");
        if (match instanceof RegExp && !match.test(errMsg)) {
          throw new Error(`Expected thrown error '${errMsg}' to match ${match}`);
        }
        if (typeof match === "string" && !errMsg.includes(match)) {
          throw new Error(`Expected thrown error '${errMsg}' to include '${match}'`);
        }
      } else if (threw) {
        throw new Error(`Expected function not to throw, but threw '${errMsg}'`);
      }
    },
  });
  return build(false);
}

const assertShim = {
  ok(val, msg = "Assertion failed") {
    if (!val) throw new Error(msg);
  },
  strictEqual(a, b, msg) {
    if (!Object.is(a, b)) throw new Error(msg || `Expected ${JSON.stringify(a)} === ${JSON.stringify(b)}`);
  },
  deepStrictEqual(a, b, msg) {
    if (!deepEqual(a, b)) throw new Error(msg || `Expected ${JSON.stringify(a)} deepEqual ${JSON.stringify(b)}`);
  },
  throws(fn, msg = "Expected function to throw") {
    let threw = false;
    try { fn(); } catch { threw = true; }
    if (!threw) throw new Error(msg);
  },
};

self.onmessage = async (event) => {
  const { sourceCode, testCode } = event.data || {};
  const t0 = performance.now();
  const collected = [];
  const logs = [];
  let suitePrefix = "";

  const describe = (name, fn) => {
    const prev = suitePrefix;
    suitePrefix = prev ? `${prev} > ${name}` : name;
    try {
      fn();
    } finally {
      suitePrefix = prev;
    }
  };
  const registerTest = (name, fn) => {
    collected.push({ name: suitePrefix ? `${suitePrefix} > ${name}` : name, fn });
  };
  const fakeConsole = {
    log: (...args) => logs.push(args.map((a) => String(a)).join(" ")),
    warn: (...args) => logs.push(args.map((a) => String(a)).join(" ")),
    error: (...args) => logs.push(args.map((a) => String(a)).join(" ")),
  };

  try {
    const combined = `${stripImportsAndExports(sourceCode)}\n;\n${stripImportsAndExports(testCode)}`;
    const runner = new Function(
      "describe",
      "test",
      "it",
      "expect",
      "assert",
      "console",
      combined
    );
    runner(describe, registerTest, registerTest, makeExpect, assertShim, fakeConsole);
  } catch (err) {
    self.postMessage({
      type: "result",
      data: {
        passed: 0,
        failed: 1,
        duration_ms: Number((performance.now() - t0).toFixed(1)),
        output: logs.join("\n").slice(0, 4000),
        tests: [{ name: "load_error", status: "failed", error: `${err?.name || "Error"}: ${err?.message || err}` }],
      },
    });
    return;
  }

  const results = [];
  for (const tc of collected) {
    try {
      const maybePromise = tc.fn();
      if (maybePromise && typeof maybePromise.then === "function") {
        await maybePromise;
      }
      results.push({ name: tc.name, status: "passed", error: null });
    } catch (err) {
      results.push({ name: tc.name, status: "failed", error: `${err?.name || "Error"}: ${err?.message || err}` });
    }
  }

  const passed = results.filter((r) => r.status === "passed").length;
  const failed = results.filter((r) => r.status === "failed").length;
  self.postMessage({
    type: "result",
    data: {
      passed,
      failed,
      duration_ms: Number((performance.now() - t0).toFixed(1)),
      output: logs.join("\n").slice(0, 4000),
      tests: results,
    },
  });
};
