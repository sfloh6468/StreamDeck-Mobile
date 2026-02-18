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

  // Seed data with variety across languages and categories
  const existingVideos = await storage.getVideos();
  if (existingVideos.length <= 3) {
    const seedVideos = [
      {
        youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        title: "Top 10 Action Movie Scenes",
        description: "The most iconic action sequences in cinema history.",
        imageUrl: "https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg",
        language: "English",
        category: "Action",
      },
      {
        youtubeUrl: "https://www.youtube.com/watch?v=YoHD9XEInc0",
        title: "Best Comedy Moments",
        description: "Hilarious comedy clips that will make you laugh.",
        imageUrl: "https://img.youtube.com/vi/YoHD9XEInc0/maxresdefault.jpg",
        language: "English",
        category: "Comedy",
      },
      {
        youtubeUrl: "https://www.youtube.com/watch?v=5qap5aO4i9A",
        title: "Frozen - Let It Go",
        description: "Disney's beloved animated musical moment.",
        imageUrl: "https://img.youtube.com/vi/5qap5aO4i9A/maxresdefault.jpg",
        language: "English",
        category: "Kids",
      },
    ];

    for (const v of seedVideos) {
      await storage.createVideo(v);
    }
  }

  return httpServer;
}
