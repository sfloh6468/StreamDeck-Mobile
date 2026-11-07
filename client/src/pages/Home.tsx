import { useState, useMemo, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useVideos } from "@/hooks/use-videos";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, Film, ArrowLeft, LogOut, Play, Search, X } from "lucide-react";
import { useLogout, type AuthUser } from "@/hooks/use-auth";
import { LANGUAGES, CATEGORIES } from "@shared/schema";
import { VideoPlayer } from "@/components/VideoPlayer";
import { getVideoPlayerSource } from "@/shared/video-player";
import { isWhatsAppLink, normalizeServiceUrl } from "@shared/service-links";
import { WhatsAppServiceDialog } from "@/components/WhatsAppServiceDialog";
import { useToast } from "@/hooks/use-toast";

import catNews from "@/assets/images/cat-news.png";
import catAction from "@/assets/images/cat-action.png";
import catComedy from "@/assets/images/cat-comedy.png";
import catHorror from "@/assets/images/cat-horror.png";
import catSciFi from "@/assets/images/cat-scifi.png";
import catFantasy from "@/assets/images/cat-fantasy.png";
import catRomance from "@/assets/images/cat-romance.png";
import catDocumentary from "@/assets/images/cat-documentary.png";
import catMusical from "@/assets/images/cat-musical.png";
import catKids from "@/assets/images/cat-kids.png";

const CATEGORY_IMAGES: Record<string, string> = {
  News: catNews,
  Action: catAction,
  Comedy: catComedy,
  Horror: catHorror,
  "Sci-Fi": catSciFi,
  Fantasy: catFantasy,
  Romance: catRomance,
  Documentary: catDocumentary,
  Musical: catMusical,
  Kids: catKids,
};

const LANGUAGE_CODES: Record<string, string> = {
  English: "EN",
  "中文": "ZH",
  Malay: "MY",
  Tamil: "TA",
};

const LANGUAGE_COLORS: Record<string, { from: string; to: string; border: string; glow: string; accent: string }> = {
  English: { from: "from-blue-600/30", to: "to-indigo-900/40", border: "border-blue-500/30", glow: "shadow-blue-500/20", accent: "text-blue-400" },
  "中文": { from: "from-red-600/30", to: "to-amber-900/40", border: "border-red-500/30", glow: "shadow-red-500/20", accent: "text-red-400" },
  Malay: { from: "from-emerald-600/30", to: "to-teal-900/40", border: "border-emerald-500/30", glow: "shadow-emerald-500/20", accent: "text-emerald-400" },
  Tamil: { from: "from-orange-600/30", to: "to-rose-900/40", border: "border-orange-500/30", glow: "shadow-orange-500/20", accent: "text-orange-400" },
};

const CATEGORY_TRANSLATIONS: Record<string, Record<string, string>> = {
  "中文": {
    News: "新闻",
    Action: "动作",
    Comedy: "喜剧",
    Horror: "恐怖",
    "Sci-Fi": "科幻",
    Fantasy: "奇幻",
    Romance: "爱情",
    Documentary: "纪录片",
    Musical: "音乐",
    Kids: "儿童",
  },
  Malay: {
    News: "Berita",
    Action: "Aksi",
    Comedy: "Komedi",
    Horror: "Seram",
    "Sci-Fi": "Sains Fiksyen",
    Fantasy: "Fantasi",
    Romance: "Romantik",
    Documentary: "Dokumentari",
    Musical: "Muzikal",
    Kids: "Kanak-kanak",
  },
};

const UI_TRANSLATIONS: Record<string, Record<string, string>> = {
  "中文": {
    "Back to Languages": "返回语言选择",
    "Videos": "视频",
    "Choose a category": "选择分类",
    "video": "个视频",
    "videos": "个视频",
    "Back to Categories": "返回分类",
    "No videos available": "暂无视频",
    "Loading your library...": "正在加载视频库...",
    "Failed to load videos.": "加载视频失败。",
    "Try Again": "重试",
    "Select Language": "选择语言",
    "Choose a language to browse videos": "选择语言浏览视频",
    "Logout": "退出",
    "Search videos...": "搜索视频...",
    "No videos found": "未找到视频",
    "Try a different search term": "尝试不同的搜索词",
  },
  Malay: {
    "Back to Languages": "Kembali ke Bahasa",
    "Videos": "Video",
    "Choose a category": "Pilih kategori",
    "video": "video",
    "videos": "video",
    "Back to Categories": "Kembali ke Kategori",
    "No videos available": "Tiada video tersedia",
    "Loading your library...": "Memuatkan pustaka anda...",
    "Failed to load videos.": "Gagal memuatkan video.",
    "Try Again": "Cuba Lagi",
    "Select Language": "Pilih Bahasa",
    "Choose a language to browse videos": "Pilih bahasa untuk melayari video",
    "Logout": "Log Keluar",
    "Search videos...": "Cari video...",
    "No videos found": "Tiada video ditemui",
    "Try a different search term": "Cuba istilah carian lain",
  },
};

type ServiceButton = { id: number; label: string; buttonImage: string | null; buttonUrl: string | null; sortOrder: number };

export default function Home({ user }: { user: AuthUser }) {
  const { data: videos, isLoading, isError } = useVideos();
  const logout = useLogout();
  const { toast } = useToast();
  const [whatsAppService, setWhatsAppService] = useState<{ label: string; url: string } | null>(null);
  const openService = (label: string, value: string) => {
    try {
      const url = normalizeServiceUrl(value);
      if (!url) throw new Error("This service link is unavailable.");
      if (isWhatsAppLink(url)) setWhatsAppService({ label, url });
      else window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      toast({ title: "Service unavailable", description: "This service link is not configured correctly. Please contact the hotel directly.", variant: "destructive" });
    }
  };
  const { data: serviceButtons } = useQuery<ServiceButton[]>({
    queryKey: ["/api/service-buttons", user.id],
    queryFn: async () => {
      const res = await fetch(`/api/service-buttons/${user.id}`);
      if (!res.ok) return [];
      return res.json();
    },
  });
  const [selectedLanguage, setSelectedLanguage] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const selectLanguage = useCallback((lang: string) => {
    setSelectedLanguage(lang);
    window.history.pushState({ view: "category", language: lang }, "");
  }, []);

  const selectCategory = useCallback((cat: string) => {
    setSelectedCategory(cat);
    setSearchQuery("");
    window.history.pushState({ view: "videos", language: selectedLanguage, category: cat }, "");
  }, [selectedLanguage]);

  const handleBack = useCallback(() => {
    window.history.back();
  }, []);

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const state = e.state;
      if (!state) {
        setSelectedLanguage(null);
        setSelectedCategory(null);
        setSearchQuery("");
      } else if (state.view === "category") {
        setSelectedLanguage(state.language);
        setSelectedCategory(null);
        setSearchQuery("");
      } else if (state.view === "videos") {
        setSelectedLanguage(state.language);
        setSelectedCategory(state.category);
        setSearchQuery("");
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const t = (key: string) => {
    if (selectedLanguage && UI_TRANSLATIONS[selectedLanguage]) {
      return UI_TRANSLATIONS[selectedLanguage][key] || key;
    }
    return key;
  };

  const tCat = (category: string) => {
    if (selectedLanguage && CATEGORY_TRANSLATIONS[selectedLanguage]) {
      return CATEGORY_TRANSLATIONS[selectedLanguage][category] || category;
    }
    return category;
  };

  const tCount = (count: number) => {
    if (selectedLanguage && UI_TRANSLATIONS[selectedLanguage]) {
      return `${count} ${UI_TRANSLATIONS[selectedLanguage]["videos"]}`;
    }
    return `${count} video${count !== 1 ? "s" : ""}`;
  };

  const filteredVideos = useMemo(() => {
    if (!videos) return [];
    return videos.filter((v) => {
      if (selectedLanguage && v.language !== selectedLanguage) return false;
      if (selectedCategory && v.category !== selectedCategory) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (!v.title.toLowerCase().includes(q) && !(v.description || "").toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [videos, selectedLanguage, selectedCategory, searchQuery]);

  const categoriesWithCount = useMemo(() => {
    if (!videos || !selectedLanguage) return [];
    const langVideos = videos.filter((v) => v.language === selectedLanguage);
    return CATEGORIES.map((cat) => ({
      name: cat,
      count: langVideos.filter((v) => v.category === cat).length,
    }));
  }, [videos, selectedLanguage]);

  const extractThumbnail = (url: string): string | null => {
    return getVideoPlayerSource(url)?.thumbnailUrl ?? null;
  };

  return (
    <div className="min-h-screen text-foreground pb-20">
      <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-white/5 px-4 py-3 md:px-12 md:py-6">
        <div className="flex items-start justify-between gap-2 md:gap-4">
          <div className="flex items-center gap-3 md:gap-4 min-w-0 flex-1">
            {user.logoUrl ? (
              <div className="w-14 h-14 md:w-20 md:h-20 rounded-xl overflow-hidden shadow-lg shrink-0">
                <img src={user.logoUrl} alt="Hotel Logo" className="w-full h-full object-contain" data-testid="img-hotel-logo" />
              </div>
            ) : (
              <img src="/app-logo.png" alt="StreamDeck Mobile" className="w-12 h-12 rounded-xl shadow-lg shadow-primary/20 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <h1 className="text-xl md:text-3xl font-display font-bold text-white tracking-tight">
                StreamDeck <span className="text-primary">Mobile</span>
              </h1>
              <p className="text-xs md:text-sm text-gray-400 font-medium tracking-wide uppercase leading-snug">
                {user.hotelName || "Your Ultimate Video Channels During Stays"}
              </p>
            </div>
          </div>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => logout.mutate()}
            className="p-2 md:px-4 md:py-3 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-full transition-colors border border-white/5 shrink-0 mt-1"
            data-testid="button-logout"
          >
            <LogOut className="w-5 h-5" />
          </motion.button>
        </div>
      </header>

      <main className="container mx-auto px-6 py-8 md:px-12">
        {isLoading ? (
          <div className="h-[60vh] flex flex-col items-center justify-center text-gray-400">
            <Loader2 className="w-12 h-12 animate-spin mb-4 text-primary" />
            <p className="text-lg font-medium">{t("Loading your library...")}</p>
          </div>
        ) : isError ? (
          <div className="h-[60vh] flex flex-col items-center justify-center text-destructive">
            <p className="text-lg font-bold">{t("Failed to load videos.")}</p>
            <button onClick={() => window.location.reload()} className="mt-4 text-sm text-primary hover:underline" data-testid="button-retry">
              {t("Try Again")}
            </button>
          </div>
        ) : !selectedLanguage ? (
          <div>
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-2" data-testid="text-select-language">
              Select Language
            </h2>
            <p className="text-gray-400 mb-10 text-lg">Choose a language to browse videos</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-5 md:gap-6">
              {LANGUAGES.map((lang, index) => {
                const count = videos?.filter((v) => v.language === lang).length || 0;
                const colors = LANGUAGE_COLORS[lang] || LANGUAGE_COLORS["English"];
                return (
                  <motion.button
                    key={lang}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.1, duration: 0.4 }}
                    whileHover={{ scale: 1.06, y: -4 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => selectLanguage(lang)}
                    className={`relative aspect-[4/3] rounded-2xl bg-gradient-to-br ${colors.from} ${colors.to} border ${colors.border} flex flex-col items-center justify-center gap-2 tv-focus outline-none overflow-hidden group shadow-lg ${colors.glow} hover:shadow-xl transition-shadow`}
                    tabIndex={0}
                    data-testid={`button-language-${lang}`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-300" />
                    <span className={`text-4xl md:text-5xl font-black ${colors.accent} drop-shadow-lg`}>{LANGUAGE_CODES[lang]}</span>
                    <span className="text-lg md:text-xl font-bold text-white">{lang}</span>
                    <span className="text-xs text-white/60 font-medium">{count} video{count !== 1 ? "s" : ""}</span>
                  </motion.button>
                );
              })}
            </div>

            {((serviceButtons && serviceButtons.length > 0) || (user.webrtcButtonImage && user.webrtcUrl)) && (
              <div className="mt-12">
                <div className="flex flex-wrap justify-center gap-4 md:gap-6">
                  {user.webrtcButtonImage && user.webrtcUrl && (
                    <motion.button
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileHover={{ scale: 1.08, y: -3 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => openService("Customer Care", user.webrtcUrl!)}
                      className="flex flex-col items-center gap-2 group"
                      data-testid="button-webrtc-service"
                    >
                      <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl overflow-hidden shadow-lg shadow-primary/20 border-2 border-primary/30 group-hover:border-primary/60 transition-all">
                        <img src={user.webrtcButtonImage} alt="Customer Service" className="w-full h-full object-cover" />
                      </div>
                      <span className="text-xs md:text-sm text-gray-400 font-medium group-hover:text-white transition-colors">Customer Care</span>
                    </motion.button>
                  )}
                  {serviceButtons?.map((btn, index) => (
                    <motion.button
                      key={btn.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: (index + 1) * 0.08 }}
                      whileHover={{ scale: 1.08, y: -3 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => btn.buttonUrl && openService(btn.label, btn.buttonUrl)}
                      disabled={!btn.buttonUrl}
                      className="flex flex-col items-center gap-2 group"
                      data-testid={`button-service-${btn.id}`}
                    >
                      <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl overflow-hidden shadow-lg shadow-white/5 border-2 border-white/10 group-hover:border-primary/50 transition-all">
                        {btn.buttonImage ? (
                          <img src={btn.buttonImage} alt={btn.label} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full bg-white/10 flex items-center justify-center">
                            <Film className="w-6 h-6 text-gray-500" />
                          </div>
                        )}
                      </div>
                      <span className="text-xs md:text-sm text-gray-400 font-medium group-hover:text-white transition-colors">{btn.label}</span>
                    </motion.button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : !selectedCategory ? (
          <div>
            <div className="sticky top-[73px] md:top-[89px] z-20 bg-background/80 backdrop-blur-md -mx-6 px-3 md:-mx-12 md:px-12 py-4 mb-4">
              <button onClick={handleBack} className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors tv-focus rounded-lg px-2 py-2" data-testid="button-back-languages">
                <ArrowLeft className="w-5 h-5 md:w-6 md:h-6 shrink-0" />
                <span className="text-base md:text-3xl font-bold">{t("Back to Languages")}</span>
              </button>
            </div>
            <p className="text-gray-400 mb-10 text-lg">{t("Choose a category")}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {categoriesWithCount.map(({ name, count }) => (
                <motion.button
                  key={name}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => selectCategory(name)}
                  className="relative aspect-[3/2] rounded-xl bg-card border border-white/10 flex flex-col items-end justify-end gap-1 p-4 tv-focus outline-none overflow-hidden group"
                  tabIndex={0}
                  data-testid={`button-category-${name}`}
                >
                  {CATEGORY_IMAGES[name] && (
                    <img src={CATEGORY_IMAGES[name]} alt={name} className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  <span className="relative text-lg md:text-xl font-bold text-white drop-shadow-lg">{tCat(name)}</span>
                  <span className="relative text-sm text-gray-300 drop-shadow-md">{tCount(count)}</span>
                </motion.button>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <div className="sticky top-[73px] md:top-[89px] z-20 bg-background/80 backdrop-blur-md -mx-6 px-3 md:-mx-12 md:px-12 py-4 mb-4">
              <div className="flex items-center justify-between gap-4">
                <button onClick={handleBack} className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors tv-focus rounded-lg px-2 py-2 shrink-0" data-testid="button-back-categories">
                  <ArrowLeft className="w-5 h-5 md:w-6 md:h-6 shrink-0" />
                  <span className="text-base md:text-3xl font-bold">{t("Back to Categories")}</span>
                </button>
                <div className="relative max-w-xs w-full">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t("Search videos...")}
                    className="w-full pl-9 pr-9 py-2.5 bg-white/5 border border-white/10 rounded-full text-sm text-white placeholder-gray-500 focus:outline-none focus:border-primary/50 focus:bg-white/10 transition-colors"
                    data-testid="input-search-videos"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white transition-colors"
                      data-testid="button-clear-search"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
            <p className="text-gray-400 mb-10 text-lg">{tCount(filteredVideos.length)}</p>

            {filteredVideos.length === 0 ? (
              <div className="h-[40vh] flex flex-col items-center justify-center text-gray-500">
                <div className="w-24 h-24 rounded-full bg-secondary flex items-center justify-center mb-6">
                  {searchQuery ? <Search className="w-10 h-10 opacity-50" /> : <Film className="w-10 h-10 opacity-50" />}
                </div>
                <h3 className="text-2xl font-bold text-white mb-2">
                  {searchQuery ? t("No videos found") : t("No videos available")}
                </h3>
                <p className="max-w-md text-center">
                  {searchQuery
                    ? t("Try a different search term")
                    : selectedLanguage === "中文"
                    ? `暂无${tCat(selectedCategory)}类别的中文视频。`
                    : selectedLanguage === "Malay"
                    ? `Tiada video Melayu dalam kategori ${tCat(selectedCategory)} lagi.`
                    : `No ${selectedLanguage} videos in ${selectedCategory} category yet.`}
                </p>
              </div>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 md:gap-8"
              >
                <AnimatePresence>
                  {filteredVideos.map((video) => {
                    const bgImage = video.imageUrl || extractThumbnail(video.youtubeUrl) || "https://images.unsplash.com/photo-1611162617474-5b21e879e113?q=80&w=1000&auto=format&fit=crop";
                    return (
                      <VideoPlayer key={video.id} title={video.title} url={video.youtubeUrl}>
                      <motion.button
                        type="button"
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        whileHover={{ scale: 1.05, zIndex: 20 }}
                        className="group relative aspect-video rounded-xl overflow-hidden cursor-pointer bg-card border border-white/10 shadow-lg shadow-black/50 tv-focus outline-none text-left"
                        tabIndex={0}
                        aria-label={`Play ${video.title}`}
                        data-testid={`card-video-${video.id}`}
                      >
                        <div className="absolute inset-0">
                          <img src={bgImage} alt={video.title} className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/60 opacity-80 group-hover:opacity-90 transition-opacity" />
                        </div>
                        <div className="absolute top-3 left-3">
                          <h3 className="text-base md:text-lg font-bold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] line-clamp-2 max-w-[70%]" data-testid={`text-title-${video.id}`}>{video.title}</h3>
                        </div>
                        <div className="absolute bottom-4 right-4">
                          <span className="flex items-center justify-center w-12 h-12 bg-primary/90 hover:bg-primary text-white rounded-full transition-colors shadow-lg shadow-primary/30 group-hover:scale-110" data-testid={`button-play-${video.id}`}>
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          </span>
                        </div>
                      </motion.button>
                      </VideoPlayer>
                    );
                  })}
                </AnimatePresence>
              </motion.div>
            )}
          </div>
        )}
      </main>
      {whatsAppService && <WhatsAppServiceDialog service={whatsAppService} onClose={() => setWhatsAppService(null)} />}

      <div className="fixed bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-background to-transparent pointer-events-none z-10" />

      <footer className="fixed bottom-2 left-6 z-20">
        <p className="text-xs text-gray-500" data-testid="text-copyright">
          Copyright &copy; 2008-2018 BREITKOM Network Sdn Bhd, All Rights Reserved
        </p>
      </footer>
    </div>
  );
}
