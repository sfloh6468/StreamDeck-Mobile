import { Tv, Plus } from "lucide-react";
import { motion } from "framer-motion";

interface HeaderProps {
  onAddClick: () => void;
}

export function Header({ onAddClick }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-white/5 px-6 py-4 md:px-12 md:py-6 flex items-center justify-between">
      <div className="flex items-center gap-4">
        <div className="p-2 bg-gradient-to-br from-primary to-purple-600 rounded-xl shadow-lg shadow-primary/20">
          <Tv className="w-8 h-8 text-white" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold text-white tracking-tight">
            StreamDeck<span className="text-primary">.TV</span>
          </h1>
          <p className="text-xs md:text-sm text-gray-400 font-medium tracking-wide uppercase">Your Ultimate Video Channels During Stays</p>
        </div>
      </div>

      <motion.button
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={onAddClick}
        className="flex items-center gap-2 px-6 py-3 bg-white/10 hover:bg-white/20 text-white rounded-full font-semibold backdrop-blur-sm border border-white/5 transition-colors tv-focus"
      >
        <Plus className="w-5 h-5" />
        <span className="hidden sm:inline">Add Video</span>
      </motion.button>
    </header>
  );
}
