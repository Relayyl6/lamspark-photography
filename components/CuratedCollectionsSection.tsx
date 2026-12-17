"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { SessionTypeMeta } from "@/lib/types";
import {
  type CuratedCollectionCard,
  type CuratedCollectionsMeta,
  type CuratedGalleryPhotoInput,
  deriveDefaultCuratedCards,
  normalizeCuratedCards,
  normalizeCuratedMeta,
} from "@/lib/curated-collections";

interface CuratedCollectionsSectionProps {
  sessions: SessionTypeMeta[];
  galleryPhotos?: CuratedGalleryPhotoInput[];
  initialCards?: CuratedCollectionCard[] | null;
  initialMeta?: CuratedCollectionsMeta | null;
}

function CollectionCardImage({
  src,
  alt,
  priority = false,
}: {
  src: string;
  alt: string;
  priority?: boolean;
}) {
  const [isLoaded, setIsLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  const optimizedSrc = useMemo(() => {
    if (!src) return src;
    if (src.startsWith("/images/client/") && /\.(jpe?g)$/i.test(src)) {
      return src.replace(/\.(jpe?g)$/i, ".webp");
    }
    return src;
  }, [src]);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;

    if (img.complete && img.naturalWidth > 0) {
      setIsLoaded(true);
      return;
    }

    const onNativeLoad = () => {
      if (img.naturalWidth > 0) setIsLoaded(true);
    };
    const onNativeError = () => {
      if (img.src.endsWith(".webp")) {
        img.src = img.src.replace(/\.webp$/, ".jpg");
      } else {
        setIsLoaded(true);
      }
    };

    img.addEventListener("load", onNativeLoad);
    img.addEventListener("error", onNativeError);

    const interval = setInterval(() => {
      if (img.complete && img.naturalWidth > 0) {
        setIsLoaded(true);
        clearInterval(interval);
      }
    }, 100);

    const maxTimer = setTimeout(() => {
      if (img.complete && img.naturalWidth > 0) setIsLoaded(true);
      clearInterval(interval);
    }, 8000);

    return () => {
      img.removeEventListener("load", onNativeLoad);
      img.removeEventListener("error", onNativeError);
      clearInterval(interval);
      clearTimeout(maxTimer);
    };
  }, [optimizedSrc]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#EDE7DD]">
      <div
        className={`absolute inset-0 bg-[#EDE7DD] transition-opacity duration-700 ease-out pointer-events-none z-0 ${
          isLoaded ? "opacity-0" : "opacity-100"
        }`}
      >
        <div className="w-full h-full bg-gradient-to-tr from-[#E5DEC9]/50 via-[#EDE7DD] to-[#FAF7F2] animate-pulse" />
      </div>

      <img
        ref={imgRef}
        src={optimizedSrc}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        onLoad={() => setIsLoaded(true)}
        onError={(e) => {
          const target = e.currentTarget;
          if (target.src.endsWith(".webp")) {
            target.src = target.src.replace(/\.webp$/, ".jpg");
          } else {
            setIsLoaded(true);
          }
        }}
        className={`relative z-[1] w-full h-full object-cover object-center group-hover:scale-105 transition-all duration-700 ease-out ${
          isLoaded ? "opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}

export function CuratedCollectionsSection({
  sessions,
  galleryPhotos = [],
  initialCards = null,
  initialMeta = null,
}: CuratedCollectionsSectionProps) {
  const [meta, setMeta] = useState<CuratedCollectionsMeta>(() => normalizeCuratedMeta(initialMeta));
  const [customCards, setCustomCards] = useState<CuratedCollectionCard[] | null>(() =>
    normalizeCuratedCards(initialCards)
  );
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const trackContainerRef = useRef<HTMLDivElement>(null);

  // Sync live overrides saved in Studio Settings / Site Content immediately
  useEffect(() => {
    let active = true;
    fetch(`/api/content?_t=${Date.now()}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!active || !data?.success || !data?.content) return;
        const normalized = normalizeCuratedCards(data.content.curated_collections);
        if (normalized !== null) {
          setCustomCards(normalized);
        }
        if (data.content.curated_collections_meta) {
          setMeta(normalizeCuratedMeta(data.content.curated_collections_meta));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Reset active category if removed by admin
  useEffect(() => {
    if (activeCategory !== "all" && !meta.tabs.some((t) => t.id === activeCategory)) {
      setActiveCategory("all");
    }
  }, [meta.tabs, activeCategory]);

  const allCards = useMemo(() => {
    if (customCards !== null) return customCards;
    return deriveDefaultCuratedCards(sessions, galleryPhotos);
  }, [customCards, sessions, galleryPhotos]);

  const displayCards = useMemo(() => {
    if (activeCategory === "all") return allCards;
    return allCards.filter((c) => c.categoryGroup === activeCategory);
  }, [allCards, activeCategory]);

  const handleManualScroll = (direction: "prev" | "next") => {
    const el = trackContainerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction === "next" ? 360 : -360, behavior: "smooth" });
  };

  const headlineParts = meta.headline.includes("\n")
    ? meta.headline.split("\n")
    : meta.headline.includes(".")
    ? [
        meta.headline.split(".")[0],
        meta.headline.split(".").slice(1).join(".").trim(),
      ]
    : [meta.headline];

  return (
    <section
      id="collections"
      aria-label="Curated Collections Showcase"
      className="w-full py-8 sm:py-14 space-y-6 sm:space-y-8 overflow-x-clip scroll-mt-20"
    >
      {/* Unboxed Clean Header & Category Filters */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="font-body text-[10px] uppercase tracking-[0.26em] text-gold font-bold block mb-1.5">
              {meta.kicker}
            </span>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl text-deep font-normal leading-tight">
              {headlineParts[0]}
              {headlineParts[1] && (
                <>
                  <br className="hidden sm:block" /> {headlineParts[1]}
                </>
              )}
            </h2>
          </div>

          <div className="flex items-center gap-4 self-start sm:self-auto">
            <Link
              href={meta.ctaHref || "/sessions"}
              className="inline-flex items-center gap-1.5 font-body text-[11px] uppercase tracking-wider text-deep hover:text-gold font-semibold transition-colors shrink-0 group"
            >
              <span>{meta.ctaLabel}</span>
              <ArrowUpRight className="w-3.5 h-3.5 stroke-[2.5] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </Link>

            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleManualScroll("prev")}
                aria-label="Scroll collections left"
                className="w-8 h-8 rounded-full border border-line bg-warm-white hover:border-gold flex items-center justify-center text-deep hover:text-gold transition-colors shadow-2xs"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleManualScroll("next")}
                aria-label="Scroll collections right"
                className="w-8 h-8 rounded-full border border-line bg-warm-white hover:border-gold flex items-center justify-center text-deep hover:text-gold transition-colors shadow-2xs"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Category Selector Pills Atop the Pictures */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {meta.tabs.map((tab) => {
            const isSelected = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategory(tab.id)}
                className={`px-4 py-2 rounded-full text-xs font-body font-semibold whitespace-nowrap transition-all border ${
                  isSelected
                    ? "bg-[#1A1410] text-[#FDFBF8] border-[#1A1410] shadow-xs"
                    : "bg-warm-white/80 text-brown border-line hover:border-gold hover:text-deep"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Horizontal Showcase Track */}
      <div
        ref={trackContainerRef}
        className="relative w-full overflow-x-auto no-scrollbar py-2 px-4 sm:px-6 lg:px-8 scroll-smooth"
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeCategory}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="flex gap-4 sm:gap-5 w-max"
          >
            {displayCards.map((card, idx) => (
              <article
                key={card.id}
                className="group relative w-[260px] sm:w-[300px] lg:w-[325px] shrink-0 overflow-hidden rounded-2xl bg-[#EDE7DD] shadow-[0_8px_24px_rgba(24,20,17,0.12)] hover:shadow-[0_16px_36px_rgba(24,20,17,0.22)] transition-all duration-500 cursor-pointer"
              >
                <Link href={card.href || "/sessions"} className="block relative aspect-[3/4] sm:aspect-[2/3] w-full overflow-hidden">
                  <CollectionCardImage
                    src={card.imageUrl}
                    alt={`${card.badge} - LamSparks Photography Abuja`}
                    priority={idx < 3}
                  />

                  <div className="absolute inset-0 z-[2] bg-gradient-to-t from-black/35 via-transparent to-black/15 pointer-events-none" />

                  <div className="absolute top-3.5 left-3.5 right-3.5 z-[3] flex items-center justify-between pointer-events-none">
                    <span className="font-body text-[10px] uppercase tracking-[0.2em] text-warm-white font-semibold bg-black/40 backdrop-blur-md border border-white/20 px-3 py-1 rounded-full truncate max-w-[90%]">
                      {card.badge}
                    </span>
                  </div>

                  <div className="absolute bottom-3.5 right-3.5 z-[3]">
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/55 group-hover:bg-gold backdrop-blur-md border border-white/25 group-hover:border-gold text-warm-white group-hover:text-deep transition-all duration-300 shadow-sm">
                      <span className="font-body text-[10px] sm:text-[11px] uppercase tracking-wider font-bold">
                        {card.ctaText || "Explore"}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                    </span>
                  </div>
                </Link>
              </article>
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
