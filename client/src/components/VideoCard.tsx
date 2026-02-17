import { motion } from "framer-motion";
import { Play, Trash2 } from "lucide-react";
import { useState } from "react";

interface VideoCardProps {
  id: number;
  title: string;
  description: string | null;
  imageUrl: string | null;
  youtubeUrl: string;
  onDelete: (id: number) => void;
}

export function VideoCard({ id, title, description, imageUrl, youtubeUrl, onDelete }: VideoCardProps) {
  const [isHovered, setIsHovered] = useState(false);

  // Fallback image if none provided
  const bgImage = imageUrl || "https://images.unsplash.com/photo-1611162617474-5b21e879e113?q=80&w=1000&auto=format&fit=crop";

  const handlePlay = () => {
    window.open(youtubeUrl, '_blank');
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      whileHover={{ scale: 1.05, zIndex: 20 }}
      whileFocus={{ scale: 1.05, zIndex: 20, ring: "4px solid var(--primary)" }}
      onHoverStart={() => setIsHovered(true)}
      onHoverEnd={() => setIsHovered(false)}
      className="group relative aspect-video rounded-xl overflow-hidden cursor-pointer bg-card border border-white/10 shadow-lg shadow-black/50 tv-focus outline-none"
      onClick={handlePlay}
      tabIndex={0}
      role="button"
      aria-label={`Play ${title}`}
    >
      {/* Background Image with Gradient Overlay */}
      <div className="absolute inset-0">
        <img 
          src={bgImage} 
          alt={title} 
          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent opacity-80 group-hover:opacity-90 transition-opacity" />
      </div>

      {/* Content */}
      <div className="absolute inset-0 p-6 flex flex-col justify-end">
        <motion.div
          animate={{ y: isHovered ? -10 : 0 }}
          transition={{ duration: 0.2 }}
        >
          <h3 className="text-xl md:text-2xl font-bold text-white mb-2 line-clamp-1 drop-shadow-lg">
            {title}
          </h3>
          <p className="text-sm text-gray-300 line-clamp-2 mb-4 max-w-[90%] drop-shadow-md">
            {description || "No description available"}
          </p>

          <div className="flex items-center gap-3">
            <button 
              className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 text-white rounded-lg font-medium text-sm transition-colors shadow-lg shadow-primary/20"
            >
              <Play className="w-4 h-4 fill-current" />
              Watch Now
            </button>
          </div>
        </motion.div>
      </div>

      {/* Delete Button (visible on hover/focus only) */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onDelete(id);
        }}
        className="absolute top-4 right-4 p-2 rounded-full bg-black/50 text-white/70 hover:bg-destructive hover:text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-all focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-white"
        aria-label="Delete video"
      >
        <Trash2 className="w-5 h-5" />
      </button>
    </motion.div>
  );
}
