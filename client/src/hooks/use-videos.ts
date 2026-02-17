import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type InsertVideo } from "@shared/routes"; // Use the schema directly from routes

// Define explicit types matching the schema
type Video = {
  id: number;
  youtubeUrl: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  createdAt: string | Date | null;
};

export function useVideos() {
  return useQuery({
    queryKey: [api.videos.list.path],
    queryFn: async () => {
      const res = await fetch(api.videos.list.path);
      if (!res.ok) throw new Error("Failed to fetch videos");
      // The schema returns dates as strings in JSON, but our type expects them
      // We can just cast or let it be flexible since we mostly display strings
      return await res.json() as Video[];
    },
  });
}

export function useCreateVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: InsertVideo) => {
      const res = await fetch(api.videos.create.path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to create video");
      }
      return await res.json() as Video;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.videos.list.path] });
    },
  });
}

export function useDeleteVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      // Manually construct the URL since we don't have a buildUrl helper exported
      const path = api.videos.delete.path.replace(':id', id.toString());
      const res = await fetch(path, {
        method: "DELETE",
      });
      
      if (!res.ok) {
        throw new Error("Failed to delete video");
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.videos.list.path] });
    },
  });
}
