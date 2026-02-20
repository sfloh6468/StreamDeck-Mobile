import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";

const TOTAL_DURATION = 15;
const SLIDE_INTERVAL = 5;

export default function LandingPage({ images, onComplete }: { images: string[]; onComplete: () => void }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState(TOTAL_DURATION);

  useEffect(() => {
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onComplete();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [onComplete]);

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % images.length);
    }, SLIDE_INTERVAL * 1000);
    return () => clearInterval(interval);
  }, [images.length]);

  const handleSkip = useCallback(() => {
    onComplete();
  }, [onComplete]);

  const progress = ((TOTAL_DURATION - timeLeft) / TOTAL_DURATION) * 100;

  return (
    <div className="fixed inset-0 bg-black z-50 flex items-center justify-center" data-testid="landing-page">
      <AnimatePresence mode="wait">
        <motion.div
          key={currentIndex}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8 }}
          className="absolute inset-0"
        >
          <img
            src={images[currentIndex]}
            alt={`Advertisement ${currentIndex + 1}`}
            className="w-full h-full object-contain"
            data-testid={`landing-image-${currentIndex}`}
          />
        </motion.div>
      </AnimatePresence>

      <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
        <motion.div
          className="h-full bg-primary"
          style={{ width: `${progress}%` }}
          transition={{ duration: 0.3 }}
        />
      </div>

      <div className="absolute bottom-6 left-0 right-0 flex items-center justify-between px-6">
        <div className="flex gap-2">
          {images.map((_, idx) => (
            <div
              key={idx}
              className={`w-2 h-2 rounded-full transition-colors ${idx === currentIndex ? "bg-primary" : "bg-white/30"}`}
            />
          ))}
        </div>

        <button
          onClick={handleSkip}
          className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white/70 hover:text-white text-sm font-medium backdrop-blur-sm border border-white/10 transition-all"
          data-testid="button-skip-landing"
        >
          Skip ({timeLeft}s)
        </button>
      </div>
    </div>
  );
}
