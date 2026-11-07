import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { roomAccessError } from "@/hooks/use-room-access";
import type { RoomImportRow } from "@shared/room-import";

export function RoomBatchImport({ hotelId, onRefresh }: { hotelId: number; onRefresh: () => Promise<unknown> }) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<RoomImportRow[] | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const change = (value: string) => { setText(value); setRows(null); setMessage(""); setError(""); };
  const run = async (save: boolean) => {
    setPending(true); setError(""); setMessage("");
    try {
      const result = await (await apiRequest("POST", `/api/room-access/hotels/${hotelId}/rooms/import`, { text, save })).json();
      if (save) {
        setRows(null);
        setMessage(`${result.created.length} rooms added; ${result.skipped} rows skipped. Preview again before retrying.`);
        await onRefresh();
      } else setRows(result.rows);
    } catch (err) {
      setRows(null);
      setError(`${roomAccessError(err)} Preview again to check what exists before retrying.`);
      if (save) await onRefresh();
    } finally { setPending(false); }
  };
  return <details className="ra-card">
    <summary className="cursor-pointer text-white">Import rooms in batches</summary>
    <div className="space-y-3 mt-4">
      <p className="ra-note">Paste one room per line or upload a single-column CSV/text file (maximum 500 rooms). Optional header: roomNumber. Letters and leading zeroes are preserved; matching is case-sensitive, just like individual rooms. No guest details or passwords.</p>
      <label className="ra-field">Room file<input type="file" accept=".csv,.txt" disabled={pending} onChange={async e => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 25000) { setError("File must be at most 25 KB."); setRows(null); return; }
        try { change(await file.text()); } catch { setError("Unable to read file."); setRows(null); }
        e.target.value = "";
      }} /></label>
      <label className="ra-field">Rooms to import<textarea className="ra-input min-h-32" value={text} maxLength={25000} disabled={pending} onChange={e => change(e.target.value)} placeholder={"001\n002\n12A"} /></label>
      <button className="ra-button" disabled={pending || !text.trim()} onClick={() => void run(false)}>{pending ? "Working…" : "Preview import"}</button>
      {rows && <div className="space-y-3">
        <p className="ra-note">{rows.filter(r => r.status === "ready").length} ready; {rows.filter(r => r.status !== "ready").length} skipped. Only ready rows will be added. Existing rooms and passes are never changed.</p>
        <div className="max-h-64 overflow-auto" aria-label="Import preview"><table className="w-full text-sm text-left"><thead><tr><th>Line</th><th>Room</th><th>Result</th></tr></thead><tbody>{rows.map(row => <tr key={row.line}><td>{row.line}</td><td className="break-all p-2">{row.roomNumber || "(empty)"}</td><td>{row.message}</td></tr>)}</tbody></table></div>
        <button className="ra-button ra-primary" disabled={pending || !rows.some(r => r.status === "ready")} onClick={() => void run(true)}>Confirm import of ready rooms</button>
      </div>}
      {message && <p role="status" className="ra-note">{message}</p>}
      {error && <p role="alert" className="ra-error">{error}</p>}
    </div>
  </details>;
}
