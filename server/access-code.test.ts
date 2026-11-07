import test from "node:test";
import assert from "node:assert/strict";
import { generateAccessCode } from "./access-code";

test("new guest codes use ten unambiguous characters and never Math.random", () => {
  const original = Math.random;
  Math.random = () => { throw new Error("Insecure randomness"); };
  try {
    const values = Array.from({ length: 1000 }, () => generateAccessCode());
    assert.ok(values.every(code => /^[abcdefghjkmnpqrstuvwxyz23456789]{10}$/.test(code)));
    assert.equal(new Set(values).size, values.length);
  } finally { Math.random = original; }
});
