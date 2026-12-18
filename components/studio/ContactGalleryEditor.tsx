"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Save,
  Check,
  Loader2,
  Image as ImageIcon,
  UploadCloud,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  Pencil,
  X,
  Camera,
} from "lucide-react";

export interface ContactShowcaseFrame {
  id: string;
  num: string;
  src: string;
  alt: string;
}

interface PortfolioPhotoOption {
  id: string;
  src: string;
  caption?: string;
  category?: string;
}

interface ContactGalleryEditorProps {
  initialFrames?: ContactShowcaseFrame[];
  initialPortfolioPhotos?: PortfolioPhotoOption[];
  onSaved?: (frames: ContactShowcaseFrame[]) => void;
}

const SLOT_LABELS = [
  "01 · Outer Left",
  "02 · Inner Left",
  "03 · Centerpiece Hero",
  "04 · Inner Right",
  "05 · Outer Right",
];

function PhotoUploadControl({
  value,
  onChange,
}: {
  value: string;
  onChange: (url: string) => void;
}) {
  const [isUploading, setIsUploading] = useState(false);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("partition", "public");

      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      const uploadedUrl = data.url || data.storageKey;
      if (uploadedUrl) {
        onChange(uploadedUrl);
      } else {
        alert(data.error || "Upload failed");
      }
    } catch (err: any) {
      alert("Upload error: " + (err?.message || "Unknown error"));
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <input
        type="text"
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        placeholder="/images/... or https://..."
        className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-line bg-warm-white text-xs font-mono text-deep outline-none focus:border-gold"
      />
      <label className="cursor-pointer shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cream hover:bg-gold/20 border border-line text-xs font-body font-semibold text-deep transition-all hover:border-gold">
        {isUploading ? (
          <Loader2 className="w-3.5 h-3.5 text-gold animate-spin" />
        ) : (
          <UploadCloud className="w-3.5 h-3.5 text-gold" />
        )}
        <span>{isUploading ? "Uploading..." : "Upload"}</span>
        <input
          type="file"
          accept="image/*"
          disabled={isUploading}
          onChange={handleFileChange}
          className="hidden"
        />
      </label>
    </div>
  );
}

function normalizeFrames(raw: any): ContactShowcaseFrame[] {
  const list = Array.isArray(raw) ? raw : [];
  return [0, 1, 2, 3, 4].map((idx) => {
    const item = list[idx] && typeof list[idx] === "object" ? list[idx] : {};
    return {
      id: String(item.id || `contact-frame-${idx + 1}`),
      num: String(idx + 1).padStart(2, "0"),
      src: String(item.src || ""),
      alt: String(item.alt || item.title || ""),
    };
  });
}

export function ContactGalleryEditor({
  initialFrames,
  initialPortfolioPhotos,
  onSaved,
}: ContactGalleryEditorProps) {
  const [frames, setFrames] = useState<ContactShowcaseFrame[]>(() =>
    initialFrames ? normalizeFrames(initialFrames) : []
  );
  const [portfolioPhotos, setPortfolioPhotos] = useState<PortfolioPhotoOption[]>(
    initialPortfolioPhotos || []
  );
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [showPortfolioPicker, setShowPortfolioPicker] = useState(false);
  const [loading, setLoading] = useState(!initialFrames);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (initialFrames && initialFrames.length > 0 && !dirty) {
      setFrames(normalizeFrames(initialFrames));
    }
  }, [initialFrames, dirty]);

  useEffect(() => {
    if (initialPortfolioPhotos && initialPortfolioPhotos.length > 0) {
      setPortfolioPhotos(initialPortfolioPhotos);
    }
  }, [initialPortfolioPhotos]);

  const loadData = useCallback(async () => {
    try {
      const tasks: Promise<void>[] = [];

      if (!initialFrames) {
        setLoading(true);
        tasks.push(
          fetch(`/api/admin/content?_t=${Date.now()}`, { cache: "no-store" })
            .then((r) => r.json())
            .then((data) => {
              const raw = data?.content?.contact_showcase_photos;
              setFrames(normalizeFrames(raw));
            })
        );
      }

      if (!initialPortfolioPhotos || initialPortfolioPhotos.length === 0) {
        tasks.push(
          fetch(`/api/portfolio?_t=${Date.now()}`, { cache: "no-store" })
            .then((r) => r.json())
            .then((d) => {
              if (Array.isArray(d?.galleries)) {
                const flat: PortfolioPhotoOption[] = [];
                const seen = new Set<string>();
                for (const g of d.galleries) {
                  for (const item of g.items || []) {
                    if (item?.src && !seen.has(item.src)) {
                      seen.add(item.src);
                      flat.push({
                        id: item.id,
                        src: item.src,
                        caption: item.caption,
                        category: g.title,
                      });
                    }
                  }
                }
                setPortfolioPhotos(flat);
              }
            })
            .catch(() => {})
        );
      }

      await Promise.all(tasks);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load contact showcase photos.");
    } finally {
      setLoading(false);
    }
  }, [initialFrames, initialPortfolioPhotos]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function updateFrame(idx: number, patch: Partial<ContactShowcaseFrame>) {
    setFrames((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
    setDirty(true);
    setSavedBanner(null);
  }

  function swapFrame(idx: number, direction: -1 | 1) {
    const target = idx + direction;
    if (target < 0 || target >= frames.length) return;
    setFrames((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = { ...next[target], num: String(idx + 1).padStart(2, "0") };
      next[target] = { ...temp, num: String(target + 1).padStart(2, "0") };
      return next;
    });
    if (editingIdx === idx) setEditingIdx(target);
    else if (editingIdx === target) setEditingIdx(idx);
    setDirty(true);
    setSavedBanner(null);
  }

  async function handleSaveAll() {
    setSaving(true);
    setErrorMsg(null);
    setSavedBanner(null);
    try {
      const cleaned = normalizeFrames(frames).map((f, i) => ({
        id: f.id || `contact-frame-${i + 1}`,
        num: String(i + 1).padStart(2, "0"),
        src: f.src.trim(),
        alt: f.alt.trim(),
      }));

      const res = await fetch("/api/admin/content", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "contact_showcase_photos", value: cleaned }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save contact photos");
      }

      setFrames(cleaned);
      setDirty(false);
      setSavedBanner("Saved Contact showcase photos directly to Neon DB!");
      onSaved?.(cleaned);
      setTimeout(() => setSavedBanner(null), 5000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save contact photos.");
    } finally {
      setSaving(false);
    }
  }

  const editingFrame = editingIdx !== null ? frames[editingIdx] || null : null;

  return (
    <div className="bg-warm-white p-5 sm:p-6 rounded-2xl border border-line shadow-sm space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-gold/15 text-deep flex items-center justify-center shrink-0 mt-0.5 border border-gold/30">
            <Camera className="w-4 h-4 text-gold" />
          </div>
          <div>
            <h3 className="font-display text-xl text-deep font-semibold flex items-center gap-2 flex-wrap">
              <span>Contact Screen Photos (01 – 05)</span>
              {dirty && (
                <span className="text-[10px] font-body uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-bold">
                  Unsaved
                </span>
              )}
            </h3>
            <p className="text-xs text-muted font-body mt-0.5">
              Tap any of the 5 stepped frames shown under &ldquo;CONNECT WITH OUR STUDIO&rdquo; on <code className="text-[11px] bg-cream px-1.5 py-0.5 rounded">/contact</code> to swap its picture or reorder slots.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveAll}
          disabled={saving || loading}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-body font-semibold transition-all shadow-sm shrink-0 ${
            savedBanner
              ? "bg-emerald-600 text-white"
              : dirty
              ? "bg-gold text-deep hover:bg-deep hover:text-warm-white"
              : "bg-deep text-warm-white hover:bg-gold hover:text-deep"
          }`}
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : savedBanner ? (
            <Check className="w-3.5 h-3.5" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          <span>{saving ? "Saving..." : savedBanner ? "Saved" : "Save Contact Photos"}</span>
        </button>
      </div>

      {savedBanner && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-body text-emerald-900 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-body text-red-800">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center flex items-center justify-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin text-gold" />
          <span className="font-body text-xs text-muted">Loading contact showcase frames...</span>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3.5 items-end">
          {frames.map((frame, idx) => {
            const isCenter = idx === 2;
            return (
              <div
                key={frame.id || idx}
                onClick={() => {
                  setEditingIdx(idx);
                  setShowPortfolioPicker(false);
                }}
                className={`group relative rounded-2xl border overflow-hidden shadow-xs hover:shadow-md transition-all cursor-pointer flex flex-col ${
                  isCenter
                    ? "border-gold ring-1 ring-gold/40 bg-cream/40"
                    : "border-line bg-cream/30 hover:border-gold"
                }`}
              >
                <div className={`relative w-full overflow-hidden bg-[#EDE7DD] ${isCenter ? "aspect-[4/4.6]" : "aspect-[3/3.9]"}`}>
                  {frame.src ? (
                    <img
                      src={frame.src}
                      alt={frame.alt || SLOT_LABELS[idx]}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-muted">
                      Empty Slot
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/25 pointer-events-none" />

                  <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1 pointer-events-none">
                    <span className="text-[10px] font-mono font-bold text-white bg-black/55 px-2 py-0.5 rounded-full">
                      {frame.num}
                    </span>
                    {isCenter && (
                      <span className="text-[8px] font-body uppercase tracking-wider font-bold text-[#111111] bg-[#E0B253] px-1.5 py-0.5 rounded-full">
                        Centerpiece
                      </span>
                    )}
                  </div>

                  <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1">
                    <span className="text-[10px] font-body text-white/90 truncate">
                      {SLOT_LABELS[idx]}
                    </span>
                    <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/90 text-deep text-[9px] font-bold uppercase tracking-wider shadow-xs">
                      <Pencil className="w-2.5 h-2.5" />
                      <span>Edit</span>
                    </span>
                  </div>
                </div>

                {/* Reorder Strip */}
                <div
                  className="px-2.5 py-1.5 bg-warm-white border-t border-line/60 flex items-center justify-between gap-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => swapFrame(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 rounded border border-line bg-cream/60 text-deep hover:border-gold disabled:opacity-30"
                      title="Swap left"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => swapFrame(idx, 1)}
                      disabled={idx === frames.length - 1}
                      className="p-1 rounded border border-line bg-cream/60 text-deep hover:border-gold disabled:opacity-30"
                      title="Swap right"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingIdx(idx);
                      setShowPortfolioPicker(false);
                    }}
                    className="text-[10px] font-semibold text-gold hover:underline"
                  >
                    Change Photo
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Single Frame Inspector Modal */}
      {mounted && editingFrame && editingIdx !== null && createPortal(
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setEditingIdx(null)}
        >
          <div
            className="bg-warm-white w-full max-w-2xl rounded-2xl border border-line shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-3 bg-cream/40">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono font-bold bg-deep text-warm-white px-2.5 py-0.5 rounded-full">
                  Frame {editingFrame.num}
                </span>
                <h4 className="font-display text-lg text-deep font-semibold">
                  {SLOT_LABELS[editingIdx] || `Slot ${editingIdx + 1}`}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setEditingIdx(null)}
                className="w-8 h-8 rounded-lg border border-line bg-warm-white text-muted hover:text-deep flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-12 gap-5">
              <div className="sm:col-span-4">
                <div className="relative aspect-[3/3.9] rounded-2xl overflow-hidden border border-line bg-[#EDE7DD] shadow-sm">
                  {editingFrame.src && (
                    <img
                      src={editingFrame.src}
                      alt={editingFrame.alt}
                      className="w-full h-full object-cover"
                    />
                  )}
                  <span className="absolute top-2.5 left-2.5 text-[10px] font-mono font-bold text-white bg-black/55 px-2 py-0.5 rounded-full">
                    {editingFrame.num}
                  </span>
                </div>
              </div>

              <div className="sm:col-span-8 space-y-4 text-xs font-body">
                <div>
                  <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                    Frame Photo (Upload or URL)
                  </label>
                  <PhotoUploadControl
                    value={editingFrame.src}
                    onChange={(newUrl) => updateFrame(editingIdx, { src: newUrl })}
                  />
                  {portfolioPhotos.length > 0 && (
                    <div className="mt-2">
                      <button
                        type="button"
                        onClick={() => setShowPortfolioPicker((v) => !v)}
                        className="text-[11px] font-semibold text-gold hover:underline inline-flex items-center gap-1"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>
                          {showPortfolioPicker
                            ? "Hide Portfolio Gallery"
                            : "Choose from Portfolio Photos"}
                        </span>
                      </button>
                      {showPortfolioPicker && (
                        <div className="mt-2 p-2.5 rounded-xl border border-line bg-cream/40 max-h-48 overflow-y-auto grid grid-cols-5 gap-1.5">
                          {portfolioPhotos.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                updateFrame(editingIdx, { src: p.src });
                                setShowPortfolioPicker(false);
                              }}
                              className={`relative aspect-square rounded-lg overflow-hidden border ${
                                editingFrame.src === p.src
                                  ? "border-gold ring-2 ring-gold"
                                  : "border-line hover:border-gold"
                              }`}
                              title={p.caption || p.category}
                            >
                              <img
                                src={p.src}
                                alt={p.caption || ""}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                    Alt Text / Accessibility Description
                  </label>
                  <input
                    type="text"
                    value={editingFrame.alt}
                    onChange={(e) => updateFrame(editingIdx, { alt: e.target.value })}
                    placeholder="e.g. Executive portrait — LamSparks Photography Abuja"
                    className="w-full px-3 py-2 rounded-xl border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-line bg-cream/40 flex items-center justify-between gap-3">
              <span className="text-[11px] font-body text-muted">
                Click <strong>Save Contact Photos</strong> to publish changes to <code className="text-[11px]">/contact</code>.
              </span>
              <button
                type="button"
                onClick={() => setEditingIdx(null)}
                className="px-5 py-2 rounded-xl bg-deep text-warm-white text-xs font-semibold hover:bg-gold hover:text-deep transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
