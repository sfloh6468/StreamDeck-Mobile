export type VideoHealthProgress = {
  checked: number;
  total: number;
  recovered: number;
};

export type VideoRetryJob = VideoHealthProgress & {
  id: string;
  userId: number;
  status: "queued" | "running" | "complete" | "failed";
  createdAt: string;
  finishedAt: string | null;
  error: string | null;
  result: UnavailableRetryResult;
};

export type VideoHealthResult = {
  id: number;
  userId: number;
  title: string;
  status: "available" | "unavailable" | "unknown";
  reason: string | null;
};

export type UnavailableRetryResult = {
  checked: number;
  recovered: number;
  stillBroken: number;
  unknown: number;
  results: VideoHealthResult[];
};

export type VideoHealthStreamEvent =
  | { type: "progress"; data: VideoHealthProgress }
  | { type: "complete"; data: UnavailableRetryResult }
  | { type: "error"; message: string }
  | { type: "heartbeat" };
