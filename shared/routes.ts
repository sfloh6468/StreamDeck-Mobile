
import { z } from "zod";
import { insertVideoSchema, videos } from "./schema";

export const api = {
  videos: {
    list: {
      method: "GET" as const,
      path: "/api/videos" as const,
      responses: {
        200: z.array(z.custom<typeof videos.$inferSelect>()),
      },
    },
    create: {
      method: "POST" as const,
      path: "/api/videos" as const,
      input: insertVideoSchema,
      responses: {
        201: z.custom<typeof videos.$inferSelect>(),
        400: z.object({ message: z.string() }),
      },
    },
    delete: {
      method: "DELETE" as const,
      path: "/api/videos/:id" as const,
      responses: {
        204: z.void(),
        404: z.object({ message: z.string() }),
      },
    },
  },
};
