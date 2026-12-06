"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { ArrowRight, X, CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { EditorialTestimonial } from "@/lib/testimonials-data";

export interface TrustStatItem {
  value: string;
  label: string;
  desc: string;
  iconName?: string;
}

interface EditorialTestimonialSectionProps {
  autoAdvanceInterval?: number; // ms, default 7500
  initialStats?: TrustStatItem[];
  initialTestimonials?: EditorialTestimonial[];
}

export function EditorialTestimonialSection({
  autoAdvanceInterval = 7500,
  initialTestimonials,
}: EditorialTestimonialSectionProps) {
  const hasInitialTestimonials =
    Array.isArray(initialTestimonials) && initialTestimonials.length > 0;

  const [testimonials, setTestimonials] = useState<EditorialTestimonial[]>(
    hasInitialTestimonials ? initialTestimonials!.filter((t: any) => t?.active !== false) : []
  );
  const [loading, setLoading] = useState(!hasInitialTestimonials);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Leave a Review Modal (/ #leave-a-review)
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [revFirstName, setRevFirstName] = useState("");
  const [revLastName, setRevLastName] = useState("");
  const [revTitle, setRevTitle] = useState("");
  const [revComment, setRevComment] = useState("");
  const [revSubmitting, setRevSubmitting] = useState(false);
  const [revSuccess, setRevSuccess] = useState<string | null>(null);
  const [revError, setRevError] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const checkHash = () => {
      if (typeof window === "undefined") return;
      const hash = window.location.hash.toLowerCase();
      if (hash === "#leaveareview" || hash === "#leave-a-review") {
        setRevSuccess(null);
        setRevError(null);
        setShowReviewModal(true);
        sectionRef.current?.scrollIntoView({ behavior: "smooth" });
      }
    };
    checkHash();
    window.addEventListener("hashchange", checkHash);
    return () => window.removeEventListener("hashchange", checkHash);
  }, []);

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!revFirstName.trim() || !revComment.trim()) {
      setRevError("Please enter your first name and your review comment.");
      return;
    }
    setRevSubmitting(true);
    setRevError(null);
    setRevSuccess(null);
    try {
      const res = await fetch("/api/testimonials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: revFirstName.trim(),
          lastName: revLastName.trim(),
          title: revTitle.trim(),
          comment: revComment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not submit review");
      setRevSuccess(data.message || "Thank you! Your review has been sent to Osemene for approval.");
      setRevFirstName("");
      setRevLastName("");
      setRevTitle("");
      setRevComment("");
    } catch (err: any) {
      setRevError(err.message || "Submission failed");
    } finally {
      setRevSubmitting(false);
    }
  }

  // Fetch live testimonials from Neon DB (always sync no-store so newly published reviews appear immediately)
  useEffect(() => {
    let active = true;
    if (!hasInitialTestimonials) setLoading(true);
    fetch(`/api/testimonials?_t=${Date.now()}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data.success && Array.isArray(data.testimonials) && data.testimonials.length > 0) {
          setTestimonials(data.testimonials.filter((t: any) => t?.active !== false));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hasInitialTestimonials]);

  const current = testimonials[currentIndex] || null;
  const totalFormatted = Math.max(testimonials.length, 1).toString().padStart(2, "0");
  const displayIndex = current?.index || String(currentIndex + 1).padStart(2, "0");

  const goToNext = useCallback(() => {
    if (testimonials.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % testimonials.length);
  }, [testimonials.length]);

  const goToIndex = (idx: number) => {
    if (idx === currentIndex || testimonials.length === 0) return;
    setCurrentIndex(idx);
  };

  // Auto-advance timer (pauses on user interaction)
  useEffect(() => {
    if (isPaused || testimonials.length <= 1) return;
    timerRef.current = setInterval(() => {
      goToNext();
    }, autoAdvanceInterval);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPaused, autoAdvanceInterval, goToNext, testimonials.length]);

  return (
    <section
      id="leave-a-review"
      ref={sectionRef}
      aria-label="Client Testimonials & Love Notes"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => setIsPaused(false)}
      className="relative w-full bg-[#F4F5F1] text-deep border-y border-line/60 overflow-hidden py-10 sm:py-14 lg:py-16 select-none"
    >
      {/* 4 Continuous Architectural Vertical Dashed Column Gridlines */}
      <div className="absolute inset-0 pointer-events-none z-0">
        {/* Line 1: Left Gutter Inset */}
        <div className="absolute top-0 bottom-0 left-4 sm:left-8 lg:left-12 border-r border-dashed border-deep/15" />
        {/* Line 2: Sidebar / Main Division (~26% across) */}
        <div className="hidden md:block absolute top-0 bottom-0 left-[26%] border-r border-dashed border-deep/15" />
        {/* Line 3: Internal Quote / Accent Division (~68% across) */}
        <div className="hidden lg:block absolute top-0 bottom-0 left-[68%] border-r border-dashed border-deep/15" />
        {/* Line 4: Right Gutter Inset */}
        <div className="absolute top-0 bottom-0 right-4 sm:right-8 lg:right-12 border-r border-dashed border-deep/15" />
      </div>

      {/* Subtle Autoplay Progress Line at Top */}
      <div className="absolute top-0 left-0 right-0 h-[2px] bg-deep/5 z-20">
        <div
          key={`${currentIndex}-${isPaused ? "paused" : "running"}`}
          className={`h-full bg-gold/75 transition-all ${
            isPaused ? "opacity-30" : "animate-progress"
          }`}
          style={{
            animationDuration: `${autoAdvanceInterval}ms`,
            animationTimingFunction: "linear",
          }}
        />
      </div>

      {/* Grid Content Stage */}
      {loading || !current ? (
        <div className="relative z-10 w-full px-6 sm:px-10 lg:px-16 grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 min-h-[460px] lg:min-h-[520px] items-stretch">
          <div className="md:col-span-3 flex flex-col justify-between pr-2 sm:pr-4 border-b md:border-b-0 border-deep/10 pb-6 md:pb-0">
            <div>
              <div className="h-16 w-24 bg-deep/10 rounded animate-pulse mb-8" />
              <div className="h-4 w-32 bg-deep/15 rounded animate-pulse mb-2" />
              <div className="h-3 w-40 bg-muted/20 rounded animate-pulse" />
            </div>
            <div className="flex items-center gap-4 mt-6 md:mt-auto pt-5">
              <div className="w-11 h-11 rounded-full bg-deep/10 animate-pulse" />
              <div className="flex -space-x-2">
                <div className="w-8 h-8 rounded-full bg-gold/20 animate-pulse" />
                <div className="w-8 h-8 rounded-full bg-gold/15 animate-pulse" />
                <div className="w-8 h-8 rounded-full bg-gold/10 animate-pulse" />
              </div>
            </div>
          </div>
          <div className="md:col-span-9 flex flex-col justify-between pl-0 md:pl-6 lg:pl-10">
            <div className="flex items-center justify-between pb-4 sm:pb-6">
              <div className="h-3 w-24 bg-deep/15 rounded animate-pulse" />
              <div className="w-10 h-10 rounded-full bg-deep/10 animate-pulse" />
            </div>
            <div className="my-auto py-4 sm:py-6 space-y-4 max-w-4xl">
              <div className="h-10 sm:h-12 w-3/4 bg-gold/20 rounded animate-pulse" />
              <div className="h-6 w-full bg-deep/10 rounded animate-pulse" />
              <div className="h-6 w-5/6 bg-deep/10 rounded animate-pulse" />
              <div className="h-6 w-2/3 bg-deep/10 rounded animate-pulse" />
            </div>
            <div className="pt-6 border-t border-deep/10 flex items-center justify-between">
              <div className="h-3.5 w-48 bg-muted/20 rounded animate-pulse" />
              <div className="h-3.5 w-16 bg-gold/25 rounded animate-pulse" />
            </div>
          </div>
        </div>
      ) : (
      <div className="relative z-10 w-full px-6 sm:px-10 lg:px-16 grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 min-h-[460px] lg:min-h-[520px] items-stretch">
        
        {/* LEFT COLUMN: Numeric Index, Author Details, Synced Studio Trust Box, Navigation Trigger, Avatars (md:col-span-3) */}
        <div className="md:col-span-3 flex flex-col justify-between pr-2 sm:pr-4 border-b md:border-b-0 border-deep/10 pb-6 md:pb-0 reveal-down">
          <div>
            {/* Index Counter 01 /08 */}
            <div className="flex items-baseline">
              <span className="font-display text-5xl sm:text-6xl lg:text-7xl font-light text-deep tracking-tighter">
                {displayIndex}
              </span>
              <span className="font-body text-sm sm:text-base text-muted tracking-widest ml-1 font-normal">
                /{totalFormatted}
              </span>
            </div>

            {/* Client Bracket Tag & Studio Role with Framer Motion */}
            <AnimatePresence mode="wait">
              <motion.div
                key={current.id || currentIndex}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="mt-6 sm:mt-8"
              >
                <h4 className="font-body text-xs sm:text-sm font-semibold tracking-wider text-deep">
                  [{current.clientName}]
                </h4>
                <p className="font-body text-[11px] sm:text-xs text-muted mt-1 leading-snug">
                  {current.roleOrLocation}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Action Trigger & Avatar Previews Cluster */}
          <div className="mt-6 md:mt-auto pt-5 flex items-center justify-between md:justify-start gap-4">
            {/* Circular Arrow Button (Advances to next) */}
            <button
              type="button"
              onClick={goToNext}
              aria-label="View Next Testimonial"
              className="w-11 h-11 rounded-full border border-deep/20 hover:border-gold hover:bg-gold/10 flex items-center justify-center transition-all duration-300 text-deep hover:text-gold group shrink-0 shadow-sm"
            >
              <ArrowRight className="w-4 h-4 stroke-[1.5] group-hover:translate-x-0.5 transition-transform" />
            </button>

            {/* Clickable Client Avatar Cluster (native img prevents Next optimizer failures on production) */}
            <div className="flex items-center -space-x-2 py-1">
              {testimonials.map((t, idx) => {
                const isActive = idx === currentIndex;
                const isRelevant =
                  idx === currentIndex ||
                  idx === (currentIndex + 1) % testimonials.length ||
                  idx === (currentIndex + 2) % testimonials.length;

                if (!isRelevant) return null;

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => goToIndex(idx)}
                    aria-label={`Jump to review by ${t.clientName}`}
                    className={`relative rounded-full transition-all duration-300 overflow-hidden bg-sand ${
                      isActive
                        ? "w-9 h-9 ring-2 ring-gold z-10 scale-105"
                        : "w-8 h-8 opacity-75 hover:opacity-100 ring-1 ring-deep/15 hover:scale-105"
                    }`}
                  >
                    <img
                      src={t.avatarUrl || "/images/client/events_2.webp"}
                      alt={t.clientName}
                      onError={(e) => {
                        const img = e.currentTarget as HTMLImageElement;
                        if (!img.dataset.fallbackApplied) {
                          img.dataset.fallbackApplied = "true";
                          img.src = "/images/client/events_2.webp";
                        }
                      }}
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT / MAIN QUOTE COLUMN: Tag, Giant Display Serif Statement, Bottom Controls (md:col-span-9) */}
        <div className="md:col-span-9 flex flex-col justify-between pl-0 md:pl-6 lg:pl-10 reveal-up delay-100">
          
          {/* Header Row: Category Tag [Testimonial] & Circular Dark Quotation Seal */}
          <div className="flex items-center justify-between pb-4 sm:pb-6">
            <span className="font-body text-xs uppercase tracking-[0.22em] text-deep/70 font-semibold">
              [Testimonial]
            </span>

            {/* Circular Dark Quotation Badge */}
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-deep text-warm-white flex items-center justify-center shadow-editorial shrink-0">
              <span className="font-display text-xl sm:text-2xl leading-none font-bold select-none">
                “
              </span>
            </div>
          </div>

          {/* Colossal Quotation Statement with Framer Motion Crossfade */}
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id || currentIndex}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="my-auto py-4 sm:py-6"
            >
              <div className="max-w-4xl">
                <h3 className="font-display text-2xl sm:text-4xl md:text-5xl lg:text-6xl text-deep font-normal leading-[1.12] tracking-tight mb-4">
                  <span className="text-gold font-serif mr-1">“</span>
                  {current.headline}
                </h3>
                <p className="font-display italic text-lg sm:text-2xl lg:text-3xl text-deep/85 font-light leading-relaxed max-w-3xl">
                  {current.quote}”
                </p>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Bottom Bar: Brand Promise Tagline, Leave a Review & [Next] Trigger */}
          <div className="pt-6 border-t border-deep/10 flex flex-wrap items-center justify-between gap-3">
            <p className="font-body text-xs sm:text-sm text-muted tracking-wide">
              See Through the Eyes of Our Families
            </p>

            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  setRevSuccess(null);
                  setRevError(null);
                  setShowReviewModal(true);
                  if (typeof window !== "undefined") {
                    window.history.replaceState(null, "", "/#leaveareview");
                  }
                }}
                className="font-body text-xs font-semibold tracking-wider text-gold hover:text-deep underline underline-offset-4 transition-colors"
              >
                Leave a Review
              </button>

              <button
                type="button"
                onClick={goToNext}
                className="font-body text-xs sm:text-sm font-semibold tracking-wider text-deep hover:text-gold transition-colors inline-flex items-center gap-1 group"
              >
                <span>[Next]</span>
              </button>
            </div>
          </div>
        </div>

      </div>
      )}

      {/* Leave a Review Modal (/#leave-a-review) */}
      {showReviewModal && (
        <div
          className="fixed inset-0 z-[1000] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowReviewModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-[#FAF8F5] border border-line p-6 sm:p-8 shadow-2xl space-y-5 text-deep"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-gold font-bold block">
                  Share Your Experience
                </span>
                <h3 className="font-display text-2xl text-deep font-normal">
                  Leave a Client Review
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowReviewModal(false)}
                className="w-8 h-8 rounded-full border border-line flex items-center justify-center hover:bg-cream"
                aria-label="Close review modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {revSuccess ? (
              <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3 text-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto" />
                <p className="text-sm font-semibold text-emerald-900">{revSuccess}</p>
                <button
                  type="button"
                  onClick={() => setShowReviewModal(false)}
                  className="px-6 py-2.5 rounded-full bg-deep text-warm-white text-xs font-bold uppercase tracking-wider"
                >
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitReview} className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold uppercase tracking-wider text-deep mb-1">
                      First Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={revFirstName}
                      onChange={(e) => setRevFirstName(e.target.value)}
                      placeholder="e.g., Amina"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-white text-sm outline-none focus:border-gold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase tracking-wider text-deep mb-1">
                      Last Name / Family Name
                    </label>
                    <input
                      type="text"
                      value={revLastName}
                      onChange={(e) => setRevLastName(e.target.value)}
                      placeholder="e.g., Al-Hassan Family"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-white text-sm outline-none focus:border-gold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold uppercase tracking-wider text-deep mb-1">
                    Review Title
                  </label>
                  <input
                    type="text"
                    value={revTitle}
                    onChange={(e) => setRevTitle(e.target.value)}
                    placeholder="e.g., Calm & timeless family session"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-white text-sm outline-none focus:border-gold"
                  />
                </div>

                <div>
                  <label className="block font-bold uppercase tracking-wider text-deep mb-1">
                    Your Experience / Comment *
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={revComment}
                    onChange={(e) => setRevComment(e.target.value)}
                    placeholder="Tell us about your session with LamSparks Photography..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-white text-sm outline-none focus:border-gold leading-relaxed"
                  />
                </div>

                {revError && (
                  <p className="text-xs text-rose-700 font-semibold">{revError}</p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowReviewModal(false)}
                    className="px-4 py-2 rounded-full text-xs font-semibold text-muted hover:text-deep"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={revSubmitting}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-deep text-warm-white hover:bg-gold hover:text-deep text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                  >
                    {revSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-gold" />}
                    <span>{revSubmitting ? "Submitting..." : "Submit Review"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
