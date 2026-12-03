import { useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { GuestContact } from "@shared/service-links";

export type GuestContactContext = {
  guestContact: GuestContact | null;
  guestContactSource: "pms" | "manual" | "stay" | null;
};

export type AuthUser = {
  id: number;
  username: string;
  role: string;
  hotelName: string | null;
  logoUrl: string | null;
  landingPageEnabled: boolean;
  landingImage1: string | null;
  landingImage2: string | null;
  landingImage3: string | null;
  webrtcButtonImage: string | null;
  webrtcUrl: string | null;
  guestContact: GuestContact | null;
  guestContactSource: "pms" | "manual" | "stay" | null;
  roomAccess?: { hotelId: number; roomNumber: string } | null;
};

export function useAuth() {
  const queryClient = useQueryClient();
  const hadSession = useRef(false);
  const auth = useQuery<AuthUser | null>({
    queryKey: ["/api/auth/me"],
    queryFn: async () => {
      const res = await fetch("/api/auth/me", { credentials: "include" });
      if (!res.ok) return null;
      return await res.json();
    },
    staleTime: 0,
    refetchInterval: 30000,
    refetchIntervalInBackground: true,
  });
  useEffect(() => {
    if (auth.data) hadSession.current = true;
    if (auth.data === null && hadSession.current) {
      hadSession.current = false;
      // The public room context has no guest data. Preserve it as well, since
      // the room login may have just mounted during this same render.
      const guestData = (query: { queryKey: readonly unknown[] }) =>
        query.queryKey[0] !== "/api/auth/me" && query.queryKey[0] !== "/api/room-access/context";
      void queryClient.cancelQueries({ predicate: guestData });
      queryClient.removeQueries({ predicate: guestData });
    }
  }, [auth.data, queryClient]);
  return auth;
}

/** A rejected sign-in, with any server-provided wait already normalised to seconds. */
export class LoginError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfter: number | null) {
    super(message);
    this.name = "LoginError";
  }
}

/** Accepts delta-seconds or an HTTP date, per the Retry-After header grammar. */
function parseRetryAfterHeader(value: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const date = Date.parse(trimmed);
  return Number.isNaN(date) ? null : Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

async function toLoginError(res: Response): Promise<LoginError> {
  const text = await res.text().catch(() => "");
  let body: { message?: unknown; retryAfter?: unknown } = {};
  try { body = JSON.parse(text); } catch { /* Non-JSON proxy or error page. */ }
  const waits = [parseRetryAfterHeader(res.headers.get("Retry-After"))];
  if (typeof body.retryAfter === "number" && Number.isFinite(body.retryAfter) && body.retryAfter >= 0) {
    waits.push(Math.ceil(body.retryAfter));
  }
  const known = waits.filter((w): w is number => w !== null);
  const retryAfter = known.length ? Math.max(...known) : null;
  const message = typeof body.message === "string" && body.message ? body.message
    : res.status === 401 ? "Invalid username or password. Please try again."
    : "Sign-in failed. Please try again.";
  return new LoginError(message, res.status, retryAfter);
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ username, password }: { username: string; password: string }) => {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
        credentials: "include",
      });
      if (!res.ok) throw await toLoginError(res);
      return await res.json() as AuthUser;
    },
    onSuccess: async (user) => {
      await queryClient.cancelQueries();
      queryClient.removeQueries({ predicate: query => query.queryKey[0] !== "/api/auth/me" });
      queryClient.setQueryData(["/api/auth/me"], user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/auth/logout");
    },
    onSuccess: async () => {
      await queryClient.cancelQueries();
      queryClient.removeQueries({ predicate: query => query.queryKey[0] !== "/api/auth/me" });
      queryClient.setQueryData(["/api/auth/me"], null);
    },
  });
}
