"use client";

import React, { useState, useEffect, useCallback } from "react";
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
  Compass,
  Sparkles,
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
  /** Optional externally managed cards (e.g. when embedded in SiteContentEditor) */
  initialCards?: HeroWheelCardItem[];
  initialPortfolioPhotos?: PortfolioPhotoOption[];
  onSaved?: (cards: HeroWheelCardItem[]) => void;
  compactHeader?: boolean;
}

const DEFAULT_SESSION_OPTIONS: SessionOption[] = [
  { slug: "wedding", title: "Weddings & Ceremonies" },
  { slug: "official-portrait", title: "Executive & Official Portraits" },
  { slug: "event", title: "Event Coverage" },
  { slug: "toddler", title: "Toddler & Children" },
  { slug: "maternity", title: "Maternity & Motherhood" },
  { slug: "motherhood-bundle", title: "Motherhood Bundle (Maternity + Newborn)" },
  { slug: "family", title: "Family Portraits" },
  { slug: "newborn", title: "Newborn Portraits" },
  { slug: "couple", title: "Couple & Engagement" },
  { slug: "individual-portrait", title: "Individual Portraits" },
  { slug: "not-sure", title: "Bespoke Consultation" },
];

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
        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-line bg-warm-white text-xs font-mono text-deep outline-none focus:border-gold"
      />
      <label className="cursor-pointer shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cream hover:bg-gold/20 border border-line text-xs font-body font-semibold text-deep transition-all hover:border-gold">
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
  const [sessions, setSessions] = useState<SessionOption[]>(DEFAULT_SESSION_OPTIONS);
  const [portfolioPhotos, setPortfolioPhotos] = useState<PortfolioPhotoOption[]>(
    initialPortfolioPhotos || []
  );
  const [pickerCardIdx, setPickerCardIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(!initialCards);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
          fetch("/api/portfolio")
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
    setPickerCardIdx(null);
    setDirty(true);
    setSavedBanner(null);
  }

  function addCard() {
    const firstSlug = sessions[0]?.slug || "wedding";
    const newCard: HeroWheelCardItem = {
      id: `card-${Date.now()}`,
      category: "COLLECTION",
      label: "New Collection",
      subtitle: "Unhurried bespoke session in Abuja",
      image: "/images/client/hero/weddings_1_card.webp",
      href: `/sessions/${firstSlug}`,
    };
    setCards((prev) => [...prev, newCard]);
    setDirty(true);
    setSavedBanner(null);
  }

  function removeCard(idx: number) {
    setCards((prev) => prev.filter((_, i) => i !== idx));
    if (pickerCardIdx === idx) setPickerCardIdx(null);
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
      setSavedBanner("Saved to Neon DB! Homepage wheel photos, taglines & diagonal button routes are live.");
      onSaved?.(cleanedCards);
      setTimeout(() => setSavedBanner(null), 5000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save wheel cards.");
    } finally {
      setSaving(false);
    }
  }

  // Build quick route presets from live DB sessions
  const presetRoutes = [
    ...sessions.map((s) => ({
      value: `/sessions/${s.slug}`,
      label: `Session Page → ${s.title} (/sessions/${s.slug})`,
    })),
    ...sessions
      .filter((s) => s.slug !== "not-sure")
      .map((s) => ({
        value: `/book?session=${s.slug}`,
        label: `Direct Booking → ${s.title} (/book?session=${s.slug})`,
      })),
    { value: "/sessions", label: "All Sessions Catalogue (/sessions)" },
    { value: "/portfolio", label: "Portfolio Archive (/portfolio)" },
    { value: "/book", label: "General Booking Flow (/book)" },
  ];
  const presetValueSet = new Set(presetRoutes.map((p) => p.value));
  const centerIdx = Math.floor((cards.length || 1) / 2);

  return (
    <div className="bg-warm-white p-5 sm:p-7 rounded-2xl border border-line shadow-sm space-y-5">
      {/* Header Bar */}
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
                  Unsaved Changes
                </span>
              )}
            </h3>
            <p className="text-xs text-muted font-body mt-0.5">
              Customize every card&apos;s photo, eyebrow label, under-tagline, order, and the exact route its center card &amp; diagonal{" "}
              <span className="font-semibold text-deep">↗</span> chevron open.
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
            <span>{saving ? "Saving..." : savedBanner ? "Saved to DB" : "Save Wheel Cards"}</span>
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {cards.map((card, idx) => {
            const isCenterDefault = idx === centerIdx;
            const currentHref = card.href || "";
            const isPreset = presetValueSet.has(currentHref);

            return (
              <div
                key={card.id || idx}
                className="p-4 rounded-xl border border-line bg-cream/30 space-y-3 relative flex flex-col justify-between"
              >
                {/* Top Toolbar: Position, Reorder, Remove */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-line/60">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono font-bold bg-warm-white px-2 py-0.5 rounded-full border border-line text-deep">
                      #{idx + 1}
                    </span>
                    {isCenterDefault && (
                      <span className="text-[9px] font-body uppercase tracking-wider font-bold text-gold bg-gold/15 px-2 py-0.5 rounded-full border border-gold/30">
                        Center on Load
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveCard(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 rounded-md border border-line bg-warm-white text-deep hover:border-gold disabled:opacity-35 disabled:cursor-not-allowed"
                      title="Move earlier"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCard(idx, 1)}
                      disabled={idx === cards.length - 1}
                      className="p-1 rounded-md border border-line bg-warm-white text-deep hover:border-gold disabled:opacity-35 disabled:cursor-not-allowed"
                      title="Move later"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeCard(idx)}
                      className="p-1 rounded-md text-red-500 hover:text-red-700 hover:bg-red-50 ml-1"
                      title="Remove card"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Live Miniature Wheel Card Preview + Core Identity Inputs */}
                <div className="flex items-start gap-3">
                  <div className="relative w-20 h-28 rounded-xl overflow-hidden border border-line shadow-sm shrink-0 bg-[#181411]">
                    <img
                      src={card.image}
                      alt={card.label || card.category}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#181411]/95 via-[#181411]/25 to-transparent" />
                    <div className="absolute bottom-1.5 left-1.5 right-1.5 text-left">
                      <span className="block font-sans text-[6px] uppercase tracking-[0.18em] text-[#E0B253] font-bold truncate">
                        {card.category || "CATEGORY"}
                      </span>
                      <span className="block font-sans text-[8px] font-semibold text-[#FAF7F2] truncate leading-tight">
                        {card.label || "Card Title"}
                      </span>
                      {card.subtitle && (
                        <span className="block font-sans text-[6.5px] text-[#FAF7F2]/80 truncate leading-tight">
                          {card.subtitle}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div>
                      <label className="text-[10px] uppercase text-muted font-semibold block">
                        Category / ↗ Pill Label
                      </label>
                      <input
                        type="text"
                        value={card.category}
                        onChange={(e) =>
                          updateCard(idx, { category: e.target.value.toUpperCase() })
                        }
                        placeholder="e.g. EXECUTIVE"
                        className="w-full px-2.5 py-1 rounded-lg border border-line bg-warm-white text-[11px] font-bold text-gold uppercase tracking-wider outline-none focus:border-gold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] uppercase text-muted font-semibold block">
                        Card Title
                      </label>
                      <input
                        type="text"
                        value={card.label}
                        onChange={(e) => updateCard(idx, { label: e.target.value })}
                        placeholder="e.g. Executive Leadership"
                        className="w-full px-2.5 py-1 rounded-lg border border-line bg-warm-white font-display text-sm font-semibold text-deep outline-none focus:border-gold"
                      />
                    </div>
                  </div>
                </div>

                {/* Under Tagline */}
                <div className="space-y-2 text-xs font-body">
                  <div>
                    <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                      Under Tagline (shown below title)
                    </label>
                    <input
                      type="text"
                      value={card.subtitle}
                      onChange={(e) => updateCard(idx, { subtitle: e.target.value })}
                      placeholder="e.g. Commanding visual presence"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                    />
                  </div>

                  {/* Card Image */}
                  <div>
                    <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                      Card Photo (Upload or URL)
                    </label>
                    <CardImageUploadInput
                      value={card.image}
                      onChange={(newUrl) => updateCard(idx, { image: newUrl })}
                    />
                    {portfolioPhotos.length > 0 && (
                      <div className="mt-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPickerCardIdx(pickerCardIdx === idx ? null : idx)
                          }
                          className="text-[11px] font-semibold text-gold hover:underline inline-flex items-center gap-1"
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span>
                            {pickerCardIdx === idx
                              ? "Hide Portfolio Photo Picker"
                              : "Choose from Portfolio Photos"}
                          </span>
                        </button>
                        {pickerCardIdx === idx && (
                          <div className="mt-2 p-2 rounded-xl border border-line bg-warm-white max-h-40 overflow-y-auto grid grid-cols-4 gap-1.5">
                            {portfolioPhotos.map((p) => {
                              const alreadyUsed = cards.some(
                                (c, cIdx) => cIdx !== idx && c.image === p.src
                              );
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => {
                                    updateCard(idx, { image: p.src });
                                    setPickerCardIdx(null);
                                  }}
                                  className={`relative aspect-square rounded-lg overflow-hidden border ${
                                    card.image === p.src
                                      ? "border-gold ring-2 ring-gold"
                                      : alreadyUsed
                                      ? "border-amber-300 opacity-50"
                                      : "border-line hover:border-gold"
                                  }`}
                                  title={
                                    alreadyUsed
                                      ? "Already used on another hero card"
                                      : p.caption || p.category
                                  }
                                >
                                  <img
                                    src={p.src}
                                    alt={p.caption || ""}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Destination Route (Diagonal Chevron ↗ & Centered Card Click) */}
                  <div className="pt-1 border-t border-line/50 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] uppercase text-muted font-semibold inline-flex items-center gap-1">
                        <Compass className="w-3 h-3 text-gold" />
                        <span>Destination Route (↗ Button &amp; Card)</span>
                      </label>
                      {currentHref && (
                        <a
                          href={currentHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[10px] font-semibold text-gold hover:underline inline-flex items-center gap-0.5"
                          title="Open destination in new tab"
                        >
                          <span>Test</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>

                    <select
                      value={isPreset ? currentHref : "__custom__"}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val !== "__custom__") {
                          updateCard(idx, { href: val });
                        }
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-warm-white text-xs font-body text-deep outline-none focus:border-gold"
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
                      value={currentHref}
                      onChange={(e) => updateCard(idx, { href: e.target.value })}
                      placeholder="/sessions/official-portrait or /book?session=..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-warm-white text-xs font-mono text-deep outline-none focus:border-gold"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
