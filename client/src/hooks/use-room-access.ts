import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { AuthUser } from "@/hooks/use-auth";
import { PUBLISHED_ORIGIN } from "@/lib/published-origin";
import { roomStayLink } from "@shared/published-origin";

export type AccessHotel = { id: number; hotelName: string; pmsEnabled: boolean };
export type AccessRoom = {
  id: number;
  hotelId: number;
  roomNumber: string;
  guestName: string | null;
  version: string | null;
  expiresAt: string | null;
  status: "vacant" | "active" | "expired" | "invalid";
  pmsGuest: { id: number; guestLastName: string; checkOutDate: string | null } | null;
};
export type RoomsResponse = { hotel: AccessHotel; rooms: AccessRoom[] };

export function roomAccessError(error: unknown) {
  const raw = error instanceof Error ? error.message : "";
  if (raw.startsWith("409:")) return "This room was changed by another staff member. The room list has been refreshed. Review the latest details and try again.";
  if (raw.startsWith("401:")) return "Your session or room pass is not valid. Check the guest name and password, or ask reception for a new pass if it has expired.";
  if (raw.startsWith("403:")) return "Access is not available. Check your guest details or contact reception.";
  if (raw.startsWith("404:")) return "This room is unavailable. Please ask reception to check your room QR.";
  try {
    const body = JSON.parse(raw.replace(/^\d+:\s*/, ""));
    if (typeof body.message === "string") return body.message;
    if (typeof body.error === "string") return body.error;
  } catch { /* Non-JSON network errors use the safe fallback below. */ }
  return "Unable to complete the request. Check your connection and try again.";
}

export function useAccessHotels() {
  return useQuery<AccessHotel[]>({
    queryKey: ["/api/room-access/hotels"],
    queryFn: async () => (await apiRequest("GET", "/api/room-access/hotels")).json(),
    staleTime: 0,
  });
}

export function useAccessRooms(hotelId: number | null) {
  return useQuery<RoomsResponse>({
    queryKey: ["/api/room-access/hotels", hotelId, "rooms"],
    queryFn: async () => (await apiRequest("GET", `/api/room-access/hotels/${hotelId}/rooms`)).json(),
    enabled: hotelId !== null,
    staleTime: 0,
    refetchInterval: 30000,
  });
}

export function useRoomContext(hotelId: number, roomNumber: string) {
  return useQuery<{ hotelId: number; hotelName: string; roomNumber: string }>({
    queryKey: ["/api/room-access/context", hotelId, roomNumber],
    queryFn: async () => (await apiRequest("GET", `/api/room-access/context/${hotelId}/${encodeURIComponent(roomNumber)}`)).json(),
    enabled: Number.isSafeInteger(hotelId) && hotelId > 0 && !!roomNumber,
    staleTime: 0,
    retry: false,
  });
}

export function useRoomLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (data: { hotelId: number; roomNumber: string; guestName: string; password: string }) =>
      (await (await apiRequest("POST", "/api/auth/room-login", data)).json()) as AuthUser,
    onSuccess: async (user) => {
      await client.cancelQueries();
      client.removeQueries({ predicate: query => query.queryKey[0] !== "/api/auth/me" });
      client.setQueryData(["/api/auth/me"], user);
    },
    gcTime: 0,
  });
}

// Deliberately not a React Query mutation: the one-time password must never
// enter a query or mutation cache. The caller keeps it only in ephemeral UI state.
export async function issueRoomPass(room: AccessRoom, guestName: string, expiresAt?: string) {
  return await (await apiRequest("POST", `/api/room-access/rooms/${room.id}/issue`, {
    guestName, ...(expiresAt ? { expiresAt } : {}), expectedVersion: room.version,
  })).json() as { password: string; room: AccessRoom };
}

export function roomStayUrl(hotelId: number, roomNumber: string) {
  return roomStayLink(PUBLISHED_ORIGIN, hotelId, roomNumber);
}

export function exactExpiry(value: string | null) {
  if (!value) return "No expiry recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Invalid expiry — refresh the room";
  return `${date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "long" })} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`;
}
