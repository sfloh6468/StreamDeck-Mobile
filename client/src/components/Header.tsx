import { Tv, Plus, LogOut } from "lucide-react";
import { motion } from "framer-motion";
import { type AuthUser, useLogout } from "@/hooks/use-auth";

interface HeaderProps {
  onAddClick: () => void;
  user: AuthUser;
}

export function Header({ onAddClick, user }: HeaderProps) {
  const logout = useLogout();

  return (
    <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-white/5 px-6 py-4 md:px-12 md:py-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        <div className="p-2 bg-gradient-to-br from-primary to-purple-600 rounded-xl shadow-lg shadow-primary/20">
          <Tv className="w-8 h-8 text-white" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold text-white tracking-tight">
            StreamDeck <span className="text-primary">Mobile</span>
          </h1>
          <p className="text-xs md:text-sm text-gray-400 font-medium tracking-wide uppercase">
            {user.hotelName || "Your Ultimate Video Channels During Stays"}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={onAddClick}
          className="flex items-center gap-2 px-6 py-3 bg-white/10 hover:bg-white/20 text-white rounded-full font-semibold backdrop-blur-sm border border-white/5 transition-colors tv-focus"
          data-testid="button-add-video"
        >
          <Plus className="w-5 h-5" />
          <span className="hidden sm:inline">Add Video</span>
        </motion.button>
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
  );
}
