import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useLogout, type AuthUser } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { motion, AnimatePresence } from "framer-motion";
import { Tv, Plus, Trash2, LogOut, Loader2, Hotel, Users, X } from "lucide-react";

type HotelUser = {
  id: number;
  username: string;
  hotelName: string;
  createdAt: string;
};

export default function Supervisor({ user }: { user: AuthUser }) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newHotelName, setNewHotelName] = useState("");
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const logout = useLogout();

  const { data: hotelUsers, isLoading } = useQuery<HotelUser[]>({
    queryKey: ["/api/users"],
    queryFn: async () => {
      const res = await fetch("/api/users", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch users");
      return await res.json();
    },
  });

  const createUser = useMutation({
    mutationFn: async (data: { username: string; password: string; hotelName: string }) => {
      const res = await apiRequest("POST", "/api/users", data);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      setShowCreateForm(false);
      setNewUsername("");
      setNewPassword("");
      setNewHotelName("");
      toast({ title: "Success", description: "Hotel account created." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const deleteUser = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/users/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({ title: "Deleted", description: "Hotel account and all its videos have been removed." });
    },
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername || !newPassword || !newHotelName) return;
    createUser.mutate({ username: newUsername, password: newPassword, hotelName: newHotelName });
  };

  const inputClass = "w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all";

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
            <p className="text-xs md:text-sm text-gray-400 font-medium tracking-wide uppercase">Supervisor Dashboard</p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setShowCreateForm(true)}
            className="flex items-center gap-2 px-6 py-3 bg-white/10 hover:bg-white/20 text-white rounded-full font-semibold backdrop-blur-sm border border-white/5 transition-colors"
            data-testid="button-create-hotel"
          >
            <Plus className="w-5 h-5" />
            <span className="hidden sm:inline">Create Hotel Account</span>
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

      <main className="container mx-auto px-6 py-8 md:px-12">
        <div className="flex items-center gap-3 mb-8">
          <Users className="w-7 h-7 text-primary" />
          <h2 className="text-2xl md:text-3xl font-bold text-white" data-testid="text-hotel-accounts">
            Hotel Accounts
          </h2>
        </div>

        {isLoading ? (
          <div className="h-[40vh] flex flex-col items-center justify-center text-gray-400">
            <Loader2 className="w-12 h-12 animate-spin mb-4 text-primary" />
            <p className="text-lg">Loading accounts...</p>
          </div>
        ) : !hotelUsers || hotelUsers.length === 0 ? (
          <div className="h-[40vh] flex flex-col items-center justify-center text-gray-500">
            <div className="w-24 h-24 rounded-full bg-secondary flex items-center justify-center mb-6">
              <Hotel className="w-10 h-10 opacity-50" />
            </div>
            <h3 className="text-2xl font-bold text-white mb-2">No hotel accounts yet</h3>
            <p className="max-w-md text-center mb-8">
              Create a hotel account to get started. Each hotel will have their own video library.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {hotelUsers.map((hotelUser) => (
              <motion.div
                key={hotelUser.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-card border border-white/10 rounded-2xl p-6 relative group"
                data-testid={`card-hotel-${hotelUser.id}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-primary/20 rounded-lg shrink-0">
                      <Hotel className="w-5 h-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-lg font-semibold text-white truncate" data-testid={`text-hotel-name-${hotelUser.id}`}>
                        {hotelUser.hotelName}
                      </h3>
                      <p className="text-sm text-gray-400 truncate">@{hotelUser.username}</p>
                    </div>
                  </div>
                  <motion.button
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={() => deleteUser.mutate(hotelUser.id)}
                    className="p-2 rounded-lg text-gray-500 hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                    data-testid={`button-delete-hotel-${hotelUser.id}`}
                  >
                    <Trash2 className="w-5 h-5" />
                  </motion.button>
                </div>
                <p className="text-xs text-gray-500 mt-4">
                  Created: {new Date(hotelUser.createdAt).toLocaleDateString()}
                </p>
              </motion.div>
            ))}
          </div>
        )}
      </main>

      <AnimatePresence>
        {showCreateForm && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50"
              onClick={() => setShowCreateForm(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none p-4"
            >
              <div className="w-full max-w-md bg-card border border-white/10 rounded-2xl shadow-2xl overflow-hidden pointer-events-auto">
                <div className="flex items-center justify-between p-6 border-b border-white/10 bg-white/5">
                  <h2 className="text-xl font-bold text-white">Create Hotel Account</h2>
                  <button
                    onClick={() => setShowCreateForm(false)}
                    className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors"
                    data-testid="button-close-create"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>
                <form onSubmit={handleCreate} className="p-6 space-y-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400">Hotel Name</label>
                    <input
                      type="text"
                      value={newHotelName}
                      onChange={(e) => setNewHotelName(e.target.value)}
                      className={inputClass}
                      placeholder="e.g. Grand Palace Hotel"
                      required
                      autoFocus
                      data-testid="input-hotel-name"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400">Login Username</label>
                    <input
                      type="text"
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      className={inputClass}
                      placeholder="e.g. grandpalace"
                      required
                      data-testid="input-new-username"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-400">Login Password</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className={inputClass}
                      placeholder="Set a password"
                      required
                      data-testid="input-new-password"
                    />
                  </div>
                  <div className="flex justify-end gap-3 pt-4">
                    <button
                      type="button"
                      onClick={() => setShowCreateForm(false)}
                      className="px-6 py-3 rounded-xl font-medium text-gray-400 hover:text-white hover:bg-white/5 transition-colors"
                      data-testid="button-cancel-create"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={createUser.isPending}
                      className="px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
                      data-testid="button-submit-create"
                    >
                      {createUser.isPending ? (
                        <><Loader2 className="w-5 h-5 animate-spin" /> Creating...</>
                      ) : (
                        "Create Account"
                      )}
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
