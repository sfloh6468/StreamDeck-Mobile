import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const prefix = "$account$scrypt$v1$";
const encodedPattern = /^\$account\$scrypt\$v1\$([a-f0-9]{32})\$([a-f0-9]{128})$/;

export function isAccountPasswordHash(value: string): boolean {
  return encodedPattern.test(value);
}

export async function hashAccountPassword(password: string): Promise<string> {
  if (typeof password !== "string" || !password.length) throw new Error("Password is required");
  const salt = randomBytes(16).toString("hex");
  const key = await scrypt(password, salt, 64) as Buffer;
  return `${prefix}${salt}$${key.toString("hex")}`;
}

export async function verifyAccountPassword(password: string, stored: string): Promise<boolean> {
  if (typeof password !== "string" || !password.length) return false;
  const match = encodedPattern.exec(stored);
  if (match) {
    const key = await scrypt(password, match[1], 64) as Buffer;
    return timingSafeEqual(key, Buffer.from(match[2], "hex"));
  }
  // Reserved namespace: damaged/unknown hashes must never become plaintext passwords.
  if (stored.startsWith("$account$")) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(password), digest(stored));
}
