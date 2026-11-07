import { useMemo, useState } from "react";
import type { AccessRoom } from "@/hooks/use-room-access";

const PAGE_SIZE = 25;

export function useRoomPages(rooms: AccessRoom[]) {
  const [search, setSearch] = useState("");
  const [requestedPage, setPage] = useState(1);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rooms.filter(room =>
      `${room.roomNumber} ${room.guestName || ""} ${room.pmsGuest?.guestLastName || ""}`.toLowerCase().includes(query));
  }, [rooms, search]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(requestedPage, pages);
  return {
    search, setSearch: (value: string) => { setSearch(value); setPage(1); },
    page, pages, setPage, total: filtered.length,
    visible: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
  };
}

export function RoomPagination({ browse, label }: {
  browse: ReturnType<typeof useRoomPages>; label: string;
}) {
  return <nav aria-label={label} className="flex flex-wrap items-center gap-3">
    <button className="ra-button" disabled={browse.page <= 1} onClick={() => browse.setPage(browse.page - 1)}>Previous</button>
    <span className="ra-note" role="status">{browse.total} rooms · Page {browse.page} of {browse.pages}</span>
    <button className="ra-button" disabled={browse.page >= browse.pages} onClick={() => browse.setPage(browse.page + 1)}>Next</button>
  </nav>;
}
