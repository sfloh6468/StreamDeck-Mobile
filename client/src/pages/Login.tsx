import { useState, useEffect } from "react";
import { Loader2, LogIn, ShieldX } from "lucide-react";
import { motion } from "framer-motion";
import { useLogin } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [ipBlocked, setIpBlocked] = useState(false);
  const [clientIp, setClientIp] = useState("");
  const login = useLogin();
  const { toast } = useToast();

  useEffect(() => {
    fetch("/api/ip-check", { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        if (!data.allowed) {
          setIpBlocked(true);
          setClientIp(data.ip);
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await login.mutateAsync({ username, password });
    } catch (err: any) {
      const message = err?.message || "Invalid username or password. Please try again.";
      toast({
        title: "Login Failed",
        description: message,
        variant: "destructive",
      });
    }
  };

  if (ipBlocked) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md text-center">
          <div className="mb-4">
            <img src="/app-logo.png" alt="StreamDeck Mobile" className="w-16 h-16 rounded-xl shadow-lg shadow-primary/20 mx-auto mb-4" />
          </div>
          <div className="p-3 bg-destructive/20 rounded-xl shadow-lg mb-4 inline-block">
            <ShieldX className="w-10 h-10 text-destructive" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-2" data-testid="text-access-denied">Access Denied</h1>
          <p className="text-gray-400 mb-4" data-testid="text-ip-blocked">
            Your network is not authorized to access StreamDeck Mobile.
          </p>
          {clientIp && (
            <p className="text-xs text-gray-500">Your IP: {clientIp}</p>
          )}
          <footer className="mt-8">
            <p className="text-xs text-gray-500" data-testid="text-copyright">
              Copyright &copy; 2008-2018 BREITKOM Network Sdn Bhd, All Rights Reserved
            </p>
          </footer>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <div className="flex flex-col items-center mb-8">
          <div className="mb-4">
            <img src="/app-logo.png" alt="StreamDeck Mobile" className="w-16 h-16 rounded-xl shadow-lg shadow-primary/20" />
          </div>
          <h1 className="text-3xl font-display font-bold text-white tracking-tight">
            StreamDeck <span className="text-primary">Mobile</span>
          </h1>
          <p className="text-sm text-gray-400 mt-1 uppercase tracking-wide">
            Your Ultimate Video Channels During Stays
          </p>
        </div>

        <div className="bg-card border border-white/10 rounded-2xl p-8 shadow-2xl">
          <h2 className="text-xl font-semibold text-white mb-6 text-center" data-testid="text-login-title">
            Sign In
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-400">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                placeholder="Enter username..."
                required
                autoFocus
                data-testid="input-username"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-400">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-secondary/50 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                placeholder="Enter password..."
                required
                data-testid="input-password"
              />
            </div>

            <button
              type="submit"
              disabled={login.isPending}
              className="w-full px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 mt-6"
              data-testid="button-login"
            >
              {login.isPending ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" /> Signing in...
                </>
              ) : (
                <>
                  <LogIn className="w-5 h-5" /> Sign In
                </>
              )}
            </button>
          </form>

          <p className="text-xs text-gray-500 text-center mt-4" data-testid="text-pms-hint">
            Hotel guests: Enter your Room Number and Last Name
          </p>
        </div>

        <footer className="mt-8 text-center">
          <p className="text-xs text-gray-500" data-testid="text-copyright">
            Copyright &copy; 2008-2018 BREITKOM Network Sdn Bhd, All Rights Reserved
          </p>
        </footer>
      </motion.div>
    </div>
  );
}
