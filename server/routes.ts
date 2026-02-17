
import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertVideoSchema } from "@shared/schema";

export async function registerRoutes(
  httpServer: Server,
  app: Express,
): Promise<Server> {
  app.get("/api/videos", async (_req, res) => {
    const videos = await storage.getVideos();
    res.json(videos);
  });

  app.post("/api/videos", async (req, res) => {
    const result = insertVideoSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ message: "Invalid video data" });
    }
    const video = await storage.createVideo(result.data);
    res.status(201).json(video);
  });

  app.delete("/api/videos/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) {
      return res.status(400).json({ message: "Invalid ID" });
    }
    await storage.deleteVideo(id);
    res.status(204).send();
  });

  // Seed data
  const existingVideos = await storage.getVideos();
  if (existingVideos.length === 0) {
    await storage.createVideo({
      youtubeUrl: "https://www.youtube.com/watch?v=LXb3EKWsInQ",
      title: "COSTA RICA IN 4K 60fps HDR (ULTRA HD)",
      description: "Experience the beauty of Costa Rica in 4K resolution.",
      imageUrl: "https://img.youtube.com/vi/LXb3EKWsInQ/maxresdefault.jpg",
    });
    await storage.createVideo({
      youtubeUrl: "https://www.youtube.com/watch?v=linlz7-Pnvw",
      title: "Japan in 8K 60fps",
      description: "Exploring the vibrant culture and scenery of Japan.",
      imageUrl: "https://img.youtube.com/vi/linlz7-Pnvw/maxresdefault.jpg",
    });
     await storage.createVideo({
      youtubeUrl: "https://www.youtube.com/watch?v=P7p84QZ_a-Y",
      title: "Norway 4K - Scenic Relaxation Film",
      description: "Relaxing music with beautiful nature scenery of Norway.",
      imageUrl: "https://img.youtube.com/vi/P7p84QZ_a-Y/maxresdefault.jpg",
    });
  }

  return httpServer;
}
