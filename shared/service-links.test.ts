import test from "node:test";
import assert from "node:assert/strict";
import { buildWhatsAppUrl, normalizeServiceUrl, validateGuestContact, whatsappPhone } from "./service-links";

test("department links normalize numbers and discard existing query text", () => {
  for (const number of ["60122326330", "60122326331", "60122326332"]) {
    assert.equal(whatsappPhone(`https://wa.me/+${number}?text=old-password`), number);
    assert.equal(normalizeServiceUrl(`https://wa.me/+${number}?text=old-password`), `https://wa.me/${number}`);
    const url = new URL(buildWhatsAppUrl(number, { guestName: "Loh", roomNumber: "001213A" }));
    assert.equal(url.pathname, `/${number}`);
    assert.equal(url.searchParams.get("text"), "I am Loh from Room 001213A");
  }
  assert.equal(whatsappPhone("+60 (12) 232-6330"), "60122326330");
});

test("Unicode and punctuation encode without query injection", () => {
  const url = new URL(buildWhatsAppUrl("60122326330", { guestName: "林 & O'Neil?+ #", roomNumber: "A01" }));
  assert.equal(url.searchParams.get("text"), "I am 林 & O'Neil?+ # from Room A01");
  assert.deepEqual([...url.searchParams.keys()], ["text"]);
});

test("malformed inputs and unsafe protocols fail; ordinary links remain supported", () => {
  for (const input of ["https://wa.me.evil.test/60122326330", "https://evil@wa.me/60122326330",
    "https://wa.me:444/60122326330", "http://wa.me/60122326330", "123", "0123456789", "6012abc", "+6012/3456789"]) {
    assert.throws(() => whatsappPhone(input), input);
  }
  for (const input of ["javascript:alert(1)", "data:text/html,foo", "https://user:password@example.com"]) {
    assert.throws(() => normalizeServiceUrl(input));
  }
  assert.equal(normalizeServiceUrl("https://example.com/click2call?to=service"), "https://example.com/click2call?to=service");
  assert.throws(() => validateGuestContact({ guestName: "a\nb", roomNumber: "A1" }));
  assert.throws(() => validateGuestContact({ guestName: "a".repeat(101), roomNumber: "A1" }));
  assert.throws(() => validateGuestContact({ guestName: "Loh", roomNumber: "" }));
});
