import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workerPath = path.resolve(__dirname, "../public/jsTestRunner.worker.js");
const code = fs.readFileSync(workerPath, "utf8");

let result = null;
const ctx = {
  performance: { now: () => Date.now() },
  self: {
    postMessage(msg) {
      result = msg;
    },
  },
};
vm.createContext(ctx);
vm.runInContext(code, ctx);

await ctx.self.onmessage({
  data: {
    sourceCode: "export function add(a, b) { return a + b; }\nexport function boom() { throw new Error('bad'); }\n",
    testCode: `
      import { add, boom } from './source.js';
      describe('math', () => {
        test('adds numbers', () => {
          expect(add(2, 3)).toBe(5);
          expect(add(1, -1)).not.toBe(1);
        });
        it('supports deep equal & contains', () => {
          expect({ a: [1, 2] }).toEqual({ a: [1, 2] });
          expect([1, 2, 3]).toContain(2);
        });
        test('checks throws', () => {
          expect(() => boom()).toThrow('bad');
          assert.strictEqual(add(4, 4), 8);
        });
      });
    `,
  },
});

if (!result || result.type !== "result") throw new Error("No result returned from JS worker");
if (result.data.passed !== 3 || result.data.failed !== 0) {
  throw new Error(`Unexpected JS test result: ${JSON.stringify(result.data)}`);
}
console.log("JS_RUNNER_TEST_OK", JSON.stringify(result.data));
