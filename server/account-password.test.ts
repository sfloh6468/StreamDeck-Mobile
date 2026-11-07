import test from "node:test";
import assert from "node:assert/strict";
import { hashAccountPassword, isAccountPasswordHash, verifyAccountPassword } from "./account-password";

test("account passwords use salted scrypt and retain exact legacy semantics", async () => {
  const password = "  Pä ss🔑word  ";
  const first = await hashAccountPassword(password);
  const second = await hashAccountPassword(password);
  assert.ok(isAccountPasswordHash(first));
  assert.notEqual(first, second);
  assert.ok(await verifyAccountPassword(password, first));
  assert.ok(await verifyAccountPassword(password, password));
  for (const wrong of [password.trim(), "wrong", first, "", null, {}]) {
    assert.equal(await verifyAccountPassword(wrong as string, first), false);
  }
  for (const bad of ["$account$scrypt$v2$x", "$account$scrypt$v1$bad", first.slice(0, -1)]) {
    assert.equal(await verifyAccountPassword(bad, bad), false);
  }
  // Even a hash-looking user input is hashed, never accepted as a pre-hashed write.
  const nested = await hashAccountPassword(first);
  assert.notEqual(nested, first);
  assert.ok(await verifyAccountPassword(first, nested));
});
