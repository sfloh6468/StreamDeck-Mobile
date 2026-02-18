import { useState, useMemo } from "react";
import { useVideos, useDeleteVideo } from "@/hooks/use-videos";
import { VideoCard } from "@/components/VideoCard";
import { Header } from "@/components/Header";
import { AddVideoModal } from "@/components/AddVideoModal";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, Film, ArrowLeft } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { LANGUAGES, CATEGORIES } from "@shared/schema";
import { type AuthUser } from "@/hooks/use-auth";

const LANGUAGE_FLAGS: Record<string, string> = {
  English: "EN",
  "中文": "ZH",
  Malay: "MY",
  Tamil: "TA",
};

export default function Home({ user }: { user: AuthUser }) {
  const { data: videos, isLoading, isError } = useVideos();
  const deleteVideo = useDeleteVideo();
  const { toast } = useToast();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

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

  const filteredVideos = useMemo(() => {
    if (!videos) return [];
    return videos.filter((v) => {
      if (selectedLanguage && v.language !== selectedLanguage) return false;
      if (selectedCategory && v.category !== selectedCategory) return false;
      return true;
    });
  }, [videos, selectedLanguage, selectedCategory]);

  const categoriesWithCount = useMemo(() => {
    if (!videos || !selectedLanguage) return [];
    const langVideos = videos.filter((v) => v.language === selectedLanguage);
    return CATEGORIES.map((cat) => ({
      name: cat,
      count: langVideos.filter((v) => v.category === cat).length,
    }));
  }, [videos, selectedLanguage]);

  const handleBack = () => {
    if (selectedCategory) {
      setSelectedCategory(null);
    } else {
      setSelectedLanguage(null);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground pb-20">
      <Header onAddClick={() => setIsModalOpen(true)} user={user} />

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
              data-testid="button-retry"
            >
              Try Again
            </button>
          </div>
        ) : !selectedLanguage ? (
          <div>
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-2" data-testid="text-select-language">
              Select Language
            </h2>
            <p className="text-gray-400 mb-10 text-lg">Choose a language to browse videos</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              {LANGUAGES.map((lang) => {
                const count = videos?.filter((v) => v.language === lang).length || 0;
                return (
                  <motion.button
                    key={lang}
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setSelectedLanguage(lang)}
                    className="relative aspect-[4/3] rounded-2xl bg-card border border-white/10 flex flex-col items-center justify-center gap-3 tv-focus outline-none overflow-hidden group"
                    tabIndex={0}
                    data-testid={`button-language-${lang}`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-br from-primary/20 to-transparent opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" />
                    <span className="text-4xl md:text-5xl font-bold text-primary">{LANGUAGE_FLAGS[lang]}</span>
                    <span className="text-xl md:text-2xl font-semibold text-white">{lang}</span>
                    <span className="text-sm text-gray-400">{count} video{count !== 1 ? "s" : ""}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>
        ) : !selectedCategory ? (
          <div>
            <button
              onClick={handleBack}
              className="flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors tv-focus rounded-lg px-3 py-2"
              data-testid="button-back-languages"
            >
              <ArrowLeft className="w-5 h-5" />
              <span className="text-lg">Back to Languages</span>
            </button>
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-2" data-testid="text-select-category">
              {selectedLanguage} Videos
            </h2>
            <p className="text-gray-400 mb-10 text-lg">Choose a category</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {categoriesWithCount.map(({ name, count }) => (
                <motion.button
                  key={name}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setSelectedCategory(name)}
                  className="relative aspect-[3/2] rounded-xl bg-card border border-white/10 flex flex-col items-center justify-center gap-2 tv-focus outline-none overflow-hidden group"
                  tabIndex={0}
                  data-testid={`button-category-${name}`}
                >
                  <div className="absolute inset-0 bg-gradient-to-br from-primary/10 to-transparent opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" />
                  <span className="text-lg md:text-xl font-semibold text-white">{name}</span>
                  <span className="text-sm text-gray-400">{count} video{count !== 1 ? "s" : ""}</span>
                </motion.button>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <button
              onClick={handleBack}
              className="flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors tv-focus rounded-lg px-3 py-2"
              data-testid="button-back-categories"
            >
              <ArrowLeft className="w-5 h-5" />
              <span className="text-lg">Back to Categories</span>
            </button>
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-2" data-testid="text-video-list-title">
              {selectedLanguage} &middot; {selectedCategory}
            </h2>
            <p className="text-gray-400 mb-10 text-lg">{filteredVideos.length} video{filteredVideos.length !== 1 ? "s" : ""}</p>

            {filteredVideos.length === 0 ? (
              <div className="h-[40vh] flex flex-col items-center justify-center text-gray-500">
                <div className="w-24 h-24 rounded-full bg-secondary flex items-center justify-center mb-6">
                  <Film className="w-10 h-10 opacity-50" />
                </div>
                <h3 className="text-2xl font-bold text-white mb-2">No videos here yet</h3>
                <p className="max-w-md text-center mb-8">
                  Add a video in {selectedLanguage} under {selectedCategory} to see it here.
                </p>
                <button
                  onClick={() => setIsModalOpen(true)}
                  className="px-8 py-3 rounded-full bg-primary text-white font-semibold shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all tv-focus"
                  data-testid="button-add-first-video"
                >
                  Add Video
                </button>
              </div>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 md:gap-8"
              >
                <AnimatePresence>
                  {filteredVideos.map((video) => (
                    <VideoCard
                      key={video.id}
                      {...video}
                      onDelete={handleDelete}
                    />
                  ))}
                </AnimatePresence>
              </motion.div>
            )}
          </div>
        )}
      </main>

      <AddVideoModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />

      <div className="fixed bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-background to-transparent pointer-events-none z-10" />

      <footer className="fixed bottom-2 left-6 z-20">
        <p className="text-xs text-gray-500" data-testid="text-copyright">
          Copyright &copy; 2008-2018 BREITKOM Network Sdn Bhd, All Rights Reserved
        </p>
      </footer>
    </div>
  );
}
