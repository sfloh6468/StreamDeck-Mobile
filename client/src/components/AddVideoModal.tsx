import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { X, Youtube, Image as ImageIcon, Type, FileText, Loader2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useCreateVideo } from "@/hooks/use-videos";
import { useToast } from "@/hooks/use-toast";

// Schema for form validation
const formSchema = z.object({
  title: z.string().min(1, "Title is required"),
  youtubeUrl: z.string().url("Must be a valid URL").includes("youtube", { message: "Must be a YouTube URL" }),
  description: z.string().optional(),
  imageUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")),
});

type FormData = z.infer<typeof formSchema>;

interface AddVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AddVideoModal({ isOpen, onClose }: AddVideoModalProps) {
  const { toast } = useToast();
  const createVideo = useCreateVideo();
  
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(formSchema),
  });

  const onSubmit = async (data: FormData) => {
    try {
      await createVideo.mutateAsync({
        title: data.title,
        youtubeUrl: data.youtubeUrl,
        description: data.description || null,
        imageUrl: data.imageUrl || null,
      });
      
      toast({
        title: "Success",
        description: "Video added to your library",
        variant: "default",
      });
      
      reset();
      onClose();
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to add video. Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50"
            onClick={onClose}
          />
          
          {/* Modal */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4"
          >
            <div className="w-full max-w-2xl bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto">
              <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                <h2 className="text-2xl font-bold font-display text-white">Add New Video</h2>
                <button 
                  onClick={onClose}
                  className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <form onSubmit={handleSubmit(onSubmit)} className="p-8 space-y-6">
                <div className="space-y-4">
                  {/* Title Input */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400 flex items-center gap-2">
                      <Type className="w-4 h-4" /> Title
                    </label>
                    <input
                      {...register("title")}
                      className="w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                      placeholder="Enter video title..."
                      autoFocus
                    />
                    {errors.title && <p className="text-destructive text-sm">{errors.title.message}</p>}
                  </div>

                  {/* YouTube URL Input */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400 flex items-center gap-2">
                      <Youtube className="w-4 h-4" /> YouTube URL
                    </label>
                    <input
                      {...register("youtubeUrl")}
                      className="w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                      placeholder="https://youtube.com/watch?v=..."
                    />
                    {errors.youtubeUrl && <p className="text-destructive text-sm">{errors.youtubeUrl.message}</p>}
                  </div>

                  {/* Image URL Input */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400 flex items-center gap-2">
                      <ImageIcon className="w-4 h-4" /> Cover Image URL (Optional)
                    </label>
                    <input
                      {...register("imageUrl")}
                      className="w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                      placeholder="https://example.com/image.jpg"
                    />
                    {errors.imageUrl && <p className="text-destructive text-sm">{errors.imageUrl.message}</p>}
                  </div>

                  {/* Description Input */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400 flex items-center gap-2">
                      <FileText className="w-4 h-4" /> Description (Optional)
                    </label>
                    <textarea
                      {...register("description")}
                      rows={3}
                      className="w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all resize-none"
                      placeholder="What is this video about?"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-4">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 hover:shadow-primary/40 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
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
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
