import { useState } from "react";
import { useVideos, useDeleteVideo } from "@/hooks/use-videos";
import { VideoCard } from "@/components/VideoCard";
import { Header } from "@/components/Header";
import { AddVideoModal } from "@/components/AddVideoModal";
import { motion } from "framer-motion";
import { Loader2, Film } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function Home() {
  const { data: videos, isLoading, isError } = useVideos();
  const deleteVideo = useDeleteVideo();
  const { toast } = useToast();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleDelete = async (id: number) => {
    try {
      await deleteVideo.mutateAsync(id);
      toast({
        title: "Video deleted",
        description: "The video has been removed from your library.",
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to delete video.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground pb-20">
      <Header onAddClick={() => setIsModalOpen(true)} />

      <main className="container mx-auto px-6 py-8 md:px-12">
        {isLoading ? (
          <div className="h-[60vh] flex flex-col items-center justify-center text-gray-400">
            <Loader2 className="w-12 h-12 animate-spin mb-4 text-primary" />
            <p className="text-lg font-medium">Loading your library...</p>
          </div>
        ) : isError ? (
          <div className="h-[60vh] flex flex-col items-center justify-center text-destructive">
            <p className="text-lg font-bold">Failed to load videos.</p>
            <button 
              onClick={() => window.location.reload()} 
              className="mt-4 text-sm text-primary hover:underline"
            >
              Try Again
            </button>
          </div>
        ) : videos && videos.length === 0 ? (
          <div className="h-[60vh] flex flex-col items-center justify-center text-gray-500">
            <div className="w-24 h-24 rounded-full bg-secondary flex items-center justify-center mb-6">
              <Film className="w-10 h-10 opacity-50" />
            </div>
            <h3 className="text-2xl font-bold text-white mb-2">No videos yet</h3>
            <p className="max-w-md text-center mb-8">
              Your library is empty. Add your first YouTube video to get started.
            </p>
            <button
              onClick={() => setIsModalOpen(true)}
              className="px-8 py-3 rounded-full bg-primary text-white font-semibold shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all tv-focus"
            >
              Add First Video
            </button>
          </div>
        ) : (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 md:gap-8"
          >
            {videos?.map((video) => (
              <VideoCard
                key={video.id}
                {...video}
                onDelete={handleDelete}
              />
            ))}
          </motion.div>
        )}
      </main>

      <AddVideoModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
      />
      
      {/* Decorative gradient blur at bottom */}
      <div className="fixed bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-background to-transparent pointer-events-none z-10" />
    </div>
  );
}
