import { validateGuestContact } from "./service-links";

export type RoomImportRow = { line: number; roomNumber: string; status: "ready" | "invalid" | "duplicate" | "existing"; message: string };
export const MAX_IMPORT_ROOMS = 500;

// One text column, optional roomNumber header. Never coerce identifiers to numbers.
export function previewRoomImport(text: string, existing: string[]): RoomImportRow[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  if (lines.at(-1) === "") lines.pop();
  if (lines.length > MAX_IMPORT_ROOMS + 1) throw new Error("Import at most 500 rooms at a time.");
  const seen = new Set<string>();
  const known = new Set(existing);
  const rows: RoomImportRow[] = [];
  lines.forEach((raw, index) => {
    let value = raw.trim();
    if (index === 0 && /^(roomNumber|room number)$/i.test(value)) return;
    if (/^"[^"]*"$/.test(value)) value = value.slice(1, -1).trim();
    try {
      value = validateGuestContact({ guestName: "Guest", roomNumber: value }).roomNumber;
      const status = seen.has(value) ? "duplicate" : known.has(value) ? "existing" : "ready";
      rows.push({ line: index + 1, roomNumber: value, status, message: status === "ready" ? "Ready to add" : status === "existing" ? "Already in this hotel; skipped" : "Repeated in this import; skipped" });
      seen.add(value);
    } catch {
      rows.push({ line: index + 1, roomNumber: value, status: "invalid", message: "Use one room per row: 1–40 letters, digits, spaces or hyphens." });
    }
  });
  if (rows.length > MAX_IMPORT_ROOMS) throw new Error("Import at most 500 rooms at a time.");
  return rows;
}
