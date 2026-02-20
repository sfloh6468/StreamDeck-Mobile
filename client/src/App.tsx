import { useState, useEffect, useRef } from "react";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/use-auth";
import { Loader2 } from "lucide-react";
import Login from "@/pages/Login";
import Home from "@/pages/Home";
import Supervisor from "@/pages/Supervisor";
import Manager from "@/pages/Manager";
import LandingPage from "@/pages/LandingPage";

function AppContent() {
  const { data: user, isLoading } = useAuth();
  const [landingDismissedForUser, setLandingDismissedForUser] = useState<number | null>(null);
  const prevUserIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (user && user.id !== prevUserIdRef.current) {
      setLandingDismissedForUser(null);
    }
    prevUserIdRef.current = user?.id ?? null;
  }, [user]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Login />;
  }

  if (user.role === "supervisor") {
    return <Supervisor user={user} />;
  }

  if (user.role === "manager") {
    return <Manager user={user} />;
  }

  const showLanding = landingDismissedForUser !== user.id;
  if (showLanding && user.landingPageEnabled && (user.landingImage1 || user.landingImage2 || user.landingImage3)) {
    const images = [user.landingImage1, user.landingImage2, user.landingImage3].filter(Boolean) as string[];
    if (images.length > 0) {
      return <LandingPage images={images} onComplete={() => setLandingDismissedForUser(user.id)} />;
    }
  }

  return <Home user={user} />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AppContent />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
