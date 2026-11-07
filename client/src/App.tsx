import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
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
import StayLogin from "@/pages/StayLogin";

function AppContent() {
  const { data: user, isLoading } = useAuth();
  const [location] = useLocation();
  // Wouter decodes the location for display. Parse the raw pathname so literal
  // percent signs and encoded slashes in room numbers are decoded exactly once.
  const stayMatch = (typeof window !== "undefined" ? window.location.pathname : location).match(/^\/stay\/([^/]+)\/([^/]+)\/?$/);
  let stayRoomNumber = "";
  if (stayMatch) {
    try { stayRoomNumber = decodeURIComponent(stayMatch[2]); }
    catch { /* Malformed QR links receive the generic unavailable-room screen. */ }
  }
  const stayHotelId = stayMatch && /^\d+$/.test(stayMatch[1]) ? Number(stayMatch[1]) : NaN;
  const [landingDismissedForUser, setLandingDismissedForUser] = useState<number | null>(null);
  const prevUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    const identity = user ? `${user.id}:${user.roomAccess?.hotelId ?? ""}:${user.roomAccess?.roomNumber ?? ""}:${user.guestContact?.guestName ?? ""}` : null;
    if (identity !== prevUserIdRef.current) {
      setLandingDismissedForUser(null);
    }
    prevUserIdRef.current = identity;
  }, [user]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
      </div>
    );
  }

  // A permanent room link must never display another room's authenticated Home.
  // Root sign-in and staff portal behavior remain unchanged.
  if (stayMatch && (!user?.roomAccess || user.roomAccess.hotelId !== stayHotelId || user.roomAccess.roomNumber !== stayRoomNumber)) {
    return <StayLogin key={`${stayHotelId}:${stayRoomNumber}`} hotelId={stayHotelId} roomNumber={stayRoomNumber} />;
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
