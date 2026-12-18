"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Save,
  Check,
  Loader2,
  Plus,
  Trash2,
  Layers,
  Image as ImageIcon,
  UploadCloud,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Sparkles,
  Pencil,
  X,
} from "lucide-react";

export interface HeroWheelCardItem {
  id: string;
  category: string;
  label: string;
  subtitle: string;
  image: string;
  href: string;
}

interface SessionOption {
  slug: string;
  title: string;
}

interface PortfolioPhotoOption {
  id: string;
  src: string;
  caption?: string;
  category?: string;
}

interface HeroWheelEditorProps {
  initialCards?: HeroWheelCardItem[];
  initialPortfolioPhotos?: PortfolioPhotoOption[];
  onSaved?: (cards: HeroWheelCardItem[]) => void;
  compactHeader?: boolean;
}

function CardImageUploadInput({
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

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      const uploadedUrl = data.url || data.storageKey;
      if (uploadedUrl) {
        onChange(uploadedUrl);
      } else {
        alert(data.error || "Upload failed");
      }
    } catch (err: any) {
      alert("Failed to upload image: " + (err?.message || "Unknown error"));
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

export function HeroWheelEditor({
  initialCards,
  initialPortfolioPhotos,
  onSaved,
}: HeroWheelEditorProps) {
  const [cards, setCards] = useState<HeroWheelCardItem[]>(initialCards || []);
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [portfolioPhotos, setPortfolioPhotos] = useState<PortfolioPhotoOption[]>(
    initialPortfolioPhotos || []
  );
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [showPortfolioPicker, setShowPortfolioPicker] = useState(false);
  const [loading, setLoading] = useState(!initialCards);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (initialCards && initialCards.length > 0 && !dirty) {
      setCards(initialCards);
    }
  }, [initialCards, dirty]);

  useEffect(() => {
    if (initialPortfolioPhotos && initialPortfolioPhotos.length > 0) {
      setPortfolioPhotos(initialPortfolioPhotos);
    }
  }, [initialPortfolioPhotos]);

  const loadDependencies = useCallback(async () => {
    try {
      const tasks: Promise<void>[] = [];

      if (!initialCards) {
        setLoading(true);
        tasks.push(
          fetch(`/api/admin/content?_t=${Date.now()}`, { cache: "no-store" })
            .then((r) => r.json())
            .then((data) => {
              if (Array.isArray(data?.content?.hero_wheel_cards)) {
                setCards(data.content.hero_wheel_cards);
              }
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

      tasks.push(
        fetch("/api/sessions", { cache: "no-store" })
          .then((r) => r.json())
          .then((d) => {
            if (Array.isArray(d?.sessions) && d.sessions.length > 0) {
              setSessions(
                d.sessions.map((s: any) => ({
                  slug: String(s.slug),
                  title: String(s.title || s.slug),
                }))
              );
            }
          })
          .catch(() => {})
      );

      await Promise.all(tasks);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load homepage wheel cards.");
    } finally {
      setLoading(false);
    }
  }, [initialCards, initialPortfolioPhotos]);

  useEffect(() => {
    loadDependencies();
  }, [loadDependencies]);

  function updateCard(idx: number, patch: Partial<HeroWheelCardItem>) {
    setCards((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
    setDirty(true);
    setSavedBanner(null);
  }

  function moveCard(idx: number, direction: -1 | 1) {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= cards.length) return;
    setCards((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
    if (editingIdx === idx) setEditingIdx(targetIdx);
    else if (editingIdx === targetIdx) setEditingIdx(idx);
    setDirty(true);
    setSavedBanner(null);
  }

  function addCard() {
    const firstSlug = sessions[0]?.slug || "";
    const newCard: HeroWheelCardItem = {
      id: `card-${Date.now()}`,
      category: "COLLECTION",
      label: "New Collection",
      subtitle: "",
      image: portfolioPhotos[0]?.src || cards[0]?.image || "",
      href: firstSlug ? `/sessions/${firstSlug}` : "/sessions",
    };
    const nextIdx = cards.length;
    setCards((prev) => [...prev, newCard]);
    setEditingIdx(nextIdx);
    setShowPortfolioPicker(false);
    setDirty(true);
    setSavedBanner(null);
  }

  function removeCard(idx: number) {
    setCards((prev) => prev.filter((_, i) => i !== idx));
    if (editingIdx === idx) setEditingIdx(null);
    else if (editingIdx !== null && editingIdx > idx) setEditingIdx(editingIdx - 1);
    setDirty(true);
    setSavedBanner(null);
  }

  async function handleSaveAll() {
    setSaving(true);
    setErrorMsg(null);
    setSavedBanner(null);
    try {
      const cleanedCards = cards.map((c) => ({
        ...c,
        category: (c.category || "").trim().toUpperCase(),
        label: (c.label || "").trim(),
        subtitle: (c.subtitle || "").trim(),
        image: (c.image || "").trim(),
        href: (c.href || "/sessions").trim(),
      }));

      const res = await fetch("/api/admin/content", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "hero_wheel_cards", value: cleanedCards }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save wheel cards to database");
      }

      setCards(cleanedCards);
      setDirty(false);
      setSavedBanner("Saved to Neon DB! Homepage wheel photos, taglines & diagonal routes are live.");
      onSaved?.(cleanedCards);
      setTimeout(() => setSavedBanner(null), 5000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save wheel cards.");
    } finally {
      setSaving(false);
    }
  }

  const presetRoutes = [
    ...sessions.map((s) => ({
      value: `/sessions/${s.slug}`,
      label: `Session → ${s.title}`,
    })),
    ...sessions
      .filter((s) => s.slug !== "not-sure")
      .map((s) => ({
        value: `/book?session=${s.slug}`,
        label: `Book → ${s.title}`,
      })),
    { value: "/sessions", label: "All Sessions (/sessions)" },
    { value: "/portfolio", label: "Portfolio Archive (/portfolio)" },
    { value: "/book", label: "General Booking (/book)" },
  ];
  const presetValueSet = new Set(presetRoutes.map((p) => p.value));
  const centerIdx = Math.floor((cards.length || 1) / 2);
  const editingCard = editingIdx !== null ? cards[editingIdx] || null : null;

  return (
    <div className="bg-warm-white p-5 sm:p-6 rounded-2xl border border-line shadow-sm space-y-5">
      {/* Compact Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-gold/15 text-deep flex items-center justify-center shrink-0 mt-0.5 border border-gold/30">
            <Layers className="w-4 h-4 text-gold" />
          </div>
          <div>
            <h3 className="font-display text-xl text-deep font-semibold flex items-center gap-2 flex-wrap">
              <span>Homepage 3D Scroll Wheel ({cards.length})</span>
              {dirty && (
                <span className="text-[10px] font-body uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-bold">
                  Unsaved
                </span>
              )}
            </h3>
            <p className="text-xs text-muted font-body mt-0.5">
              Tap any wheel card to edit its photo, label, under-tagline, or diagonal <span className="font-semibold text-deep">↗</span> destination.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={addCard}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cream border border-line text-xs font-body font-semibold text-deep hover:bg-gold/20 hover:border-gold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Card</span>
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={saving || loading}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-body font-semibold transition-all shadow-sm ${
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
            <span>{saving ? "Saving..." : savedBanner ? "Saved" : "Save Wheel"}</span>
          </button>
        </div>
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
          <span className="font-body text-xs text-muted">Loading homepage scroll wheel cards...</span>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7 gap-3">
          {cards.map((card, idx) => {
            const isCenterDefault = idx === centerIdx;
            return (
              <div
                key={card.id || idx}
                onClick={() => {
                  setEditingIdx(idx);
                  setShowPortfolioPicker(false);
                }}
                className={`group relative rounded-2xl border overflow-hidden shadow-xs hover:shadow-md transition-all cursor-pointer flex flex-col ${
                  isCenterDefault
                    ? "border-gold ring-1 ring-gold/40 bg-cream/40"
                    : "border-line bg-cream/30 hover:border-gold"
                }`}
              >
                {/* Live Miniature Wheel Frame */}
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#181411]">
                  {card.image && (
                    <img
                      src={card.image}
                      alt={card.label || card.category}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#181411]/95 via-[#181411]/25 to-black/25 pointer-events-none" />

                  <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1 pointer-events-none">
                    <span className="text-[9px] font-mono font-bold text-white bg-black/55 px-1.5 py-0.5 rounded-full">
                      #{idx + 1}
                    </span>
                    {isCenterDefault && (
                      <span className="text-[8px] font-body uppercase tracking-wider font-bold text-[#111111] bg-[#E0B253] px-1.5 py-0.5 rounded-full">
                        Center
                      </span>
                    )}
                  </div>

                  <div className="absolute bottom-2 left-2 right-2 text-left space-y-0.5">
                    <span className="block font-sans text-[8px] uppercase tracking-[0.2em] text-[#E0B253] font-bold truncate">
                      {card.category || "CATEGORY"}
                    </span>
                    <span className="block font-sans text-[11px] font-semibold text-[#FAF7F2] truncate leading-tight">
                      {card.label || "Card Title"}
                    </span>
                    {card.subtitle && (
                      <span className="block font-sans text-[8.5px] text-[#FAF7F2]/75 truncate leading-tight">
                        {card.subtitle}
                      </span>
                    )}
                  </div>
                </div>

                {/* Minimal Footer Action Strip */}
                <div
                  className="px-2 py-1.5 bg-warm-white border-t border-line/60 flex items-center justify-between gap-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => moveCard(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 rounded border border-line bg-cream/60 text-deep hover:border-gold disabled:opacity-30"
                      title="Move earlier"
                    >
                      <ArrowLeft className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCard(idx, 1)}
                      disabled={idx === cards.length - 1}
                      className="p-1 rounded border border-line bg-cream/60 text-deep hover:border-gold disabled:opacity-30"
                      title="Move later"
                    >
                      <ArrowRight className="w-2.5 h-2.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingIdx(idx);
                        setShowPortfolioPicker(false);
                      }}
                      className="p-1 rounded border border-line bg-cream/60 text-deep hover:border-gold"
                      title="Edit card"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeCard(idx)}
                      className="p-1 rounded text-red-500 hover:bg-red-50"
                      title="Remove card"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Single-Card Inspector Modal */}
      {mounted && editingCard && editingIdx !== null && createPortal(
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
                  Wheel Card #{editingIdx + 1}
                </span>
                <h4 className="font-display text-lg text-deep font-semibold truncate">
                  {editingCard.label || editingCard.category || "Edit Wheel Card"}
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
              {/* Left Preview */}
              <div className="sm:col-span-4 space-y-2.5">
                <div className="relative aspect-[3/4] rounded-2xl overflow-hidden border border-line bg-[#181411] shadow-sm">
                  {editingCard.image && (
                    <img
                      src={editingCard.image}
                      alt={editingCard.label || editingCard.category}
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#181411]/95 via-[#181411]/25 to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 text-left">
                    <span className="block font-sans text-[8px] uppercase tracking-[0.22em] text-[#E0B253] font-bold truncate">
                      {editingCard.category || "CATEGORY"}
                    </span>
                    <span className="block font-sans text-xs font-semibold text-[#FAF7F2] truncate leading-snug">
                      {editingCard.label || "Card Title"}
                    </span>
                    {editingCard.subtitle && (
                      <span className="block font-sans text-[9px] text-[#FAF7F2]/80 truncate mt-0.5">
                        {editingCard.subtitle}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => removeCard(editingIdx)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Card</span>
                </button>
              </div>

              {/* Right Inputs */}
              <div className="sm:col-span-8 space-y-3.5 text-xs font-body">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                      Category / ↗ Pill Label
                    </label>
                    <input
                      type="text"
                      value={editingCard.category}
                      onChange={(e) =>
                        updateCard(editingIdx, { category: e.target.value.toUpperCase() })
                      }
                      placeholder="e.g. EXECUTIVE"
                      className="w-full px-3 py-2 rounded-xl border border-line bg-warm-white text-xs font-bold text-gold uppercase tracking-wider outline-none focus:border-gold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                      Card Title
                    </label>
                    <input
                      type="text"
                      value={editingCard.label}
                      onChange={(e) => updateCard(editingIdx, { label: e.target.value })}
                      placeholder="e.g. Executive Leadership"
                      className="w-full px-3 py-2 rounded-xl border border-line bg-warm-white font-display text-sm font-semibold text-deep outline-none focus:border-gold"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                    Under Tagline (shown below title)
                  </label>
                  <input
                    type="text"
                    value={editingCard.subtitle}
                    onChange={(e) => updateCard(editingIdx, { subtitle: e.target.value })}
                    placeholder="e.g. Commanding visual presence"
                    className="w-full px-3 py-2 rounded-xl border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                  />
                </div>

                <div>
                  <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                    Card Photo (Upload or URL)
                  </label>
                  <CardImageUploadInput
                    value={editingCard.image}
                    onChange={(newUrl) => updateCard(editingIdx, { image: newUrl })}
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
                            ? "Hide Portfolio Photo Picker"
                            : "Choose from Portfolio Photos"}
                        </span>
                      </button>
                      {showPortfolioPicker && (
                        <div className="mt-2 p-2.5 rounded-xl border border-line bg-cream/40 max-h-40 overflow-y-auto grid grid-cols-5 gap-1.5">
                          {portfolioPhotos.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                updateCard(editingIdx, { image: p.src });
                                setShowPortfolioPicker(false);
                              }}
                              className={`relative aspect-square rounded-lg overflow-hidden border ${
                                editingCard.image === p.src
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

                <div className="pt-2 border-t border-line/60 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] uppercase text-muted font-semibold">
                      Destination Route (↗ Button &amp; Card)
                    </label>
                    {editingCard.href && (
                      <a
                        href={editingCard.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-semibold text-gold hover:underline inline-flex items-center gap-0.5"
                      >
                        <span>Test Link</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                  <select
                    value={presetValueSet.has(editingCard.href || "") ? editingCard.href : "__custom__"}
                    onChange={(e) => {
                      if (e.target.value !== "__custom__") {
                        updateCard(editingIdx, { href: e.target.value });
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                  >
                    {presetRoutes.map((preset) => (
                      <option key={preset.value} value={preset.value}>
                        {preset.label}
                      </option>
                    ))}
                    <option value="__custom__">Custom Route / URL...</option>
                  </select>
                  <input
                    type="text"
                    value={editingCard.href || ""}
                    onChange={(e) => updateCard(editingIdx, { href: e.target.value })}
                    placeholder="/sessions/official-portrait or /book?session=..."
                    className="w-full px-3 py-1.5 rounded-xl border border-line bg-warm-white text-xs font-mono text-deep outline-none focus:border-gold"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-line bg-cream/40 flex items-center justify-between gap-3">
              <span className="text-[11px] font-body text-muted">
                Click <strong>Save Wheel</strong> when done to publish all changes to Neon DB.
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
