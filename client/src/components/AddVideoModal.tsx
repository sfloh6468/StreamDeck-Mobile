import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { X, Youtube, Image as ImageIcon, Type, FileText, Loader2, Globe, Tag, Lock } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useCreateVideo } from "@/hooks/use-videos";
import { useToast } from "@/hooks/use-toast";
import { LANGUAGES, CATEGORIES } from "@shared/schema";

const formSchema = z.object({
  title: z.string().min(1, "Title is required"),
  youtubeUrl: z.string().url("Must be a valid URL").includes("youtube", { message: "Must be a YouTube URL" }),
  description: z.string().optional(),
  imageUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")),
  language: z.string().min(1, "Language is required"),
  category: z.string().min(1, "Category is required"),
});

type FormData = z.infer<typeof formSchema>;

interface AddVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ADMIN_PASSWORD = "Aa@1234567890";

export function AddVideoModal({ isOpen, onClose }: AddVideoModalProps) {
  const { toast } = useToast();
  const createVideo = useCreateVideo();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      language: "English",
      category: "Action",
    },
  });

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password === ADMIN_PASSWORD) {
      setIsAuthenticated(true);
      setPasswordError("");
    } else {
      setPasswordError("Incorrect password. Please try again.");
    }
  };

  const handleClose = () => {
    setIsAuthenticated(false);
    setPassword("");
    setPasswordError("");
    reset();
    onClose();
  };

  const onSubmit = async (data: FormData) => {
    try {
      await createVideo.mutateAsync({
        title: data.title,
        youtubeUrl: data.youtubeUrl,
        description: data.description || null,
        imageUrl: data.imageUrl || null,
        language: data.language,
        category: data.category,
      });

      toast({
        title: "Success",
        description: "Video added to your library",
        variant: "default",
      });

      reset();
      setIsAuthenticated(false);
      setPassword("");
      onClose();
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to add video. Please try again.",
        variant: "destructive",
      });
    }
  };

  const selectClass = "w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all appearance-none";
  const inputClass = "w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all";

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50"
            onClick={handleClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4"
          >
            <div className="w-full max-w-2xl bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                <h2 className="text-2xl font-bold text-white">
                  {isAuthenticated ? "Add New Video" : "Enter Password"}
                </h2>
                <button
                  onClick={handleClose}
                  className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors"
                  data-testid="button-close-modal"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              {!isAuthenticated ? (
                <form onSubmit={handlePasswordSubmit} className="p-8 space-y-6">
                  <div className="flex flex-col items-center gap-4 py-4">
                    <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center">
                      <Lock className="w-8 h-8 text-primary" />
                    </div>
                    <p className="text-gray-400 text-center max-w-sm">
                      This action is password protected. Please enter the admin password to continue.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); setPasswordError(""); }}
                      className={inputClass}
                      placeholder="Enter password..."
                      autoFocus
                      data-testid="input-password"
                    />
                    {passwordError && <p className="text-destructive text-sm" data-testid="text-password-error">{passwordError}</p>}
                  </div>
                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleClose}
                      className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors"
                      data-testid="button-cancel"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 transition-all"
                      data-testid="button-unlock"
                    >
                      Unlock
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleSubmit(onSubmit)} className="p-8 space-y-6">
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-400 flex items-center gap-2">
                          <Globe className="w-4 h-4" /> Language
                        </label>
                        <select {...register("language")} className={selectClass} data-testid="select-language">
                          {LANGUAGES.map((lang) => (
                            <option key={lang} value={lang} className="bg-card text-white">{lang}</option>
                          ))}
                        </select>
                        {errors.language && <p className="text-destructive text-sm">{errors.language.message}</p>}
                      </div>

                      <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-400 flex items-center gap-2">
                          <Tag className="w-4 h-4" /> Category
                        </label>
                        <select {...register("category")} className={selectClass} data-testid="select-category">
                          {CATEGORIES.map((cat) => (
                            <option key={cat} value={cat} className="bg-card text-white">{cat}</option>
                          ))}
                        </select>
                        {errors.category && <p className="text-destructive text-sm">{errors.category.message}</p>}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-400 flex items-center gap-2">
                        <Type className="w-4 h-4" /> Title
                      </label>
                      <input
                        {...register("title")}
                        className={inputClass}
                        placeholder="Enter video title..."
                        autoFocus
                        data-testid="input-title"
                      />
                      {errors.title && <p className="text-destructive text-sm">{errors.title.message}</p>}
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-400 flex items-center gap-2">
                        <Youtube className="w-4 h-4" /> YouTube URL
                      </label>
                      <input
                        {...register("youtubeUrl")}
                        className={inputClass}
                        placeholder="https://youtube.com/watch?v=..."
                        data-testid="input-youtube-url"
                      />
                      {errors.youtubeUrl && <p className="text-destructive text-sm">{errors.youtubeUrl.message}</p>}
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-400 flex items-center gap-2">
                        <ImageIcon className="w-4 h-4" /> Cover Image URL (Optional)
                      </label>
                      <input
                        {...register("imageUrl")}
                        className={inputClass}
                        placeholder="https://example.com/image.jpg"
                        data-testid="input-image-url"
                      />
                      {errors.imageUrl && <p className="text-destructive text-sm">{errors.imageUrl.message}</p>}
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-400 flex items-center gap-2">
                        <FileText className="w-4 h-4" /> Description (Optional)
                      </label>
                      <textarea
                        {...register("description")}
                        rows={3}
                        className={inputClass + " resize-none"}
                        placeholder="What is this video about?"
                        data-testid="input-description"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-4">
                    <button
                      type="button"
                      onClick={handleClose}
                      className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors"
                      data-testid="button-cancel"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
                      data-testid="button-submit-video"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" /> Adding...
                        </>
                      ) : (
                        "Add Video"
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
