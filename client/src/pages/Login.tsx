import { useState, useEffect } from "react";
import { Clock, Loader2, LogIn, ShieldX } from "lucide-react";
import { motion } from "framer-motion";
import { LoginError, useLogin } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [ipBlocked, setIpBlocked] = useState(false);
  const [clientIp, setClientIp] = useState("");
  // Temporary sign-in limits (429) and limiter outages (503) are shown inline
  // with a live countdown instead of a toast that disappears before it expires.
  const [limit, setLimit] = useState<{ unavailable: boolean; until: number | null } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const login = useLogin();
  const { toast } = useToast();
  const secondsLeft = limit?.until ? Math.max(0, Math.ceil((limit.until - now) / 1000)) : 0;
  const waiting = secondsLeft > 0;

  useEffect(() => {
    if (!limit?.until) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [limit]);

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
    if (waiting || login.isPending) return;
    setLimit(null);
    try {
      await login.mutateAsync({ username, password });
    } catch (err: any) {
      if (err instanceof LoginError && (err.status === 503 || (err.status === 429 && err.retryAfter !== null))) {
        const started = Date.now();
        setNow(started);
        setLimit({
          unavailable: err.status === 503,
          until: err.retryAfter ? started + err.retryAfter * 1000 : null,
        });
        return;
      }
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
          <p className="text-gray-400 mt-1 uppercase tracking-wide text-[13px]">YOUR ULTIMATE IN-ROOM ENTERTAINMENT DECK</p>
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

            {limit && (
              <div role="alert" className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-100" data-testid="alert-login-limited">
                <p className="flex items-center gap-2 font-semibold">
                  <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {limit.unavailable ? "Sign-in is temporarily unavailable" : "Too many sign-in attempts"}
                </p>
                <p className="mt-1" data-testid="text-login-retry">
                  {waiting
                    ? `Please wait ${secondsLeft} second${secondsLeft === 1 ? "" : "s"}, then try again.`
                    : limit.until
                      ? "You can try signing in again now."
                      : "Please wait a moment, then try again."}
                </p>
                <p className="mt-1 text-xs text-amber-100/70">
                  Hotel guests: if this keeps happening, please contact reception.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={login.isPending || waiting}
              className="w-full px-8 py-3 rounded-xl font-semibold bg-primary text-white shadow-lg shadow-primary/25 hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 mt-6"
              data-testid="button-login"
            >
              {login.isPending ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" /> Signing in...
                </>
              ) : waiting ? (
                <>
                  <Clock className="w-5 h-5" /> Try again in {secondsLeft}s
                </>
              ) : (
                <>
                  <LogIn className="w-5 h-5" /> Sign In
                </>
              )}
            </button>
          </form>

          <p className="text-gray-500 text-center mt-4 text-[11px]" data-testid="text-pms-hint">
            Hotel guests: Enter your Room Number and Last Name
          </p>
        </div>

        <footer className="mt-8 text-center">
          <p className="text-xs text-gray-500" data-testid="text-copyright">Copyright © 2026 BREITKOM Network Sdn Bhd, All Rights Reserved</p>
        </footer>
      </motion.div>
    </div>
  );
}
