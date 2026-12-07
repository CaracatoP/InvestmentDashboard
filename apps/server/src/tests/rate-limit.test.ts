import assert from "node:assert/strict";
import test from "node:test";
import { rateLimit } from "../middlewares/rate-limit";

test("rate limit with custom key ignores forged x-forwarded-for", () => {
  const limiter = rateLimit({ keyPrefix: "test", windowMs: 60_000, max: 2, key: () => "same-account" });
  const results = [1, 2, 3].map((attempt) => {
    let error: unknown;
    limiter({ headers: { "x-forwarded-for": `10.0.0.${attempt}` } } as never, {} as never, (value?: unknown) => {
      error = value;
    });
    return (error as { statusCode?: number } | undefined)?.statusCode;
  });
  assert.deepEqual(results, [undefined, undefined, 429]);
});
