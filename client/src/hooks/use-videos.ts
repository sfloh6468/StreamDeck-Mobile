import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

type Video = {
  id: number;
  userId: number;
  youtubeUrl: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  language: string;
  category: string;
  createdAt: string | Date | null;
};

type InsertVideo = {
  youtubeUrl: string;
  title: string;
  description?: string | null;
  imageUrl?: string | null;
  language: string;
  category: string;
};

export function useVideos() {
  return useQuery({
    queryKey: ["/api/videos"],
    queryFn: async () => {
      const res = await fetch("/api/videos", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch videos");
      return await res.json() as Video[];
    },
  });
}

export function useCreateVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: InsertVideo) => {
      const res = await fetch("/api/videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        credentials: "include",
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to create video");
      }
      return await res.json() as Video;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/videos"] });
    },
  });
}

export function useDeleteVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/videos/${id}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error("Failed to delete video");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/videos"] });
    },
  });
}
