import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useLogout, type AuthUser } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { motion, AnimatePresence } from "framer-motion";
import { Tv, Plus, Trash2, LogOut, Loader2, Hotel, ArrowLeft, X, Youtube, Image as ImageIcon, Type, FileText, Globe, Tag, Film, Power } from "lucide-react";
import { LANGUAGES, CATEGORIES } from "@shared/schema";

type HotelUser = { id: number; username: string; hotelName: string; isActive: boolean };
type Video = { id: number; userId: number; youtubeUrl: string; title: string; description: string | null; imageUrl: string | null; language: string; category: string; createdAt: string };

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
  const [showAddForm, setShowAddForm] = useState(false);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const logout = useLogout();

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

  const deleteVideo = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/videos/manage/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/videos/user", selectedUser?.id] });
      toast({ title: "Deleted", description: "Video removed." });
    },
  });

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
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-white/5 px-6 py-4 md:px-12 md:py-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-2 bg-gradient-to-br from-primary to-purple-600 rounded-xl shadow-lg shadow-primary/20">
            <Tv className="w-8 h-8 text-white" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-display font-bold text-white tracking-tight">
              StreamDeck<span className="text-primary">.TV</span>
            </h1>
            <p className="text-xs md:text-sm text-gray-400 font-medium tracking-wide uppercase">Manager Dashboard</p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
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
        {!selectedUser ? (
          <div>
            <div className="flex items-center gap-3 mb-6">
              <Hotel className="w-6 h-6 text-primary" />
              <h2 className="text-2xl md:text-3xl font-bold text-white" data-testid="text-select-user">
                Select a User Account
              </h2>
            </div>
            <p className="text-gray-400 mb-8 text-lg">Choose a hotel/guest account to manage their video library</p>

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
                {hotelUsers.map((hu) => (
                  <div
                    key={hu.id}
                    className={`bg-card border rounded-2xl p-6 ${hu.isActive ? "border-white/10" : "border-red-500/30 opacity-60"}`}
                    data-testid={`card-user-${hu.id}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => setSelectedUser(hu)}
                        className="flex items-center gap-3 text-left min-w-0"
                        data-testid={`button-select-user-${hu.id}`}
                      >
                        <div className="p-2 bg-primary/20 rounded-lg shrink-0">
                          <Hotel className="w-5 h-5 text-primary" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="text-lg font-semibold text-white truncate">{hu.hotelName}</h3>
                            {!hu.isActive && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 shrink-0" data-testid={`badge-inactive-${hu.id}`}>Inactive</span>
                            )}
                          </div>
                          <p className="text-sm text-gray-400 truncate">@{hu.username}</p>
                        </div>
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.1 }}
                        whileTap={{ scale: 0.9 }}
                        onClick={(e) => { e.stopPropagation(); toggleActive.mutate(hu.id); }}
                        className={`p-2 rounded-lg transition-colors shrink-0 ${hu.isActive ? "text-green-500 hover:text-red-400 hover:bg-red-500/10" : "text-gray-500 hover:text-green-400 hover:bg-green-500/10"}`}
                        title={hu.isActive ? "Deactivate" : "Activate"}
                        data-testid={`button-toggle-active-${hu.id}`}
                      >
                        <Power className="w-4 h-4" />
                      </motion.button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div>
            <button
              onClick={() => setSelectedUser(null)}
              className="flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors rounded-lg px-3 py-2"
              data-testid="button-back-users"
            >
              <ArrowLeft className="w-5 h-5" />
              <span className="text-lg">Back to User Accounts</span>
            </button>

            <div className="flex items-center gap-3 mb-6">
              <Hotel className="w-6 h-6 text-primary" />
              <h2 className="text-2xl md:text-3xl font-bold text-white" data-testid="text-user-videos-title">
                {selectedUser.hotelName} - Video Library
              </h2>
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
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {videos.map((video) => {
                  const thumbnail = video.imageUrl || extractThumbnail(video.youtubeUrl);
                  return (
                    <motion.div
                      key={video.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="bg-card border border-white/10 rounded-2xl overflow-hidden group"
                      data-testid={`card-video-${video.id}`}
                    >
                      <div className="aspect-video bg-secondary relative">
                        {thumbnail && (
                          <img src={thumbnail} alt={video.title} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="p-4">
                        <h3 className="font-semibold text-white text-sm truncate">{video.title}</h3>
                        <p className="text-xs text-gray-400 mt-1">{video.language} / {video.category}</p>
                        <div className="flex justify-end mt-3">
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
                      </div>
                    </motion.div>
                  );
                })}
              </div>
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
                  <h2 className="text-xl font-bold text-white">
                    Add Video to {selectedUser?.hotelName}
                  </h2>
                  <button onClick={() => { setShowAddForm(false); reset(); }} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors" data-testid="button-close-add">
                    <X className="w-6 h-6" />
                  </button>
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

      <footer className="fixed bottom-2 left-6 z-20">
        <p className="text-xs text-gray-500" data-testid="text-copyright">
          Copyright &copy; 2008-2018 BREITKOM Network Sdn Bhd, All Rights Reserved
        </p>
      </footer>
    </div>
  );
}
