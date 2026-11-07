import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { DoorOpen, Download, KeyRound, Plus, Printer, QrCode, RefreshCw, Search, ShieldCheck, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import { useAccessHotels, useAccessRooms, issueRoomPass, roomAccessError, roomStayUrl, exactExpiry, type AccessRoom, type AccessHotel } from "@/hooks/use-room-access";
import { printRoomAccess } from "@/components/RoomAccessPrint";
import { RoomBatchImport } from "@/components/RoomBatchImport";
import { RoomBatchPrint } from "@/components/RoomBatchPrint";
import { DestinationHealthNotice } from "@/components/DestinationHealthNotice";
import { RoomPagination, useRoomPages } from "@/components/RoomPagination";
import "@/components/room-access.css";

const dialogClass = "ra-surface w-[calc(100%-2rem)] max-h-[90dvh] overflow-y-auto rounded-2xl border-white/10 bg-card";

export function RoomAccessEntry() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><button type="button" className="ra-button !rounded-full" data-testid="button-room-access"><KeyRound className="h-4 w-4" aria-hidden="true" />Room access</button></DialogTrigger>
      <DialogContent className={`${dialogClass} max-w-4xl`} onInteractOutside={e => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3 text-xl text-white"><DoorOpen className="h-5 w-5 text-primary" />Room access</DialogTitle>
          <DialogDescription>Permanent room QRs. Short-lived guest passes.</DialogDescription>
        </DialogHeader>
        {open && <RoomAccessPanel />}
      </DialogContent>
    </Dialog>
  );
}

export function RoomAccessPanel() {
  const hotels = useAccessHotels();
  const [hotelId, setHotelId] = useState<number | null>(null);
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-primary/25 bg-primary/10 p-4 flex gap-3">
        <ShieldCheck className="h-5 w-5 shrink-0 text-primary mt-0.5" />
        <p className="ra-note !text-gray-300">Print permanent QRs from the <strong>published site</strong>, not the development preview. QRs contain only a room link, never a guest password.</p>
      </div>
      {hotels.isPending ? <div className="ra-loading" role="status"><p className="ra-note">Loading hotels…</p><div /></div> : hotels.isError ? (
        <div className="space-y-3"><p role="alert" className="ra-error">{roomAccessError(hotels.error)}</p><button className="ra-button" onClick={() => hotels.refetch()}>Retry hotels</button></div>
      ) : !hotels.data?.length ? (
        <div className="ra-card text-center py-8"><DoorOpen className="h-8 w-8 text-primary mx-auto mb-3" /><h3 className="text-white">No hotels available</h3><p className="ra-note mt-2">Create a parent hotel account before setting up room access.</p></div>
      ) : (
        <>
          <div className="ra-field">
            <label htmlFor="room-access-hotel">Hotel</label>
            <select id="room-access-hotel" data-testid="select-room-access-hotel" className="ra-input" value={hotelId ?? ""} onChange={e => setHotelId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Select a hotel</option>
              {hotels.data.map(hotel => <option key={hotel.id} value={hotel.id}>{hotel.hotelName}{hotel.pmsEnabled ? " · PMS" : ""}</option>)}
            </select>
          </div>
          {hotelId !== null ? <HotelRooms key={hotelId} hotelId={hotelId} /> : <div className="ra-card py-8 text-center"><h3 className="text-white">Choose a hotel to begin</h3><p className="ra-note mt-2">Manage rooms and issue passes for any parent hotel.</p></div>}
        </>
      )}
    </div>
  );
}

function HotelRooms({ hotelId }: { hotelId: number }) {
  const rooms = useAccessRooms(hotelId);
  const client = useQueryClient();
  const [roomNumber, setRoomNumber] = useState("");
  const browse = useRoomPages(rooms.data?.rooms ?? []);
  const { search, setSearch } = browse;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [issueRoom, setIssueRoom] = useState<AccessRoom | null>(null);
  const [qrRoom, setQrRoom] = useState<AccessRoom | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const refresh = () => client.invalidateQueries({ queryKey: ["/api/room-access/hotels", hotelId, "rooms"] });
  const act = async (operation: () => Promise<unknown>, success: string) => {
    if (pending) return;
    setPending(true); setError(""); setNotice("");
    try {
      await operation();
      if (mounted.current) { setNotice(success); setRoomNumber(""); }
      await refresh();
    } catch (err) {
      if (mounted.current) setError(roomAccessError(err));
      if (err instanceof Error && err.message.startsWith("409:")) await refresh();
    } finally { if (mounted.current) setPending(false); }
  };
  const filtered = browse.visible;
  return (
    <div className="space-y-5">
      {rooms.data && <p className="ra-note">{rooms.data.hotel.pmsEnabled ? "PMS hotel: guest names and departure times come from the current reservation. Rooms without a current PMS guest cannot receive a pass." : "Manual hotel: enter the guest name and choose when their pass expires."}</p>}
      <form className="flex flex-col sm:flex-row items-end gap-3" onSubmit={event => {
        event.preventDefault();
        if (!roomNumber.trim()) return;
        void act(() => apiRequest("POST", `/api/room-access/hotels/${hotelId}/rooms`, { roomNumber: roomNumber.trim() }), "Room added. Its permanent QR is ready.");
      }}>
        <label className="ra-field w-full" htmlFor="new-access-room">Room number<input id="new-access-room" data-testid="input-new-room-number" className="ra-input" placeholder="e.g. 208 or 12A" value={roomNumber} onChange={e => setRoomNumber(e.target.value)} required maxLength={40} disabled={pending} /></label>
        <button className="ra-button ra-primary shrink-0 w-full sm:w-auto" type="submit" disabled={pending || !roomNumber.trim() || !rooms.data} data-testid="button-add-room"><Plus className="h-4 w-4" />{pending ? "Saving…" : "Add room"}</button>
      </form>
      {error && <p role="alert" className="ra-error">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-200">{notice}</p>}
      {rooms.data && <>
        <RoomBatchImport hotelId={hotelId} onRefresh={refresh} />
        <RoomBatchPrint hotel={rooms.data.hotel} rooms={rooms.data.rooms} />
      </>}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-end justify-between">
        <label className="ra-field flex-1" htmlFor="search-access-room"><span className="flex items-center gap-2"><Search className="h-4 w-4" />Find a room or guest</span><input id="search-access-room" className="ra-input" value={search} onChange={e => setSearch(e.target.value)} type="search" /></label>
        <button className="ra-button shrink-0" onClick={() => { setError(""); void rooms.refetch(); }} disabled={rooms.isFetching}><RefreshCw className="h-4 w-4" />Refresh rooms</button>
      </div>
      {rooms.isPending ? <div role="status" className="ra-loading"><p className="ra-note">Loading rooms…</p><div /><div /></div> : rooms.isError ? (
        <div className="space-y-3"><p role="alert" className="ra-error">{roomAccessError(rooms.error)}</p><button className="ra-button" onClick={() => rooms.refetch()}>Retry rooms</button></div>
      ) : filtered.length === 0 ? (
        <div className="ra-card text-center py-8"><QrCode className="h-8 w-8 mx-auto text-primary mb-3" /><h3 className="text-white">{search ? "No matching rooms" : "A permanent welcome for every room"}</h3><p className="ra-note mt-2">{search ? "Try a different room number or guest name." : "Add your first room above, then print its QR. Issue a fresh pass for each stay."}</p></div>
      ) : (
        <div className="space-y-3" aria-label="Room access list">
          {filtered.map(room => (
            <article className="ra-card" key={room.id} data-testid={`room-access-${room.id}`}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-2"><h3 className="text-lg text-white break-all">Room {room.roomNumber}</h3><span className="ra-badge" data-status={room.status}>{room.status}</span></div>
              <p className="text-sm text-gray-300 break-words">{room.guestName || room.pmsGuest?.guestLastName || "No guest pass issued"}</p>
              <p className="ra-note !text-xs mt-1">Pass expiry: {exactExpiry(room.expiresAt)}</p>
              {room.pmsGuest && <p className="ra-note !text-xs mt-1">PMS guest: {room.pmsGuest.guestLastName} · Departure: {room.pmsGuest.checkOutDate ? exactExpiry(room.pmsGuest.checkOutDate) : "Not provided; explicit expiry required"}</p>}
              <div className="flex flex-wrap gap-2 mt-4">
                <button className="ra-button ra-primary" onClick={() => setIssueRoom(room)} disabled={pending || (!!rooms.data?.hotel.pmsEnabled && !room.pmsGuest)} data-testid={`button-issue-room-${room.id}`}><KeyRound className="h-4 w-4" />{room.version ? "Replace pass" : "Issue pass"}</button>
                <button className="ra-button" onClick={() => setQrRoom(room)} disabled={pending} data-testid={`button-room-qr-${room.id}`}><QrCode className="h-4 w-4" />Room QR</button>
                <button className="ra-button" disabled={pending || !room.version} onClick={() => {
                  if (window.confirm(`Check out Room ${room.roomNumber}? This revokes its pass and signs out the guest. Its permanent QR will remain.`)) void act(() => apiRequest("POST", `/api/room-access/rooms/${room.id}/checkout`, { expectedVersion: room.version }), `Room ${room.roomNumber} checked out. Guest access revoked.`);
                }}>Check out</button>
                <button className="ra-button ra-danger" disabled={pending} aria-label={`Delete Room ${room.roomNumber}`} onClick={() => {
                  if (window.confirm(`Delete Room ${room.roomNumber}? The printed QR will stop working and guest access will be revoked. This cannot be undone.`)) void act(() => apiRequest("DELETE", `/api/room-access/rooms/${room.id}`, { expectedVersion: room.version }), `Room ${room.roomNumber} deleted.`);
                }}><Trash2 className="h-4 w-4" />Delete room</button>
              </div>
              {!!rooms.data?.hotel.pmsEnabled && !room.pmsGuest && <p className="ra-note !text-xs mt-3">No current PMS guest. Check the reservation and refresh before issuing a pass.</p>}
            </article>
          ))}
        </div>
      )}
      {rooms.data && <RoomPagination browse={browse} label="Room list pages" />}
      {issueRoom && rooms.data && <IssuePassDialog room={issueRoom} hotel={rooms.data.hotel} onClose={() => setIssueRoom(null)} onRefresh={refresh} />}
      {qrRoom && rooms.data && <RoomQrDialog room={qrRoom} hotel={rooms.data.hotel} onClose={() => setQrRoom(null)} />}
    </div>
  );
}

function IssuePassDialog({ room, hotel, onClose, onRefresh }: { room: AccessRoom; hotel: AccessHotel; onClose: () => void; onRefresh: () => Promise<unknown> }) {
  const [guestName, setGuestName] = useState(hotel.pmsEnabled ? room.pmsGuest?.guestLastName || "" : room.guestName || "");
  const [duration, setDuration] = useState("1");
  const [customExpiry, setCustomExpiry] = useState("");
  const [issued, setIssued] = useState<{ password: string; room: AccessRoom } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());
  const clearPrint = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; clearPrint.current?.(); }; }, []);
  const pmsExpiry = hotel.pmsEnabled ? room.pmsGuest?.checkOutDate : null;
  const proposedExpiry = pmsExpiry || (duration === "custom" ? (customExpiry && !Number.isNaN(new Date(customExpiry).getTime()) ? new Date(customExpiry).toISOString() : null) : new Date(now + Number(duration) * 86400000).toISOString());
  const close = () => { setIssued(null); setGuestName(""); setError(""); onClose(); };
  const shareText = issued ? `${hotel.hotelName} · Room ${room.roomNumber}\nGuest name: ${issued.room.guestName || guestName}\nPassword: ${issued.password}\nExpires: ${exactExpiry(issued.room.expiresAt)}\nSign in: ${roomStayUrl(hotel.id, room.roomNumber)}` : "";
  const print = () => {
    try {
      clearPrint.current?.();
      clearPrint.current = printRoomAccess({ title: "StreamDeck Mobile · Room pass", lines: [shareText, "Keep this pass private. Contact reception if your pass expires."] });
    }
    catch { setError("Unable to print. Check your browser’s print settings and try again."); }
  };
  return (
    <Dialog open onOpenChange={open => { if (!open && !pending) close(); }}>
      <DialogContent className={`${dialogClass} max-w-lg`} onInteractOutside={e => e.preventDefault()} onEscapeKeyDown={e => { if (pending) e.preventDefault(); }}>
        <DialogHeader><DialogTitle className="text-xl text-white">{issued ? "Room pass ready" : `Issue pass · Room ${room.roomNumber}`}</DialogTitle><DialogDescription>{hotel.hotelName} · {issued ? "Shown once. Print or share before closing." : "A fresh password is created for this stay."}</DialogDescription></DialogHeader>
        {issued ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-primary/30 bg-primary/10 p-5 space-y-3">
              <p className="text-sm text-gray-300 break-words">Room {room.roomNumber} · {issued.room.guestName || guestName}</p>
              <p className="text-3xl sm:text-4xl text-white font-mono tracking-[.18em]" data-testid="text-issued-room-password">{issued.password}</p>
              <p className="ra-note">Expires: {exactExpiry(issued.room.expiresAt)}</p>
            </div>
            <p className="ra-note">This password cannot be retrieved later. Closing this window clears it. Replacing the pass will revoke this one.</p>
            <div className="flex flex-col sm:flex-row gap-3">
              <button className="ra-button flex-1" onClick={print}><Printer className="h-4 w-4" />Print credential slip</button>
              <a className="ra-button ra-link flex-1" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">Share via WhatsApp</a>
            </div>
            <p className="ra-note !text-xs">Only share with the intended guest. Choose the recipient and press Send yourself in WhatsApp. Nothing is sent automatically.</p>
            {error && <p role="alert" className="ra-error">{error}</p>}
            <button className="ra-button ra-primary w-full" onClick={close}>Done — clear password</button>
          </div>
        ) : (
          <form className="space-y-5" onSubmit={async event => {
            event.preventDefault();
            if (pending) return;
            setError("");
            if (hotel.pmsEnabled && !room.pmsGuest) { setError("No current PMS guest. Refresh the room list."); return; }
            const expiry = pmsExpiry || (duration === "custom" ? proposedExpiry : new Date(Date.now() + Number(duration) * 86400000).toISOString());
            if (!expiry || new Date(expiry).getTime() <= Date.now()) { setError("Choose an expiry in the future."); return; }
            if (!guestName.trim()) { setError("Enter the guest name."); return; }
            if (room.version && !window.confirm(`Replace the pass for Room ${room.roomNumber}? Its previous password and guest sessions will stop working immediately.`)) return;
            setPending(true);
            try {
              const result = await issueRoomPass(room, guestName.trim(), pmsExpiry ? undefined : expiry);
              if (mounted.current) setIssued(result);
              void onRefresh();
            } catch (err) {
              if (mounted.current) setError(roomAccessError(err));
              if (err instanceof Error && err.message.startsWith("409:")) {
                await onRefresh();
                if (mounted.current) setError("This room changed. Close this window, review the refreshed room and try again.");
              }
            } finally { if (mounted.current) setPending(false); }
          }}>
            <label className="ra-field" htmlFor="issue-guest-name">{hotel.pmsEnabled ? "PMS guest last name" : "Guest name"}<input id="issue-guest-name" className="ra-input" value={guestName} onChange={e => setGuestName(e.target.value)} readOnly={hotel.pmsEnabled} disabled={pending} maxLength={100} required /></label>
            {pmsExpiry ? <div className="ra-card"><p className="text-sm text-gray-300">PMS departure sets the expiry</p><p className="ra-note mt-2">{exactExpiry(pmsExpiry)}</p></div> : (
              <>
                {hotel.pmsEnabled && <p className="ra-note">PMS departure is unavailable. Set an explicit expiry for this pass.</p>}
                <div className="ra-field"><label htmlFor="issue-pass-duration">Pass duration</label><select id="issue-pass-duration" className="ra-input" value={duration} onChange={e => setDuration(e.target.value)} disabled={pending}><option value="1">1 day from issuance</option><option value="2">2 days from issuance</option><option value="3">3 days from issuance</option><option value="custom">Custom date and time</option></select></div>
                {duration === "custom" && <label className="ra-field" htmlFor="issue-pass-expiry">Custom expiry (local time)<input id="issue-pass-expiry" className="ra-input" type="datetime-local" value={customExpiry} onChange={e => setCustomExpiry(e.target.value)} disabled={pending} required /></label>}
                <p className="ra-note" aria-live="polite">{proposedExpiry ? `Expiry preview: ${exactExpiry(proposedExpiry)}${duration !== "custom" ? ". Final expiry is calculated when you issue the pass." : ""}` : `Choose a date and time in ${Intl.DateTimeFormat().resolvedOptions().timeZone}.`}</p>
              </>
            )}
            {room.version && <p className="text-sm text-amber-200">Replacing this pass revokes the previous password and guest sessions. The room QR stays the same.</p>}
            {error && <p role="alert" className="ra-error">{error}</p>}
            <button className="ra-button ra-primary w-full" type="submit" disabled={pending || !guestName.trim() || !proposedExpiry}>{pending ? "Issuing pass…" : room.version ? "Replace and issue pass" : "Issue guest pass"}</button>
            <button className="ra-button w-full" type="button" onClick={close} disabled={pending}>Cancel</button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RoomQrDialog({ room, hotel, onClose }: { room: AccessRoom; hotel: AccessHotel; onClose: () => void }) {
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const url = roomStayUrl(hotel.id, room.roomNumber);
  useEffect(() => {
    let active = true;
    setQr(""); setError("");
    QRCode.toDataURL(url, { width: 768, margin: 4, errorCorrectionLevel: "M" })
      .then(value => { if (active) setQr(value); })
      .catch(() => { if (active) setError("Unable to generate this QR. Please try again."); });
    return () => { active = false; };
  }, [url, retry]);
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className={`${dialogClass} max-w-lg`}>
        <DialogHeader><DialogTitle className="text-xl text-white">Room {room.roomNumber} · Permanent QR</DialogTitle><DialogDescription>{hotel.hotelName} · This QR works across guest stays.</DialogDescription></DialogHeader>
        <div className="space-y-5">
          {!qr && !error && <div role="status" className="ra-loading"><p className="ra-note">Generating QR locally…</p><div className="!h-48" /></div>}
          {qr && <div className="flex justify-center"><img src={qr} alt={`Scan to sign in to Room ${room.roomNumber} at ${hotel.hotelName}`} className="ra-qr" data-testid="image-room-qr" /></div>}
          <p className="text-sm text-gray-300 break-all">{url}</p>
          <p className="ra-note">Print from the published site, not the development preview. This QR contains no guest name or password. Deleting the room disables its printed QR.</p>
          <DestinationHealthNotice />
          <p className="ra-note">The destination check is advisory. You can still print or download this room QR while a check is pending or the destination is unavailable.</p>
          {error && <div className="space-y-3"><p className="ra-error" role="alert">{error}</p><button className="ra-button" onClick={() => setRetry(value => value + 1)}>Retry QR</button></div>}
          <div className="flex flex-col sm:flex-row gap-3">
            <button className="ra-button flex-1" disabled={!qr} onClick={() => {
              try { printRoomAccess({ title: `${hotel.hotelName} · Room ${room.roomNumber}`, lines: ["StreamDeck Mobile", "Scan to enjoy your in-room entertainment. Ask reception for your guest name and room password.", url], qr }); }
              catch { setError("Unable to print. Check your browser’s print settings and try again."); }
            }}><Printer className="h-4 w-4" />Print room QR</button>
            {qr && <a className="ra-button ra-link flex-1" download={`room-${hotel.id}-${encodeURIComponent(room.roomNumber)}-qr.png`} href={qr}><Download className="h-4 w-4" />Download QR</a>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
