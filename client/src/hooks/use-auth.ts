import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { GuestContact } from "@shared/service-links";

export type GuestContactContext = {
  guestContact: GuestContact | null;
  guestContactSource: "pms" | "manual" | null;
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
  guestContactSource: "pms" | "manual" | null;
};

export function useAuth() {
  return useQuery<AuthUser | null>({
    queryKey: ["/api/auth/me"],
    queryFn: async () => {
      const res = await fetch("/api/auth/me", { credentials: "include" });
      if (!res.ok) return null;
      return await res.json();
    },
    staleTime: 0,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ username, password }: { username: string; password: string }) => {
      const res = await apiRequest("POST", "/api/auth/login", { username, password });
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
