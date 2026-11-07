import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { roomStayUrl, type AccessHotel, type AccessRoom } from "@/hooks/use-room-access";
import { printRoomQrSheets, type RoomQrCard } from "./RoomAccessPrint";
import { PUBLISHED_ORIGIN } from "@/lib/published-origin";
import { RoomPagination, useRoomPages } from "./RoomPagination";
import { DestinationHealthNotice } from "./DestinationHealthNotice";

export function RoomBatchPrint({ hotel, rooms }: { hotel: AccessHotel; rooms: AccessRoom[] }) {
  // Remount all selection and generation state at the hotel boundary.
  return <HotelBatchPrint key={hotel.id} hotel={hotel} rooms={rooms.filter(room => room.hotelId === hotel.id)} />;
}

function HotelBatchPrint({ hotel, rooms }: { hotel: AccessHotel; rooms: AccessRoom[] }) {
  const browse = useRoomPages(rooms);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [paper, setPaper] = useState<"A4" | "Letter">("A4");
  const [cards, setCards] = useState<RoomQrCard[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const cleanup = useRef<(() => void) | undefined>();
  const roomKey = rooms.map(r => `${r.id}:${r.roomNumber}`).join("|");
  useEffect(() => {
    generation.current++; setCards([]);
    const ids = new Set(rooms.map(room => room.id));
    setSelected(previous => new Set(Array.from(previous).filter(id => ids.has(id))));
  }, [roomKey]);
  useEffect(() => () => { generation.current++; cleanup.current?.(); }, []);
  const change = (next: Set<number>) => { generation.current++; setSelected(next); setCards([]); setError(""); };
  return <details className="ra-card">
    <summary className="cursor-pointer text-white">Print multi-room QR sheets</summary>
    <div className="space-y-3 mt-4">
      <p className="ra-note">Six room cards per page, with cut lines. Links use {PUBLISHED_ORIGIN}, the published site. QRs are generated on this device and contain no credentials. Select up to 500 rooms.</p>
      <DestinationHealthNotice />
      <div className="flex flex-wrap gap-2"><button className="ra-button" disabled={pending || rooms.length > 500} onClick={() => change(new Set(rooms.map(r => r.id)))}>Select all rooms</button><button className="ra-button" disabled={pending} onClick={() => change(new Set())}>Clear selection</button></div>
      <label className="ra-field">Find rooms to print<input className="ra-input" type="search" value={browse.search} onChange={e => browse.setSearch(e.target.value)} /></label>
      <p className="ra-note" role="status">{selected.size} of 500 rooms selected across all pages.</p>
      <button className="ra-button" disabled={pending || new Set([...Array.from(selected), ...browse.visible.map(room => room.id)]).size > 500 || !browse.visible.length}
        onClick={() => change(new Set([...Array.from(selected), ...browse.visible.map(room => room.id)]))}>Select this page</button>
      <div className="max-h-48 overflow-auto grid grid-cols-2 gap-2" aria-label="Rooms to print">
        {browse.visible.map(room => <label key={room.id} className="text-sm break-all"><input type="checkbox" checked={selected.has(room.id)} disabled={pending || (!selected.has(room.id) && selected.size >= 500)} onChange={e => { const next = new Set(selected); e.target.checked ? next.add(room.id) : next.delete(room.id); change(next); }} /> Room {room.roomNumber}</label>)}
      </div>
      {!browse.total && <p className="ra-note">No matching rooms. Try a different room number or guest name.</p>}
      <RoomPagination browse={browse} label="Print selection pages" />
      <label className="ra-field">Paper size<select className="ra-input" value={paper} onChange={e => setPaper(e.target.value as "A4" | "Letter")}><option>A4</option><option>Letter</option></select></label>
      <button className="ra-button" disabled={pending || !selected.size} onClick={async () => {
        const current = ++generation.current;
        setPending(true); setError(""); setCards([]);
        try {
          const result: RoomQrCard[] = [];
          for (const room of rooms.filter(r => selected.has(r.id))) {
            const url = roomStayUrl(hotel.id, room.roomNumber);
            result.push({ roomNumber: room.roomNumber, url, qr: await QRCode.toDataURL(url, { width: 512, margin: 4, errorCorrectionLevel: "M" }) });
          }
          if (generation.current === current) setCards(result);
        } catch { setError("QR generation failed. No partial sheet was prepared. Try again."); }
        finally { setPending(false); }
      }}>{pending ? "Generating locally…" : `Preview ${selected.size} room QRs`}</button>
      {!!cards.length && <>
        <p className="ra-note">{cards.length} cards · {Math.ceil(cards.length / 6)} pages · {paper}. Review the hotel and room labels before printing. Print at 100% scale with browser headers and footers off.</p>
        <div className="grid grid-cols-2 gap-2 max-h-72 overflow-auto" aria-label="QR sheet preview">{cards.map(card => <div key={card.roomNumber} className="bg-white text-black p-3 text-center break-all"><p>{hotel.hotelName}</p><strong>Room {card.roomNumber}</strong><img src={card.qr} alt={`Room ${card.roomNumber} QR preview`} className="w-32 mx-auto" /><p className="text-xs">{card.url}</p></div>)}</div>
        <button className="ra-button ra-primary" disabled={pending} onClick={async () => {
          setError(""); setPending(true);
          try { cleanup.current?.(); cleanup.current = await printRoomQrSheets(hotel.hotelName, cards, paper); }
          catch { setError("Unable to print all QRs. Nothing was printed; try again."); }
          finally { setPending(false); }
        }}>Print QR sheets</button>
      </>}
      {error && <p role="alert" className="ra-error">{error}</p>}
    </div>
  </details>;
}
