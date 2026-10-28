import { useRef, useState, type ReactElement } from "react";
import { ExternalLink } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { getVideoPlayerSource } from "@/shared/video-player";

interface VideoPlayerProps {
  title: string;
  url: string;
  children: ReactElement;
}

/** Radix owns keyboard dismissal, focus containment, and trigger focus return. */
export function VideoPlayer({ title, url, children }: VideoPlayerProps) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const source = getVideoPlayerSource(url);

  return (
    <Dialog open={open} onOpenChange={(next) => {
      setOpen(next);
      setLoaded(false);
      setFailed(false);
    }}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent
        className="w-[calc(100%-1rem)] max-w-5xl max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border-white/10 bg-background p-4 text-foreground sm:p-6"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          headingRef.current?.focus();
        }}
      >
        <DialogHeader className="pr-8 text-left">
          <DialogTitle ref={headingRef} tabIndex={-1} className="break-words leading-snug outline-none">
            {title}
          </DialogTitle>
          <DialogDescription className={source ? "sr-only" : undefined}>
            {source
              ? `${source.provider} video player`
              : "This video URL is invalid or unsupported. Only YouTube and Dailymotion video links are supported. Ask your host to update this video."}
          </DialogDescription>
        </DialogHeader>
        {open && source && (
          <>
            <div className="relative aspect-video overflow-hidden rounded-lg bg-secondary">
              {!loaded && !failed && (
                <div className="absolute inset-0 flex animate-pulse items-center justify-center bg-secondary" role="status">
                  <span className="text-sm text-muted-foreground">Loading player…</span>
                </div>
              )}
              {failed ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center" role="alert">
                  <p className="text-sm">The player could not load. Try again or watch on {source.provider}.</p>
                  <button type="button" className="rounded-md bg-primary px-4 py-2 text-primary-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" onClick={() => {
                    setFailed(false);
                    setLoaded(false);
                    setAttempt((value) => value + 1);
                  }}>Retry player</button>
                </div>
              ) : (
                <iframe
                  key={`${source.embedUrl}-${attempt}`}
                  src={source.embedUrl}
                  title={`${title} — ${source.provider} video player`}
                  className="absolute inset-0 h-full w-full border-0"
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  onLoad={() => setLoaded(true)}
                  onError={() => setFailed(true)}
                  data-testid="video-player-iframe"
                />
              )}
            </div>
            <a
              href={source.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={source.provider === "YouTube" ? "Open YouTube to cast to your TV" : undefined}
              className="inline-flex min-h-11 w-fit items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-sm text-primary hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              data-testid="video-player-external-link"
            >
              {source.provider === "YouTube" ? "TV Casting" : `Open on ${source.provider}`}
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
