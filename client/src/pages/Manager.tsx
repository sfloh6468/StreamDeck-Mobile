import { useState, useMemo, useEffect, useRef } from "react";
import { RoomAccessEntry } from "@/components/RoomAccessPanel";
import { VideoHealthEmailSettings } from "@/components/VideoHealthEmailSettings";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { fetchVideoRetryJobs } from "@/lib/video-health-progress";
import type { VideoRetryJob } from "@shared/video-health-progress";
import { useLogout, type AuthUser } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Trash2, LogOut, Loader2, Hotel, ArrowLeft, X, Youtube, Image as ImageIcon, Type, FileText, Globe, Tag, Film, Power, Users, Key, Share2, Check, Ticket, Download, Clock, Pencil, AlertCircle, RefreshCw } from "lucide-react";
import { LANGUAGES, CATEGORIES } from "@shared/schema";

type HotelUser = { id: number; username: string; hotelName: string; isActive: boolean; parentUserId: number | null; unavailableVideoCount?: number };
type VideoHealth = { status: "available" | "unavailable" | "unknown"; reason: string | null };
type HealthResult = VideoHealth & { id: number; title: string; userId: number };
type HotelRetryResult = { checked: number; recovered: number; stillBroken: number; unknown: number; results: HealthResult[] };
type BulkRetryResult = {
  fullCheck?: boolean;
  totalChecked: number;
  totalRecovered: number;
  totalStillUnavailable: number;
  totalUnknown: number;
  perHotel: { userId: number; hotelName: string; username: string; checked: number; recovered: number; stillUnavailable: number; unknown: number; results: HealthResult[] }[];
};
type Video = { id: number; userId: number; youtubeUrl: string; title: string; description: string | null; imageUrl: string | null; language: string; category: string; isAvailable: boolean; lastCheckedAt: string | null; createdAt: string };
type AccessCode = {
  id: number; code: string; userId: number; durationDays: number; status: string;
  activatedAt: string | null; expiresAt: string | null; createdAt: string; computedStatus: string;
};

const formSchema = z.object({
  title: z.string().min(1, "Title is required"),
  youtubeUrl: z.string().url("Must be a valid URL").refine((url) => /youtube\.com|youtu\.be|dailymotion\.com|dai\.ly/.test(url), { message: "Must be a YouTube or Dailymotion URL" }),
  description: z.string().optional(),
  imageUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")),
  language: z.string().min(1, "Language is required"),
  category: z.string().min(1, "Category is required"),
});

type FormData = z.infer<typeof formSchema>;

export default function Manager({ user }: { user: AuthUser }) {
  const [selectedUser, setSelectedUser] = useState<HotelUser | null>(null);
  const [videoFilter, setVideoFilter] = useState<"all" | "unavailable">("all");
  const [showAddForm, setShowAddForm] = useState(false);
  const [showSubAccountForm, setShowSubAccountForm] = useState<HotelUser | null>(null);
  const [subAccountPassword, setSubAccountPassword] = useState("");
  const [shareVideo, setShareVideo] = useState<Video | null>(null);
  const [shareUserIds, setShareUserIds] = useState<number[]>([]);
  const [editVideo, setEditVideo] = useState<Video | null>(null);
  const [replaceUrlVideoId, setReplaceUrlVideoId] = useState<number | null>(null);
  const [replaceUrlValue, setReplaceUrlValue] = useState("");
  const [showAccessCodes, setShowAccessCodes] = useState<HotelUser | null>(null);
  const [bulkRetryResult, setBulkRetryResult] = useState<BulkRetryResult | null>(null);
  const [healthResults, setHealthResults] = useState<Record<number, VideoHealth>>({});
  const [generateCount, setGenerateCount] = useState("50");
  const [generateDuration, setGenerateDuration] = useState("1");
  const [codeFilter, setCodeFilter] = useState<"all" | "unused" | "active" | "expired">("all");
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const logout = useLogout();

  const refreshLibraries = () => {
    void queryClient.invalidateQueries({
      predicate: (query) => {
        const key = query.queryKey[0];
        return typeof key === "string" && (key.startsWith("/api/videos") || key === "/api/hotel-users");
      },
    });
  };

  const rememberResults = (results: HealthResult[]) => {
    setHealthResults((previous) => ({
      ...previous,
      ...Object.fromEntries(results.map((result) => [result.id, { status: result.status, reason: result.reason }])),
    }));
  };

  const showHotelResults = (userId: number, data: HotelRetryResult, fullCheck = false) => {
    const hotel = hotelUsers?.find((candidate) => candidate.id === userId);
    rememberResults(data.results);
    setBulkRetryResult({
      fullCheck,
      totalChecked: data.checked,
      totalRecovered: data.recovered,
      totalStillUnavailable: data.stillBroken,
      totalUnknown: data.unknown,
      perHotel: [{
        userId, hotelName: hotel?.hotelName || `Hotel #${userId}`, username: hotel?.username || "",
        checked: data.checked, recovered: data.recovered, stillUnavailable: data.stillBroken,
        unknown: data.unknown, results: data.results,
      }],
    });
  };

  const openResultReplacement = (result: HealthResult, hotelId: number) => {
    const owner = hotelUsers?.find((hotel) => hotel.id === hotelId)
      || hotelUsers?.find((hotel) => hotel.id === result.userId);
    if (!owner) {
      toast({ title: "Library unavailable", description: "Refresh the hotel accounts and try again.", variant: "destructive" });
      return;
    }
    setSelectedUser(owner);
    setVideoFilter("all");
    setReplaceUrlVideoId(result.id);
    setReplaceUrlValue("");
    setBulkRetryResult(null);
  };

  const { data: hotelUsers, isLoading: loadingUsers } = useQuery<HotelUser[]>({
    queryKey: ["/api/hotel-users"],
    queryFn: async () => {
      const res = await fetch("/api/hotel-users", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch users");
      return await res.json();
    },
  });

  const { data: videos, isLoading: loadingVideos } = useQuery<Video[]>({
    queryKey: ["/api/videos/user", selectedUser?.id],
    queryFn: async () => {
      const res = await fetch(`/api/videos/user/${selectedUser!.id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch videos");
      return await res.json();
    },
    enabled: !!selectedUser,
  });

  const retryJobsQuery = useQuery({
    queryKey: ["/api/videos/retry-jobs"],
    queryFn: fetchVideoRetryJobs,
    refetchInterval: 2000,
    refetchIntervalInBackground: true,
  });
  const retryJobs = retryJobsQuery.data ?? [];
  const seenFinishedJobs = useRef(new Set<string>());
  useEffect(() => {
    for (const job of retryJobs) {
      if (job.finishedAt && !seenFinishedJobs.current.has(job.id)) {
        seenFinishedJobs.current.add(job.id);
        refreshLibraries();
        rememberResults(job.result.results);
      }
    }
  }, [retryJobsQuery.data]);
  const selectedRetryJob = retryJobs.find(job =>
    job.userId === (selectedUser?.parentUserId || selectedUser?.id) && !job.finishedAt);

  const accessCodeUserId = showAccessCodes ? (showAccessCodes.parentUserId || showAccessCodes.id) : null;
  const { data: accessCodes, isLoading: loadingCodes } = useQuery<AccessCode[]>({
    queryKey: ["/api/access-codes", accessCodeUserId],
    queryFn: async () => {
      const res = await fetch(`/api/access-codes/${accessCodeUserId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch codes");
      return await res.json();
    },
    enabled: !!accessCodeUserId,
  });

  const toggleActive = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("PATCH", `/api/users/${id}/toggle-active`);
      return await res.json();
    },
    onSuccess: (data: { id: number; isActive: boolean }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/hotel-users"] });
      toast({ title: data.isActive ? "Activated" : "Deactivated", description: `Account has been ${data.isActive ? "activated" : "deactivated"}.` });
    },
  });

  const createSubAccount = useMutation({
    mutationFn: async ({ parentId, password }: { parentId: number; password: string }) => {
      const res = await apiRequest("POST", `/api/users/${parentId}/sub-account`, { password });
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hotel-users"] });
      toast({ title: "Sub-account created", description: "New guest login created with shared video library." });
      setShowSubAccountForm(null);
      setSubAccountPassword("");
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err?.message || "Failed to create sub-account.", variant: "destructive" });
    },
  });

  const healthCheck = useMutation({
    mutationFn: async (userId: number) => {
      const res = await apiRequest("POST", `/api/videos/health-check/${userId}`);
      return await res.json();
    },
    onSuccess: (data: { checked: number; unavailable: number; unknown: number; results: HealthResult[] }, userId) => {
      refreshLibraries();
      showHotelResults(userId, {
        ...data, recovered: data.results.filter((result) => result.status === "available").length,
        stillBroken: data.unavailable,
      }, true);
      toast({ title: "Health check complete", description: `Checked ${data.checked} videos. ${data.unavailable} unavailable, ${data.unknown} unknown.` });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const bulkRetryAll = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/videos/health-check-all-unavailable`);
      return await res.json() as BulkRetryResult;
    },
    onSuccess: (data) => {
      refreshLibraries();
      rememberResults(data.perHotel.flatMap((hotel) => hotel.results));
      setBulkRetryResult(data);
      toast({
        title: "Bulk retry complete",
        description: `Checked ${data.totalChecked} unique videos across ${data.perHotel.length} hotel${data.perHotel.length === 1 ? "" : "s"}. ${data.totalRecovered} recovered, ${data.totalStillUnavailable} unavailable, ${data.totalUnknown} unknown.`,
      });
    },
    onError: (err: Error) => {
      // Some checks may have saved before a later hotel failed to load.
      refreshLibraries();
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const retryAllUnavailable = useMutation({
    mutationFn: async (userId: number) => {
      const res = await apiRequest("POST", `/api/videos/health-check/${userId}/unavailable`);
      return await res.json() as VideoRetryJob;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/videos/retry-jobs"] });
      toast({ title: "Retry running on server", description: "You can refresh or close this page. Return here to see progress and results." });
    },
    onError: (err: Error) => {
      refreshLibraries();
      void queryClient.invalidateQueries({ queryKey: ["/api/videos/retry-jobs"] });
      toast({ title: "Could not confirm retry", description: `${err.message} Reconnect to check whether it started before trying again.`, variant: "destructive" });
    },
  });
  const deleteVideo = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/videos/manage/${id}`);
    },
    onSuccess: () => {
      refreshLibraries();
      toast({ title: "Deleted", description: "Video removed." });
    },
  });

  const updateVideo = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<FormData> }) => {
      const res = await apiRequest("PATCH", `/api/videos/manage/${id}`, data);
      return await res.json();
    },
    onSuccess: (data: { health?: VideoHealth }, variables) => {
      refreshLibraries();
      if (data.health) setHealthResults((previous) => ({ ...previous, [variables.id]: data.health! }));
      setEditVideo(null);
      toast({
        title: "Updated",
        description: data.health
          ? `${data.health.status === "available" ? "URL verified." : "URL saved; hidden from guests until verified."} ${data.health.status === "unknown" ? "Verification unknown. " : ""}${data.health.reason || ""}`
          : "Video updated successfully.",
        variant: data.health?.status === "unavailable" ? "destructive" : "default",
      });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const retryHealthCheck = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/videos/manage/${id}/health-check`);
      return await res.json() as VideoHealth & { id: number; isAvailable: boolean; lastCheckedAt: string | null };
    },
    onSuccess: (data) => {
      refreshLibraries();
      setHealthResults((previous) => ({ ...previous, [data.id]: { status: data.status, reason: data.reason } }));
      toast({
        title: data.status === "available" ? "Video is back" : data.status === "unknown" ? "Verification unknown" : "Still unavailable",
        description: data.reason || (data.status === "available" ? "Health check passed." : "Could not verify playback. Try again or replace the URL."),
        variant: data.status === "unavailable" ? "destructive" : "default",
      });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const replaceUrl = useMutation({
    mutationFn: async ({ id, youtubeUrl }: { id: number; youtubeUrl: string }) => {
      const res = await apiRequest("PATCH", `/api/videos/manage/${id}`, { youtubeUrl });
      return await res.json();
    },
    onSuccess: (data: { health?: VideoHealth }, vars) => {
      refreshLibraries();
      if (data.health) setHealthResults((previous) => ({ ...previous, [vars.id]: data.health! }));
      setReplaceUrlVideoId(null);
      setReplaceUrlValue("");
      const health = data.health;
      toast({
        title: health?.status === "available" ? "URL replaced and verified" : "URL saved",
        description: health?.status === "available"
          ? health.reason || "Video is available to guests."
          : `${health?.status === "unavailable" ? "URL unavailable." : "Verification unknown."} Hidden from guests until verified. ${health?.reason || "Try Retry shortly."}`,
        variant: health?.status === "unavailable" ? "destructive" : "default",
      });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message || "Failed to replace URL.", variant: "destructive" });
    },
  });

  const generateCodes = useMutation({
    mutationFn: async ({ userId, count, durationDays }: { userId: number; count: number; durationDays: number }) => {
      const res = await apiRequest("POST", `/api/access-codes/${userId}/generate`, { count, durationDays });
      return await res.json();
    },
    onSuccess: (data: AccessCode[]) => {
      queryClient.invalidateQueries({ queryKey: ["/api/access-codes", accessCodeUserId] });
      toast({ title: "Generated", description: `${data.length} access codes created.` });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteCode = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/access-codes/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/access-codes", accessCodeUserId] });
    },
  });

  const deleteAllCodes = useMutation({
    mutationFn: async (userId: number) => {
      await apiRequest("DELETE", `/api/access-codes/user/${userId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/access-codes", accessCodeUserId] });
      toast({ title: "Cleared", description: "All access codes removed." });
    },
  });

  const openShareModal = async (video: Video) => {
    setShareVideo(video);
    try {
      const res = await fetch(`/api/videos/${video.id}/shares`, { credentials: "include" });
      if (res.ok) {
        const shares = await res.json();
        setShareUserIds(shares.map((s: { userId: number }) => s.userId));
      } else {
        setShareUserIds([]);
      }
    } catch {
      setShareUserIds([]);
    }
  };

  const saveShares = useMutation({
    mutationFn: async ({ videoId, userIds }: { videoId: number; userIds: number[] }) => {
      const res = await apiRequest("PUT", `/api/videos/${videoId}/shares`, { userIds });
      return await res.json();
    },
    onSuccess: () => {
      toast({ title: "Shared", description: "Video sharing updated." });
      setShareVideo(null);
      setShareUserIds([]);
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to update sharing.", variant: "destructive" });
    },
  });

  const toggleShareUser = (userId: number) => {
    setShareUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: { language: "English", category: "Action" },
  });

  const onSubmitVideo = async (data: FormData) => {
    if (!selectedUser) return;
    try {
      await apiRequest("POST", `/api/videos/user/${selectedUser.id}`, {
        title: data.title,
        youtubeUrl: data.youtubeUrl,
        description: data.description || null,
        imageUrl: data.imageUrl || null,
        language: data.language,
        category: data.category,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/videos/user", selectedUser.id] });
      toast({ title: "Success", description: `Video added to ${selectedUser.hotelName}'s library.` });
      reset();
      setShowAddForm(false);
    } catch {
      toast({ title: "Error", description: "Failed to add video.", variant: "destructive" });
    }
  };

  const parentUsers = useMemo(() => {
    if (!hotelUsers) return [];
    return hotelUsers.filter((u) => !u.parentUserId);
  }, [hotelUsers]);

  const getSubAccounts = (parentId: number) => {
    if (!hotelUsers) return [];
    return hotelUsers.filter((u) => u.parentUserId === parentId);
  };

  const filteredCodes = useMemo(() => {
    if (!accessCodes) return [];
    if (codeFilter === "all") return accessCodes;
    return accessCodes.filter((c) => c.computedStatus === codeFilter);
  }, [accessCodes, codeFilter]);

  const exportCodes = () => {
    if (!filteredCodes || !showAccessCodes) return;
    const lines: string[] = [];
    lines.push("Code,Duration (Days),Status,Activated,Expires");
    for (const c of filteredCodes) {
      const activated = c.activatedAt ? new Date(c.activatedAt).toLocaleString() : "";
      const expires = c.expiresAt ? new Date(c.expiresAt).toLocaleString() : "";
      lines.push(`${c.code},${c.durationDays},${c.computedStatus},"${activated}","${expires}"`);
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `access-codes-${showAccessCodes.username}-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const inputClass = "w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all";
  const selectClass = "w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all appearance-none";

  const extractThumbnail = (url: string): string | null => {
    const ytMatch = url.match(/(?:v=|youtu\.be\/)([^&\s]+)/);
    if (ytMatch) return `https://img.youtube.com/vi/${ytMatch[1]}/hqdefault.jpg`;
    const dmMatch = url.match(/dailymotion\.com\/video\/([^_\s?]+)/) || url.match(/dai\.ly\/([^_\s?]+)/);
    if (dmMatch) return `https://www.dailymotion.com/thumbnail/video/${dmMatch[1]}`;
    return null;
  };

  return (
    <div className="min-h-screen text-foreground">
      <header className="ra-staff-header sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-white/5 px-6 py-4 md:px-12 md:py-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img src="/app-logo.png" alt="StreamDeck Mobile" className="w-12 h-12 rounded-xl shadow-lg shadow-primary/20" />
          <div>
            <h1 className="text-2xl md:text-3xl font-display font-bold text-white tracking-tight">
              StreamDeck <span className="text-primary">Mobile</span>
            </h1>
            <p className="text-xs md:text-sm text-gray-400 font-medium tracking-wide uppercase">Manager Dashboard</p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <RoomAccessEntry />
          {selectedUser && (
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setShowAddForm(true)}
              className="flex items-center gap-2 px-5 py-3 bg-white/10 hover:bg-white/20 text-white rounded-full font-semibold backdrop-blur-sm border border-white/5 transition-colors"
              data-testid="button-add-video"
            >
              <Plus className="w-5 h-5" />
              <span className="hidden sm:inline">Add Video</span>
            </motion.button>
          )}
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => logout.mutate()}
            className="flex items-center gap-2 px-4 py-3 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-full transition-colors border border-white/5"
            data-testid="button-logout"
          >
            <LogOut className="w-5 h-5" />
            <span className="hidden sm:inline">Logout</span>
          </motion.button>
        </div>
      </header>

      <main className="container mx-auto px-6 py-8 md:px-12">
        {retryJobsQuery.isError && (
          <div role="alert" className="mb-4 p-4 border border-amber-500/40 rounded-xl text-amber-200">
            Cannot reconnect to retry progress. Jobs continue on the server.
            <button className="ml-3 underline" onClick={() => void retryJobsQuery.refetch()}>Reconnect</button>
          </div>
        )}
        {retryJobs.length > 0 && (
          <section aria-label="Hotel retry jobs" className="mb-6 space-y-3">
            <h2 className="text-lg font-semibold">Hotel retry jobs</h2>
            <p className="text-sm text-gray-400">Retries continue when you refresh or close this page. Results remain available for 24 hours.</p>
            {retryJobs.map(job => (
              <div key={job.id} data-testid={`retry-job-${job.userId}`} className="p-4 border border-white/10 rounded-xl flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold break-words">{hotelUsers?.find(h => h.id === job.userId)?.hotelName || `Hotel #${job.userId}`}</p>
                  <p role="status" className="text-sm" data-testid={`retry-job-progress-${job.userId}`}>
                    {job.status === "queued" ? "Queued — " : job.status === "running" ? "Running — " : job.status === "complete" ? "Complete — " : "Failed — "}
                    {job.checked} / {job.total} checked, {job.recovered} recovered
                  </p>
                  {job.error && <p className="text-sm text-amber-200">{job.error}</p>}
                </div>
                {job.finishedAt && <button className="px-3 py-2 rounded-lg bg-white/10" data-testid={`button-retry-results-${job.userId}`} onClick={() => showHotelResults(job.userId, job.result)}>View results</button>}
              </div>
            ))}
          </section>
        )}
        {!selectedUser && <VideoHealthEmailSettings />}
        {!selectedUser ? (
          <div>
            <div className="flex items-center gap-3 mb-6">
              <Hotel className="w-6 h-6 text-primary" />
              <h2 className="text-2xl md:text-3xl font-bold text-white" data-testid="text-select-user">
                Select a User Account
              </h2>
            </div>
            <p className="text-gray-400 mb-6 text-lg">Choose a hotel/guest account to manage their video library</p>

            {(() => {
              const totalUnavailable = (hotelUsers || []).filter((u) => !u.parentUserId).reduce((s, u) => s + (u.unavailableVideoCount || 0), 0);
              const hotelsAffected = (hotelUsers || []).filter((u) => !u.parentUserId && (u.unavailableVideoCount || 0) > 0).length;
              if (totalUnavailable === 0) return null;
              return (
                <div className="mb-8 flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30" data-testid="banner-bulk-retry">
                  <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
                  <span className="text-sm text-red-200 flex-1">
                    {totalUnavailable} hidden video{totalUnavailable === 1 ? "" : "s"} awaiting verification across {hotelsAffected} hotel{hotelsAffected === 1 ? "" : "s"}.
                  </span>
                  <motion.button
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => bulkRetryAll.mutate()}
                    disabled={bulkRetryAll.isPending}
                    className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white rounded-lg font-semibold text-sm shrink-0"
                    data-testid="button-bulk-retry-all"
                  >
                    {bulkRetryAll.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                    {bulkRetryAll.isPending ? "Retrying all hotels..." : "Retry hidden videos across all hotels"}
                  </motion.button>
                </div>
              );
            })()}

            {loadingUsers ? (
              <div className="h-[40vh] flex items-center justify-center">
                <Loader2 className="w-12 h-12 animate-spin text-primary" />
              </div>
            ) : !hotelUsers || hotelUsers.length === 0 ? (
              <div className="h-[30vh] flex flex-col items-center justify-center text-gray-500">
                <div className="w-20 h-20 rounded-full bg-secondary flex items-center justify-center mb-4">
                  <Hotel className="w-8 h-8 opacity-50" />
                </div>
                <h3 className="text-xl font-bold text-white mb-2">No user accounts found</h3>
                <p className="max-w-md text-center">Ask the supervisor to create user accounts first.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {parentUsers.map((hu) => {
                  const subs = getSubAccounts(hu.id);
                  return (
                    <div
                      key={hu.id}
                      className={`bg-card border rounded-2xl p-6 ${hu.isActive ? "border-white/10" : "border-red-500/30 opacity-60"}`}
                      data-testid={`card-user-${hu.id}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <motion.button
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => { setVideoFilter("all"); setSelectedUser(hu); }}
                          className="flex items-center gap-3 text-left min-w-0"
                          data-testid={`button-select-user-${hu.id}`}
                        >
                          <div className="p-2 bg-primary/20 rounded-lg shrink-0">
                            <Hotel className="w-5 h-5 text-primary" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-lg font-semibold text-white truncate">{hu.hotelName}</h3>
                              {!hu.isActive && (
                                <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 shrink-0" data-testid={`badge-inactive-${hu.id}`}>Inactive</span>
                              )}
                            </div>
                            <p className="text-sm text-gray-400 truncate">@{hu.username}</p>
                          </div>
                        </motion.button>
                        <div className="flex items-center gap-1 shrink-0">
                          {(hu.unavailableVideoCount ?? 0) > 0 && (
                            <motion.button
                              whileHover={{ scale: 1.1 }}
                              whileTap={{ scale: 0.9 }}
                              onClick={(e) => { e.stopPropagation(); setVideoFilter("unavailable"); setSelectedUser(hu); }}
                              className="flex items-center gap-1 px-2 py-1 rounded-full bg-red-600/90 hover:bg-red-600 text-white text-xs font-bold shadow-lg shadow-red-900/30"
                              title={`${hu.unavailableVideoCount} unavailable video${hu.unavailableVideoCount === 1 ? "" : "s"} - click to view`}
                              data-testid={`badge-unavailable-count-${hu.id}`}
                            >
                              <AlertCircle className="w-3 h-3" />
                              {hu.unavailableVideoCount}
                            </motion.button>
                          )}
                          <motion.button
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.9 }}
                            onClick={(e) => { e.stopPropagation(); setShowAccessCodes(hu); }}
                            className="p-2 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10 transition-colors"
                            title="Access codes"
                            data-testid={`button-access-codes-${hu.id}`}
                          >
                            <Ticket className="w-4 h-4" />
                          </motion.button>
                          <motion.button
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.9 }}
                            onClick={(e) => { e.stopPropagation(); setShowSubAccountForm(hu); }}
                            className="p-2 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10 transition-colors"
                            title="Add guest login"
                            data-testid={`button-add-sub-${hu.id}`}
                          >
                            <Users className="w-4 h-4" />
                          </motion.button>
                          <motion.button
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.9 }}
                            onClick={(e) => { e.stopPropagation(); toggleActive.mutate(hu.id); }}
                            className={`p-2 rounded-lg transition-colors ${hu.isActive ? "text-green-500 hover:text-red-400 hover:bg-red-500/10" : "text-gray-500 hover:text-green-400 hover:bg-green-500/10"}`}
                            title={hu.isActive ? "Deactivate" : "Activate"}
                            data-testid={`button-toggle-active-${hu.id}`}
                          >
                            <Power className="w-4 h-4" />
                          </motion.button>
                        </div>
                      </div>

                      {subs.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-white/5 space-y-2">
                          <p className="text-xs text-gray-500 uppercase tracking-wider font-medium">Guest Logins ({subs.length + 1})</p>
                          {subs.map((sub) => (
                            <div key={sub.id} className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/5 ${!sub.isActive ? "opacity-50" : ""}`} data-testid={`sub-account-${sub.id}`}>
                              <div className="flex items-center gap-2 min-w-0">
                                <Key className="w-3 h-3 text-gray-500 shrink-0" />
                                <span className="text-sm text-gray-300 truncate">Guest #{sub.id}</span>
                                {!sub.isActive && (
                                  <span className="text-xs px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-400 shrink-0" data-testid={`badge-inactive-${sub.id}`}>Inactive</span>
                                )}
                              </div>
                              <motion.button
                                whileHover={{ scale: 1.1 }}
                                whileTap={{ scale: 0.9 }}
                                onClick={(e) => { e.stopPropagation(); toggleActive.mutate(sub.id); }}
                                className={`p-1.5 rounded-lg transition-colors ${sub.isActive ? "text-green-500 hover:text-red-400 hover:bg-red-500/10" : "text-gray-500 hover:text-green-400 hover:bg-green-500/10"}`}
                                title={sub.isActive ? "Deactivate" : "Activate"}
                                data-testid={`button-toggle-active-${sub.id}`}
                              >
                                <Power className="w-3 h-3" />
                              </motion.button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div>
            <button
              onClick={() => { setSelectedUser(null); setVideoFilter("all"); }}
              className="flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors rounded-lg px-3 py-2"
              data-testid="button-back-users"
            >
              <ArrowLeft className="w-5 h-5" />
              <span className="text-lg">Back to User Accounts</span>
            </button>

            <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
              <div className="flex items-center gap-3">
                <Hotel className="w-6 h-6 text-primary" />
                <h2 className="text-2xl md:text-3xl font-bold text-white" data-testid="text-user-videos-title">
                  {selectedUser.hotelName} - Video Library
                </h2>
              </div>
              {videos && videos.length > 0 && (
                <button
                  onClick={() => healthCheck.mutate(selectedUser.id)}
                  disabled={healthCheck.isPending}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white/5 border border-white/10 text-gray-300 hover:bg-white/10 hover:text-white transition-colors text-sm disabled:opacity-50"
                  data-testid="button-health-check"
                  title="Check all video URLs for availability"
                >
                  {healthCheck.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  {healthCheck.isPending ? "Checking..." : "Check Now"}
                </button>
              )}
            </div>

            {loadingVideos ? (
              <div className="h-[40vh] flex items-center justify-center">
                <Loader2 className="w-12 h-12 animate-spin text-primary" />
              </div>
            ) : !videos || videos.length === 0 ? (
              <div className="h-[30vh] flex flex-col items-center justify-center text-gray-500">
                <div className="w-20 h-20 rounded-full bg-secondary flex items-center justify-center mb-4">
                  <Film className="w-8 h-8 opacity-50" />
                </div>
                <h3 className="text-xl font-bold text-white mb-2">No videos yet</h3>
                <p className="max-w-md text-center mb-6">Add videos to {selectedUser.hotelName}'s library.</p>
                <button
                  onClick={() => setShowAddForm(true)}
                  className="px-8 py-3 rounded-full bg-primary text-white font-semibold shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all"
                  data-testid="button-add-first-video"
                >
                  Add Video
                </button>
              </div>
            ) : (
              <>
              {videoFilter === "unavailable" && (
                <div className="mb-4 flex flex-wrap items-center gap-3 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30" data-testid="filter-unavailable-banner">
                  <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
                  <div className="text-sm text-red-300 flex-1 min-w-0">
                    <span>Showing hidden videos — unavailable or awaiting verification ({videos.filter((v) => v.isAvailable === false).length})</span>
                    {selectedRetryJob && (
                      <p role="status" aria-live="polite" aria-atomic="true" className="mt-1 text-white" data-testid="text-retry-progress">
                        {`${selectedRetryJob.checked} / ${selectedRetryJob.total} checked, ${selectedRetryJob.recovered} recovered`}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => selectedUser && retryAllUnavailable.mutate(selectedUser.id)}
                    disabled={retryAllUnavailable.isPending || !!selectedRetryJob || retryJobsQuery.isPending || retryJobsQuery.isError || videos.filter((v) => v.isAvailable === false).length === 0}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-red-600/80 hover:bg-red-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold transition-colors"
                    data-testid="button-retry-all-unavailable"
                  >
                    {retryAllUnavailable.isPending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Retry all
                  </button>
                  <button
                    onClick={() => setVideoFilter("all")}
                    className="text-xs px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white transition-colors"
                    data-testid="button-clear-filter"
                  >
                    Show all
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {videos.filter((v) => videoFilter === "all" ? true : v.isAvailable === false).map((video) => {
                  const thumbnail = video.imageUrl || extractThumbnail(video.youtubeUrl);
                  const health = healthResults[video.id];
                  return (
                    <motion.div
                      key={video.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`bg-card border rounded-2xl overflow-hidden group ${video.isAvailable === false ? "border-red-500/40" : "border-white/10"}`}
                      data-testid={`card-video-${video.id}`}
                    >
                      <div className="aspect-video bg-secondary relative">
                        {thumbnail && (
                          <img src={thumbnail} alt={video.title} className={`w-full h-full object-cover ${video.isAvailable === false ? "opacity-50 grayscale" : ""}`} />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-transparent" />
                        <div className="absolute top-3 left-3 right-12">
                          <h3 className="font-bold text-white text-sm drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] line-clamp-2" data-testid={`text-title-${video.id}`}>{video.title}</h3>
                        </div>
                        {video.isAvailable === false && (
                          <div className="absolute bottom-2 left-2 flex items-center gap-1 px-2 py-1 rounded-md bg-red-600/90 text-white text-xs font-semibold shadow-lg" data-testid={`badge-unavailable-${video.id}`}>
                            <AlertCircle className="w-3 h-3" />
                            {health?.status === "unknown" ? "Verification unknown" : "Hidden from guests"}
                          </div>
                        )}
                      </div>
                      {video.lastCheckedAt && (
                        <div className="px-3 pt-2 text-[10px] text-gray-500" data-testid={`text-last-checked-${video.id}`}>
                          Checked {new Date(video.lastCheckedAt).toLocaleString()}
                        </div>
                      )}
                      {health && (
                        <p className={`px-3 pt-2 text-xs ${health.status === "unknown" ? "text-amber-300" : health.status === "unavailable" ? "text-red-300" : "text-green-400"}`} data-testid={`video-health-reason-${video.id}`}>
                          {health.status === "unknown" ? "Unknown" : health.status === "unavailable" ? "Unavailable" : "Available"}: {health.reason || "No additional details returned."}
                        </p>
                      )}
                      {replaceUrlVideoId === video.id && (
                        <div className="px-3 pt-2 space-y-2" data-testid={`replace-url-editor-${video.id}`}>
                          <UrlSuggestions
                            videoId={video.id}
                            onPick={(url) => {
                              setReplaceUrlValue(url);
                            }}
                            disabled={replaceUrl.isPending}
                          />
                          <label htmlFor={`replacement-url-${video.id}`} className="block text-xs text-gray-400">Choose a suggestion or enter a URL manually, then save.</label>
                          <input
                            id={`replacement-url-${video.id}`}
                            type="url"
                            disabled={replaceUrl.isPending}
                            value={replaceUrlValue}
                            onChange={(e) => setReplaceUrlValue(e.target.value)}
                            placeholder="https://youtube.com/watch?v=..."
                            className="w-full px-2 py-1.5 rounded-md bg-secondary/50 border border-white/10 text-white text-xs placeholder:text-gray-600 focus:outline-none focus:border-primary"
                            autoFocus
                            data-testid={`input-replace-url-${video.id}`}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && replaceUrlValue.trim() && !replaceUrl.isPending) {
                                replaceUrl.mutate({ id: video.id, youtubeUrl: replaceUrlValue.trim() });
                              } else if (e.key === "Escape") {
                                setReplaceUrlVideoId(null);
                                setReplaceUrlValue("");
                              }
                            }}
                          />
                          <div className="flex gap-2 justify-end">
                            <button
                              onClick={() => { setReplaceUrlVideoId(null); setReplaceUrlValue(""); }}
                              className="px-2 py-1 rounded-md text-xs text-gray-400 hover:text-white hover:bg-white/5"
                              data-testid={`button-cancel-replace-${video.id}`}
                            >
                              Cancel
                            </button>
                            <button
                              onClick={() => { if (replaceUrlValue.trim()) replaceUrl.mutate({ id: video.id, youtubeUrl: replaceUrlValue.trim() }); }}
                              disabled={!replaceUrlValue.trim() || replaceUrl.isPending}
                              className="px-2 py-1 rounded-md text-xs bg-primary text-white font-medium hover:bg-primary/90 disabled:opacity-50 flex items-center gap-1"
                              data-testid={`button-save-replace-${video.id}`}
                            >
                              {replaceUrl.isPending && replaceUrl.variables?.id === video.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                              Save
                            </button>
                          </div>
                        </div>
                      )}
                      <div className="px-3 py-2 flex justify-end gap-1 flex-wrap">
                        {video.isAvailable === false && (
                          <>
                            <motion.button
                              whileHover={{ scale: 1.1 }}
                              whileTap={{ scale: 0.9 }}
                              onClick={() => retryHealthCheck.mutate(video.id)}
                              disabled={retryHealthCheck.isPending && retryHealthCheck.variables === video.id}
                              className="p-2 rounded-lg text-gray-500 hover:text-green-400 hover:bg-green-400/10 transition-colors disabled:opacity-50"
                              title="Retry health check"
                              data-testid={`button-retry-health-${video.id}`}
                            >
                              {retryHealthCheck.isPending && retryHealthCheck.variables === video.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                            </motion.button>
                            <motion.button
                              whileHover={{ scale: 1.1 }}
                              whileTap={{ scale: 0.9 }}
                              onClick={() => {
                                if (replaceUrlVideoId === video.id) {
                                  setReplaceUrlVideoId(null);
                                  setReplaceUrlValue("");
                                } else {
                                  setReplaceUrlVideoId(video.id);
                                  setReplaceUrlValue(video.youtubeUrl);
                                }
                              }}
                              className={`p-2 rounded-lg transition-colors ${replaceUrlVideoId === video.id ? "text-primary bg-primary/10" : "text-gray-500 hover:text-primary hover:bg-primary/10"}`}
                              title="Replace URL"
                              data-testid={`button-replace-url-${video.id}`}
                            >
                              <Youtube className="w-4 h-4" />
                            </motion.button>
                          </>
                        )}
                        <motion.button
                          whileHover={{ scale: 1.1 }}
                          whileTap={{ scale: 0.9 }}
                          onClick={() => setEditVideo(video)}
                          className="p-2 rounded-lg text-gray-500 hover:text-blue-400 hover:bg-blue-400/10 transition-colors"
                          title="Edit video"
                          data-testid={`button-edit-video-${video.id}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </motion.button>
                        <motion.button
                          whileHover={{ scale: 1.1 }}
                          whileTap={{ scale: 0.9 }}
                          onClick={() => openShareModal(video)}
                          className="p-2 rounded-lg text-gray-500 hover:text-primary hover:bg-primary/10 transition-colors"
                          title="Share with other users"
                          data-testid={`button-share-video-${video.id}`}
                        >
                          <Share2 className="w-4 h-4" />
                        </motion.button>
                        <motion.button
                          whileHover={{ scale: 1.1 }}
                          whileTap={{ scale: 0.9 }}
                          onClick={() => deleteVideo.mutate(video.id)}
                          className="p-2 rounded-lg text-gray-500 hover:text-destructive hover:bg-destructive/10 transition-colors"
                          data-testid={`button-delete-video-${video.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </motion.button>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
              </>
            )}
          </div>
        )}
      </main>

      <AnimatePresence>
        {showAddForm && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => { setShowAddForm(false); reset(); }} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-2xl bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white">Add Video to {selectedUser?.hotelName}</h2>
                  <button onClick={() => { setShowAddForm(false); reset(); }} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-add"><X className="w-6 h-6" /></button>
                </div>
                <form onSubmit={handleSubmit(onSubmitVideo)} className="p-8 space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><Globe className="w-4 h-4" /> Language</label>
                      <select {...register("language")} className={selectClass} data-testid="select-language">
                        {LANGUAGES.map((lang) => <option key={lang} value={lang} className="bg-card text-white">{lang}</option>)}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><Tag className="w-4 h-4" /> Category</label>
                      <select {...register("category")} className={selectClass} data-testid="select-category">
                        {CATEGORIES.map((cat) => <option key={cat} value={cat} className="bg-card text-white">{cat}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><Type className="w-4 h-4" /> Title</label>
                    <input {...register("title")} className={inputClass} placeholder="Enter video title..." autoFocus data-testid="input-title" />
                    {errors.title && <p className="text-destructive text-sm">{errors.title.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><Youtube className="w-4 h-4" /> Video URL</label>
                    <input {...register("youtubeUrl")} className={inputClass} placeholder="https://youtube.com/watch?v=..." data-testid="input-youtube-url" />
                    {errors.youtubeUrl && <p className="text-destructive text-sm">{errors.youtubeUrl.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><ImageIcon className="w-4 h-4" /> Cover Image URL (Optional)</label>
                    <input {...register("imageUrl")} className={inputClass} placeholder="https://example.com/image.jpg" data-testid="input-image-url" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><FileText className="w-4 h-4" /> Description (Optional)</label>
                    <textarea {...register("description")} rows={3} className={inputClass + " resize-none"} placeholder="What is this video about?" data-testid="input-description" />
                  </div>
                  <div className="flex justify-end gap-3 pt-4">
                    <button type="button" onClick={() => { setShowAddForm(false); reset(); }} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors" data-testid="button-cancel-add">Cancel</button>
                    <button type="submit" disabled={isSubmitting} className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2" data-testid="button-submit-video">
                      {isSubmitting ? <><Loader2 className="w-5 h-5 animate-spin" /> Adding...</> : "Add Video"}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {editVideo && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => setEditVideo(null)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-2xl bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white">Edit Video</h2>
                  <button onClick={() => setEditVideo(null)} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-edit"><X className="w-6 h-6" /></button>
                </div>
                <EditVideoForm video={editVideo} onSave={(data) => updateVideo.mutate({ id: editVideo.id, data })} onCancel={() => setEditVideo(null)} isPending={updateVideo.isPending} inputClass={inputClass} selectClass={selectClass} />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAccessCodes && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => setShowAccessCodes(null)} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-2xl bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto max-h-[90vh] flex flex-col">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white" data-testid="text-access-codes-title">
                    <Ticket className="w-5 h-5 inline mr-2" />Access Codes - {showAccessCodes.hotelName}
                  </h2>
                  <button onClick={() => setShowAccessCodes(null)} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-codes">
                    <X className="w-6 h-6" />
                  </button>
                </div>

                <div className="p-6 space-y-4 overflow-y-auto flex-1">
                  <div className="bg-white/5 rounded-xl p-4">
                    <p className="text-sm text-gray-400 mb-3">Generate guest access codes. Each code is 4 characters. Countdown starts when first used to log in.</p>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div className="flex-1 space-y-1">
                        <label className="text-xs text-gray-500">Count (max 500)</label>
                        <input type="number" min="1" max="500" value={generateCount} onChange={(e) => setGenerateCount(e.target.value)} className={inputClass} data-testid="input-code-count" />
                      </div>
                      <div className="flex-1 space-y-1">
                        <label className="text-xs text-gray-500">Duration</label>
                        <select value={generateDuration} onChange={(e) => setGenerateDuration(e.target.value)} className={selectClass} data-testid="select-duration">
                          <option value="1" className="bg-card text-white">1 Day</option>
                          <option value="2" className="bg-card text-white">2 Days</option>
                          <option value="3" className="bg-card text-white">3 Days</option>
                        </select>
                      </div>
                      <div className="flex items-end">
                        <button
                          onClick={() => generateCodes.mutate({ userId: showAccessCodes.id, count: parseInt(generateCount) || 50, durationDays: parseInt(generateDuration) || 1 })}
                          disabled={generateCodes.isPending}
                          className="px-6 py-3 rounded-xl font-semibold bg-primary text-white hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2 whitespace-nowrap"
                          data-testid="button-generate-codes"
                        >
                          {generateCodes.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                          Generate
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex gap-2 flex-wrap">
                      {(["all", "unused", "active", "expired"] as const).map((f) => (
                        <button
                          key={f}
                          onClick={() => setCodeFilter(f)}
                          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${codeFilter === f ? "bg-primary/20 text-primary border border-primary/30" : "bg-white/5 text-gray-400 border border-white/5 hover:bg-white/10"}`}
                          data-testid={`button-filter-${f}`}
                        >
                          {f.charAt(0).toUpperCase() + f.slice(1)}
                          {accessCodes && ` (${f === "all" ? accessCodes.length : accessCodes.filter((c) => c.computedStatus === f).length})`}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <button onClick={exportCodes} className="px-3 py-1.5 rounded-lg text-sm font-medium bg-white/5 text-gray-400 border border-white/5 hover:bg-white/10 hover:text-white transition-colors flex items-center gap-1" data-testid="button-export-codes">
                        <Download className="w-3 h-3" /> Export
                      </button>
                      {accessCodes && accessCodes.length > 0 && (
                        <button onClick={() => deleteAllCodes.mutate(accessCodeUserId!)} disabled={deleteAllCodes.isPending} className="px-3 py-1.5 rounded-lg text-sm font-medium bg-destructive/10 text-destructive border border-destructive/20 hover:bg-destructive/20 transition-colors flex items-center gap-1" data-testid="button-clear-codes">
                          <Trash2 className="w-3 h-3" /> Clear All
                        </button>
                      )}
                    </div>
                  </div>

                  {loadingCodes ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-8 h-8 animate-spin text-primary" />
                    </div>
                  ) : !filteredCodes || filteredCodes.length === 0 ? (
                    <p className="text-sm text-gray-500 text-center py-8">No access codes found. Generate some above.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-[40vh] overflow-y-auto">
                      {filteredCodes.map((c) => (
                        <div key={c.id} className={`flex items-center justify-between gap-1 px-3 py-2 rounded-lg border text-sm ${c.computedStatus === "unused" ? "bg-white/5 border-white/10" : c.computedStatus === "active" ? "bg-green-500/10 border-green-500/20" : "bg-red-500/10 border-red-500/20 opacity-60"}`} data-testid={`code-entry-${c.id}`}>
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-white" data-testid={`text-code-${c.id}`}>{c.code}</span>
                            <div className="flex items-center gap-1 text-xs text-gray-400">
                              <Clock className="w-3 h-3" />
                              <span>{c.durationDays}d</span>
                              {c.computedStatus !== "unused" && (
                                <span className={c.computedStatus === "active" ? "text-green-400" : "text-red-400"}>
                                  {c.computedStatus}
                                </span>
                              )}
                            </div>
                          </div>
                          <motion.button whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }} onClick={() => deleteCode.mutate(c.id)} className="p-1 rounded text-gray-500 hover:text-destructive transition-colors shrink-0" data-testid={`button-delete-code-${c.id}`}>
                            <X className="w-3 h-3" />
                          </motion.button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSubAccountForm && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => { setShowSubAccountForm(null); setSubAccountPassword(""); }} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-md bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white" data-testid="text-sub-account-title">Add Guest Login</h2>
                  <button onClick={() => { setShowSubAccountForm(null); setSubAccountPassword(""); }} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-sub"><X className="w-6 h-6" /></button>
                </div>
                <div className="p-6 space-y-4">
                  <div className="bg-white/5 rounded-xl p-4">
                    <p className="text-sm text-gray-400">Hotel Account</p>
                    <p className="text-lg font-semibold text-white">{showSubAccountForm.hotelName}</p>
                    <p className="text-sm text-gray-400 mt-1">Login: {showSubAccountForm.username}</p>
                  </div>
                  <p className="text-sm text-gray-400">This creates a new guest login that shares the same video library. The guest will use the same username (<span className="text-white font-medium">{showSubAccountForm.username}</span>) but a different password.</p>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><Key className="w-4 h-4" /> Guest Password</label>
                    <input type="text" value={subAccountPassword} onChange={(e) => setSubAccountPassword(e.target.value)} className={inputClass} placeholder="Enter a unique password for this guest" autoFocus data-testid="input-sub-password" />
                  </div>
                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={() => { setShowSubAccountForm(null); setSubAccountPassword(""); }} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors" data-testid="button-cancel-sub">Cancel</button>
                    <button
                      onClick={() => { if (subAccountPassword.trim()) createSubAccount.mutate({ parentId: showSubAccountForm.id, password: subAccountPassword.trim() }); }}
                      disabled={!subAccountPassword.trim() || createSubAccount.isPending}
                      className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
                      data-testid="button-submit-sub"
                    >
                      {createSubAccount.isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Creating...</> : "Create Login"}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {shareVideo && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50" onClick={() => { setShareVideo(null); setShareUserIds([]); }} />
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }} className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4">
              <div className="w-full max-w-md bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto max-h-[80vh] flex flex-col">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white" data-testid="text-share-title">Share Video</h2>
                  <button onClick={() => { setShareVideo(null); setShareUserIds([]); }} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-share"><X className="w-6 h-6" /></button>
                </div>
                <div className="p-6 space-y-4 overflow-y-auto flex-1">
                  <div className="bg-white/5 rounded-xl p-4">
                    <p className="text-sm text-gray-400">Video</p>
                    <p className="text-lg font-semibold text-white truncate">{shareVideo.title}</p>
                    <p className="text-xs text-gray-500 mt-1">{shareVideo.language} / {shareVideo.category}</p>
                  </div>
                  <p className="text-sm text-gray-400">Select which user accounts should have access to this video:</p>
                  <div className="space-y-2">
                    {parentUsers.filter((u) => u.id !== shareVideo.userId).map((u) => (
                      <button key={u.id} onClick={() => toggleShareUser(u.id)}
                        className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-colors ${shareUserIds.includes(u.id) ? "bg-primary/20 border border-primary/30" : "bg-white/5 border border-white/10 hover:bg-white/10"}`}
                        data-testid={`button-toggle-share-${u.id}`}
                      >
                        <div className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${shareUserIds.includes(u.id) ? "bg-primary" : "bg-white/10"}`}>
                          {shareUserIds.includes(u.id) && <Check className="w-3 h-3 text-white" />}
                        </div>
                        <div className="text-left min-w-0">
                          <p className="text-sm font-medium text-white truncate">{u.hotelName}</p>
                          <p className="text-xs text-gray-400 truncate">@{u.username}</p>
                        </div>
                      </button>
                    ))}
                    {parentUsers.filter((u) => u.id !== shareVideo.userId).length === 0 && (
                      <p className="text-sm text-gray-500 text-center py-4">No other user accounts available to share with.</p>
                    )}
                  </div>
                </div>
                <div className="p-6 border-t border-white/10 flex justify-end gap-3">
                  <button type="button" onClick={() => { setShareVideo(null); setShareUserIds([]); }} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors" data-testid="button-cancel-share">Cancel</button>
                  <button
                    onClick={() => saveShares.mutate({ videoId: shareVideo.id, userIds: shareUserIds })}
                    disabled={saveShares.isPending}
                    className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
                    data-testid="button-save-shares"
                  >
                    {saveShares.isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Saving...</> : "Save"}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {bulkRetryResult && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-40" onClick={() => setBulkRetryResult(null)} data-testid="overlay-bulk-retry-result" />
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="bg-card border border-white/10 rounded-2xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col">
                <div className="p-6 border-b border-white/10 flex items-center justify-between">
                  <h3 className="text-xl font-bold text-white" data-testid="text-bulk-retry-title">{bulkRetryResult.fullCheck ? "Health check results" : "Retry results"}</h3>
                  <button onClick={() => setBulkRetryResult(null)} className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-white/5" data-testid="button-close-bulk-retry"><X className="w-5 h-5" /></button>
                </div>
                <div className="p-6 overflow-y-auto flex-1">
                  <p className="text-sm text-gray-400 mb-4">
                    Totals count each video once. Shared videos appear in every affected hotel's summary.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                    <div className="bg-white/5 rounded-xl p-4 text-center" data-testid="stat-checked">
                      <div className="text-2xl font-bold text-white">{bulkRetryResult.totalChecked}</div>
                      <div className="text-xs text-gray-400 mt-1">Checked</div>
                    </div>
                    <div className="bg-green-500/10 rounded-xl p-4 text-center" data-testid="stat-recovered">
                      <div className="text-2xl font-bold text-green-400">{bulkRetryResult.totalRecovered}</div>
                      <div className="text-xs text-gray-400 mt-1">{bulkRetryResult.fullCheck ? "Available" : "Recovered"}</div>
                    </div>
                    <div className="bg-red-500/10 rounded-xl p-4 text-center" data-testid="stat-still-broken">
                      <div className="text-2xl font-bold text-red-400">{bulkRetryResult.totalStillUnavailable}</div>
                      <div className="text-xs text-gray-400 mt-1">Unavailable</div>
                    </div>
                    <div className="bg-amber-500/10 rounded-xl p-4 text-center" data-testid="stat-unknown">
                      <div className="text-2xl font-bold text-amber-300">{bulkRetryResult.totalUnknown}</div>
                      <div className="text-xs text-gray-400 mt-1">Unknown</div>
                    </div>
                  </div>
                  {bulkRetryResult.perHotel.length === 0 ? (
                    <p className="text-sm text-gray-500 text-center py-6">No videos needed checking.</p>
                  ) : (
                    <div className="space-y-2">
                      {bulkRetryResult.perHotel.map((p) => (
                        <div key={p.userId} className="px-4 py-3 rounded-lg bg-white/5" data-testid={`row-bulk-result-${p.userId}`}>
                          <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">{p.hotelName}</p>
                            <p className="text-xs text-gray-500 truncate">@{p.username}</p>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            <span className="text-gray-400">{p.checked} checked</span>
                            {p.recovered > 0 && <span className="text-green-400 font-semibold">{p.recovered} {bulkRetryResult.fullCheck ? "available" : "recovered"}</span>}
                            {p.stillUnavailable > 0 && <span className="text-red-400 font-semibold">{p.stillUnavailable} unavailable</span>}
                            <span className="text-amber-300">{p.unknown} unknown</span>
                          </div>
                          </div>
                          <div className="mt-3 space-y-2">
                            {p.results.length === 0 && <p className="text-xs text-gray-500">No videos needed checking.</p>}
                            {p.results.map((result) => (
                              <div key={result.id} className="flex flex-col sm:flex-row sm:items-center gap-3 border-t border-white/10 pt-3" data-testid={`health-result-${p.userId}-${result.id}`}>
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm text-white break-words">{result.title}</p>
                                  <p className={`text-xs mt-1 ${result.status === "available" ? "text-green-400" : result.status === "unknown" ? "text-amber-300" : "text-red-300"}`}>{result.status === "unknown" ? "Verification unknown" : result.status === "available" ? "Available" : "Unavailable"}</p>
                                  <p className="text-xs text-gray-400 mt-1 break-words">{result.reason || "No additional details returned."}</p>
                                </div>
                                {result.status !== "available" && (
                                  <button onClick={() => openResultReplacement(result, p.userId)} className="self-start shrink-0 px-3 py-2 rounded-lg bg-primary/15 text-primary hover:bg-primary/25 text-xs font-semibold" data-testid={`button-result-replace-${p.userId}-${result.id}`}>
                                    Replace URL
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="p-6 border-t border-white/10 flex justify-end">
                  <button onClick={() => setBulkRetryResult(null)} className="px-6 py-3 rounded-xl font-medium bg-primary text-white hover:bg-primary/90" data-testid="button-done-bulk-retry">Done</button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <footer className="fixed bottom-2 left-6 z-20">
        <p className="text-xs text-gray-500" data-testid="text-copyright">
          Copyright &copy; 2008-2018 BREITKOM Network Sdn Bhd, All Rights Reserved
        </p>
      </footer>
    </div>
  );
}

function UrlSuggestions({ videoId, onPick, disabled }: {
  videoId: number;
  onPick: (url: string) => void;
  disabled: boolean;
}) {
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<{ videoId: string; url: string; title: string; thumbnail: string }[]>({
    queryKey: ["/api/videos/manage", videoId, "url-suggestions"],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/videos/manage/${videoId}/url-suggestions`);
      return await res.json();
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-[11px] text-gray-500" data-testid={`suggestions-loading-${videoId}`}>
        <Loader2 className="w-3 h-3 animate-spin" /> Searching YouTube for replacements...
      </div>
    );
  }
  if (isError) {
    return (
      <div className="space-y-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200" role="alert" data-testid={`suggestions-error-${videoId}`}>
        <p>Suggestions could not be loaded: {error.message}</p>
        <p>You can still enter a replacement URL manually below.</p>
        <button type="button" onClick={() => void refetch()} disabled={isFetching || disabled} className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-50" data-testid={`button-retry-suggestions-${videoId}`}>
          {isFetching ? "Retrying..." : "Retry suggestions"}
        </button>
      </div>
    );
  }
  if (!data || data.length === 0) {
    return (
      <p className="text-[11px] text-gray-500" data-testid={`suggestions-empty-${videoId}`}>
        No automatic suggestions found. Enter a URL manually below.
      </p>
    );
  }
  return (
    <div className="space-y-1.5" data-testid={`suggestions-list-${videoId}`}>
      <p className="text-[11px] uppercase tracking-wider text-gray-500 font-medium">Suggested replacements</p>
      <p className="text-[11px] text-gray-400">Metadata checks passed, but browser playback and regional access are not guaranteed. Review your choice, then save to approve the replacement.</p>
      <div className="space-y-1.5">
        {data.map((s) => (
          <button
            key={s.videoId}
            type="button"
            disabled={disabled}
            onClick={() => onPick(s.url)}
            className="w-full flex items-center gap-2 p-1.5 rounded-md bg-white/5 hover:bg-primary/15 border border-white/10 hover:border-primary/40 transition-colors text-left disabled:opacity-50"
            data-testid={`button-suggestion-${videoId}-${s.videoId}`}
            title={`Use ${s.url}`}
          >
            <img src={s.thumbnail} alt="" className="w-16 h-10 object-cover rounded shrink-0 bg-secondary" />
            <span className="text-[11px] text-white line-clamp-2 flex-1">{s.title}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function EditVideoForm({ video, onSave, onCancel, isPending, inputClass, selectClass }: {
  video: Video;
  onSave: (data: Partial<FormData>) => void;
  onCancel: () => void;
  isPending: boolean;
  inputClass: string;
  selectClass: string;
}) {
  const editForm = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: video.title,
      youtubeUrl: video.youtubeUrl,
      description: video.description || "",
      imageUrl: video.imageUrl || "",
      language: video.language,
      category: video.category,
    },
  });

  return (
    <form onSubmit={editForm.handleSubmit(onSave)} className="p-8 space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><Globe className="w-4 h-4" /> Language</label>
          <select {...editForm.register("language")} className={selectClass} data-testid="edit-select-language">
            {LANGUAGES.map((lang) => <option key={lang} value={lang} className="bg-card text-white">{lang}</option>)}
          </select>
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><Tag className="w-4 h-4" /> Category</label>
          <select {...editForm.register("category")} className={selectClass} data-testid="edit-select-category">
            {CATEGORIES.map((cat) => <option key={cat} value={cat} className="bg-card text-white">{cat}</option>)}
          </select>
        </div>
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><Type className="w-4 h-4" /> Title</label>
        <input {...editForm.register("title")} className={inputClass} data-testid="edit-input-title" />
        {editForm.formState.errors.title && <p className="text-destructive text-sm">{editForm.formState.errors.title.message}</p>}
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><Youtube className="w-4 h-4" /> Video URL</label>
        <input {...editForm.register("youtubeUrl")} className={inputClass} data-testid="edit-input-youtube-url" />
        {editForm.formState.errors.youtubeUrl && <p className="text-destructive text-sm">{editForm.formState.errors.youtubeUrl.message}</p>}
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><ImageIcon className="w-4 h-4" /> Cover Image URL (Optional)</label>
        <input {...editForm.register("imageUrl")} className={inputClass} data-testid="edit-input-image-url" />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium text-gray-400 flex items-center gap-2"><FileText className="w-4 h-4" /> Description (Optional)</label>
        <textarea {...editForm.register("description")} rows={3} className={inputClass + " resize-none"} data-testid="edit-input-description" />
      </div>
      <div className="flex justify-end gap-3 pt-4">
        <button type="button" onClick={onCancel} className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors" data-testid="button-cancel-edit">Cancel</button>
        <button type="submit" disabled={isPending} className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2" data-testid="button-save-edit">
          {isPending ? <><Loader2 className="w-5 h-5 animate-spin" /> Saving...</> : "Save Changes"}
        </button>
      </div>
    </form>
  );
}
