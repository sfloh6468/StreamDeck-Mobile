import { randomInt } from "node:crypto";

// Avoid visually ambiguous letters/digits on printed slips.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function generateAccessCode(): string {
  return Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}
