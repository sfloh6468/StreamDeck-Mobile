/** Shared by configuration validation and guest handoff. Never accepts credentials. */
export function whatsappPhone(input: string): string {
  let value = input.trim();
  if (/^(?:https?:\/\/|wa\.me\/)/i.test(value)) {
    const url = new URL(value.startsWith("wa.me/") ? `https://${value}` : value);
    if (url.protocol !== "https:" || url.hostname !== "wa.me" || url.username || url.password || url.port) {
      throw new Error("Use an https://wa.me/ link or an international phone number.");
    }
    value = decodeURIComponent(url.pathname.slice(1));
  }
  if (!/^\+?[\d ()-]+$/.test(value)) throw new Error("Enter an international phone number, including country code.");
  const digits = value.replace(/[+ ()-]/g, "");
  if (!/^[1-9]\d{6,14}$/.test(digits)) throw new Error("Use 7–15 digits including country code, without a leading zero.");
  return digits;
}

export function isWhatsAppLink(input: string): boolean {
  try { return new URL(input).hostname.toLowerCase() === "wa.me"; } catch { return false; }
}

export function normalizeServiceUrl(input: unknown): string | null {
  if (input === null || input === "") return null;
  if (typeof input !== "string" || input.length > 2048) throw new Error("Enter a valid service URL.");
  const url = new URL(input.trim());
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Use an HTTP or HTTPS service URL without embedded credentials.");
  }
  if (url.hostname === "wa.me") return `https://wa.me/${whatsappPhone(input)}`;
  return url.href;
}

export type GuestContact = { guestName: string; roomNumber: string };
export function validateGuestContact(input: unknown): GuestContact {
  const value = input as Partial<GuestContact> | null;
  const guestName = typeof value?.guestName === "string" ? value.guestName.trim() : "";
  const roomNumber = typeof value?.roomNumber === "string" ? value.roomNumber.trim() : "";
  if (!guestName || guestName.length > 100 || /[\u0000-\u001f\u007f]/.test(guestName)) {
    throw new Error("Enter a guest name of 1–100 characters.");
  }
  if (!new RegExp("^[\\p{L}\\p{N} -]{1,40}$", "u").test(roomNumber)) {
    throw new Error("Enter a room number of 1–40 letters, numbers, spaces or hyphens.");
  }
  return { guestName, roomNumber };
}

export function buildWhatsAppUrl(recipient: string, input: GuestContact): string {
  const { guestName, roomNumber } = validateGuestContact(input);
  return `https://wa.me/${whatsappPhone(recipient)}?text=${encodeURIComponent(`I am ${guestName} from Room ${roomNumber}`)}`;
}
