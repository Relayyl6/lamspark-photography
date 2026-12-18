"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Save,
  Check,
  Loader2,
  Plus,
  Trash2,
  Grid,
  Image as ImageIcon,
  UploadCloud,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Compass,
  Sparkles,
  Copy,
  RotateCcw,
  Tag,
} from "lucide-react";
import {
  type CuratedCollectionCard,
  type CuratedCollectionsMeta,
  DEFAULT_CURATED_META,
  deriveDefaultCuratedCards,
  normalizeCuratedCards,
  normalizeCuratedMeta,
} from "@/lib/curated-collections";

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

interface CuratedCollectionsEditorProps {
  initialCards?: CuratedCollectionCard[] | null;
  initialMeta?: CuratedCollectionsMeta | null;
  initialPortfolioPhotos?: PortfolioPhotoOption[];
  onSaved?: (cards: CuratedCollectionCard[], meta: CuratedCollectionsMeta) => void;
}

const DEFAULT_SESSION_OPTIONS: SessionOption[] = [
  { slug: "toddler", title: "Toddler & Children" },
  { slug: "maternity", title: "Maternity & Motherhood" },
  { slug: "motherhood-bundle", title: "Motherhood Bundle" },
  { slug: "family", title: "Family Portraits" },
  { slug: "event", title: "Event Coverage" },
  { slug: "wedding", title: "Weddings & Ceremonies" },
  { slug: "newborn", title: "Newborn Portraits" },
  { slug: "couple", title: "Couple & Engagement" },
  { slug: "individual-portrait", title: "Individual Portraits" },
  { slug: "official-portrait", title: "Executive & Official Portraits" },
  { slug: "not-sure", title: "Bespoke Consultation" },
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

export function CuratedCollectionsEditor({
  initialCards = null,
  initialMeta = null,
  initialPortfolioPhotos,
  onSaved,
}: CuratedCollectionsEditorProps) {
  const [meta, setMeta] = useState<CuratedCollectionsMeta>(() =>
    normalizeCuratedMeta(initialMeta)
  );
  const [cards, setCards] = useState<CuratedCollectionCard[]>(initialCards || []);
  const [sessions, setSessions] = useState<SessionOption[]>(DEFAULT_SESSION_OPTIONS);
  const [portfolioPhotos, setPortfolioPhotos] = useState<PortfolioPhotoOption[]>(
    initialPortfolioPhotos || []
  );
  const [rawSessionData, setRawSessionData] = useState<any[]>([]);
  const [rawGalleryData, setRawGalleryData] = useState<any[]>([]);
  const [pickerCardIdx, setPickerCardIdx] = useState<number | null>(null);
  const [activePreviewGroup, setActivePreviewGroup] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [newTabLabel, setNewTabLabel] = useState("");

  useEffect(() => {
    if (initialPortfolioPhotos && initialPortfolioPhotos.length > 0) {
      setPortfolioPhotos(initialPortfolioPhotos);
    }
  }, [initialPortfolioPhotos]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [contentRes, sessionsRes, portfolioRes] = await Promise.all([
        fetch(`/api/admin/content?_t=${Date.now()}`, { cache: "no-store" }).then((r) => r.json()),
        fetch(`/api/sessions?_t=${Date.now()}`, { cache: "no-store" })
          .then((r) => r.json())
          .catch(() => null),
        fetch(`/api/portfolio?_t=${Date.now()}`, { cache: "no-store" })
          .then((r) => r.json())
          .catch(() => null),
      ]);

      const loadedSessions = Array.isArray(sessionsRes?.sessions) ? sessionsRes.sessions : [];
      setRawSessionData(loadedSessions);
      if (loadedSessions.length > 0) {
        setSessions(
          loadedSessions.map((s: any) => ({
            slug: String(s.slug),
            title: String(s.title || s.slug),
          }))
        );
      }

      const galleryList: any[] = [];
      if (Array.isArray(portfolioRes?.galleries)) {
        const flat: PortfolioPhotoOption[] = [];
        const seen = new Set<string>();
        for (const g of portfolioRes.galleries) {
          for (const item of g.items || []) {
            if (item?.src) {
              galleryList.push({
                id: String(item.id),
                src: String(item.src),
                alt: String(item.alt || item.caption || g.title || ""),
                caption: String(item.caption || g.title || ""),
                sessionType: String(item.sessionType || g.sessionType || g.slug || "studio"),
                category: String(g.title || "Curated Collection"),
                slug: String(item.slug || g.slug || "studio"),
                eventTypeName: item.eventTypeName || g.eventTypeName ? String(item.eventTypeName || g.eventTypeName) : undefined,
              });
              if (!seen.has(item.src)) {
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
        }
        if (flat.length > 0) {
          setPortfolioPhotos(flat);
        }
      }
      setRawGalleryData(galleryList);

      const dbMeta = contentRes?.content?.curated_collections_meta;
      if (dbMeta) {
        setMeta(normalizeCuratedMeta(dbMeta));
      } else if (initialMeta) {
        setMeta(normalizeCuratedMeta(initialMeta));
      }

      const dbCards = normalizeCuratedCards(contentRes?.content?.curated_collections);
      if (dbCards !== null) {
        setCards(dbCards);
      } else if (initialCards && initialCards.length > 0) {
        setCards(initialCards);
      } else {
        setCards(deriveDefaultCuratedCards(loadedSessions, galleryList));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load Curated Collections from Neon DB.");
    } finally {
      setLoading(false);
    }
  }, [initialCards, initialMeta, initialPortfolioPhotos]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function updateMeta(patch: Partial<CuratedCollectionsMeta>) {
    setMeta((prev) => ({ ...prev, ...patch }));
    setDirty(true);
    setSavedBanner(null);
  }

  function updateTabLabel(idx: number, label: string) {
    setMeta((prev) => ({
      ...prev,
      tabs: prev.tabs.map((t, i) => (i === idx ? { ...t, label } : t)),
    }));
    setDirty(true);
    setSavedBanner(null);
  }

  function addCustomTab() {
    const clean = newTabLabel.trim();
    if (!clean) return;
    const baseId = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom";
    let uniqueId = baseId;
    let n = 2;
    while (meta.tabs.some((t) => t.id === uniqueId)) {
      uniqueId = `${baseId}-${n++}`;
    }
    setMeta((prev) => ({
      ...prev,
      tabs: [...prev.tabs, { id: uniqueId, label: clean }],
    }));
    setNewTabLabel("");
    setDirty(true);
    setSavedBanner(null);
  }

  function deleteTab(tabId: string) {
    if (tabId === "all") return;
    const remainingTabs = meta.tabs.filter((t) => t.id !== tabId);
    const fallbackGroup = remainingTabs.find((t) => t.id !== "all")?.id || "studio";
    setMeta((prev) => ({ ...prev, tabs: remainingTabs }));
    setCards((prev) =>
      prev.map((c) => (c.categoryGroup === tabId ? { ...c, categoryGroup: fallbackGroup } : c))
    );
    if (activePreviewGroup === tabId) setActivePreviewGroup("all");
    setDirty(true);
    setSavedBanner(null);
  }

  function updateCard(idx: number, patch: Partial<CuratedCollectionCard>) {
    setCards((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
    setDirty(true);
    setSavedBanner(null);
  }

  function moveCard(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= cards.length) return;
    setCards((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
    setPickerCardIdx(null);
    setDirty(true);
    setSavedBanner(null);
  }

  function addCard() {
    const nonAllGroup =
      activePreviewGroup !== "all"
        ? activePreviewGroup
        : meta.tabs.find((t) => t.id !== "all")?.id || "studio";
    const defaultSlug = sessions[0]?.slug || "wedding";
    const newCard: CuratedCollectionCard = {
      id: `curated-${Date.now()}`,
      badge: sessions[0]?.title || "Curated Session",
      categoryGroup: nonAllGroup,
      imageUrl: portfolioPhotos[0]?.src || "/images/client/weddings_1.webp",
      href: `/sessions/${defaultSlug}`,
      ctaText: "Explore",
    };
    setCards((prev) => [newCard, ...prev]);
    setDirty(true);
    setSavedBanner(null);
  }

  function duplicateCard(idx: number) {
    const source = cards[idx];
    if (!source) return;
    const copy: CuratedCollectionCard = {
      ...source,
      id: `curated-${Date.now()}`,
      badge: `${source.badge} Copy`,
    };
    setCards((prev) => {
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    setDirty(true);
    setSavedBanner(null);
  }

  function removeCard(idx: number) {
    setCards((prev) => prev.filter((_, i) => i !== idx));
    if (pickerCardIdx === idx) setPickerCardIdx(null);
    setDirty(true);
    setSavedBanner(null);
  }

  function resetToDerivedDefaults() {
    if (!confirm("Reload Curated Collections cards from current live sessions and galleries? Unsaved edits in this editor will be replaced until you click Save.")) {
      return;
    }
    setMeta(DEFAULT_CURATED_META);
    setCards(deriveDefaultCuratedCards(rawSessionData, rawGalleryData));
    setDirty(true);
    setSavedBanner(null);
  }

  async function handleSaveAll() {
    setSaving(true);
    setErrorMsg(null);
    setSavedBanner(null);
    try {
      const cleanedMeta = normalizeCuratedMeta(meta);
      const cleanedCards = cards.map((c, idx) => ({
        id: String(c.id || `curated-${idx}`),
        badge: (c.badge || "Curated Session").trim(),
        categoryGroup: (c.categoryGroup || "studio").trim(),
        imageUrl: (c.imageUrl || "/images/client/weddings_1.webp").trim(),
        href: (c.href || "/sessions").trim(),
        ctaText: (c.ctaText || "Explore").trim(),
      }));

      const [r1, r2] = await Promise.all([
        fetch("/api/admin/content", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: "curated_collections_meta", value: cleanedMeta }),
        }).then((r) => r.json()),
        fetch("/api/admin/content", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: "curated_collections", value: cleanedCards }),
        }).then((r) => r.json()),
      ]);

      if (!r1.success || !r2.success) {
        throw new Error(r1.error || r2.error || "Failed to save curated collections");
      }

      setMeta(cleanedMeta);
      setCards(cleanedCards);
      setDirty(false);
      setSavedBanner("Saved Curated Collections & categories directly to Neon DB! Homepage showcase updated.");
      onSaved?.(cleanedCards, cleanedMeta);
      setTimeout(() => setSavedBanner(null), 5000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save Curated Collections.");
    } finally {
      setSaving(false);
    }
  }

  const groupTabs = meta.tabs.filter((t) => t.id !== "all");
  const presetRoutes = [
    ...sessions.map((s) => ({
      value: `/sessions/${s.slug}`,
      label: `Session Page → ${s.title} (/sessions/${s.slug})`,
    })),
    ...sessions
      .filter((s) => s.slug !== "not-sure")
      .map((s) => ({
        value: `/book?session=${s.slug}`,
        label: `Book Session → ${s.title} (/book?session=${s.slug})`,
      })),
    { value: "/portfolio", label: "Portfolio Archive (/portfolio)" },
    { value: "/sessions", label: "All Sessions Catalogue (/sessions)" },
  ];
  const presetValueSet = new Set(presetRoutes.map((p) => p.value));

  const visibleCardsWithIndex = cards
    .map((card, realIdx) => ({ card, realIdx }))
    .filter(({ card }) => activePreviewGroup === "all" || card.categoryGroup === activePreviewGroup);

  return (
    <div className="bg-warm-white p-5 sm:p-7 rounded-2xl border border-line shadow-sm space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-gold/15 text-deep flex items-center justify-center shrink-0 mt-0.5 border border-gold/30">
            <Grid className="w-4 h-4 text-gold" />
          </div>
          <div>
            <h3 className="font-display text-xl text-deep font-semibold flex items-center gap-2 flex-wrap">
              <span>Curated Collections Showcase ({cards.length} Cards)</span>
              {dirty && (
                <span className="text-[10px] font-body uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-bold">
                  Unsaved Changes
                </span>
              )}
            </h3>
            <p className="text-xs text-muted font-body mt-0.5">
              Full CRUD over the &ldquo;Unhurried Sessions for Every Milestone&rdquo; showcase—section headings, category filter pills, card photos, top badges, button text &amp; destinations.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={resetToDerivedDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cream border border-line text-xs font-body font-medium text-muted hover:text-deep hover:border-gold transition-colors"
            title="Rebuild card list from live sessions & portfolio"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Sync Sessions</span>
          </button>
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
            <span>{saving ? "Saving..." : savedBanner ? "Saved to DB" : "Save Curated Section"}</span>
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
          <span className="font-body text-xs text-muted">Loading curated showcase &amp; categories...</span>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Section Header Details & Category Tabs Editor */}
          <div className="p-4 rounded-xl border border-line bg-cream/35 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-body">
              <div>
                <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                  Section Eyebrow
                </label>
                <input
                  type="text"
                  value={meta.kicker}
                  onChange={(e) => updateMeta({ kicker: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                  Main Headline (use . for line break)
                </label>
                <input
                  type="text"
                  value={meta.headline}
                  onChange={(e) => updateMeta({ headline: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                  View All Link Text
                </label>
                <input
                  type="text"
                  value={meta.ctaLabel}
                  onChange={(e) => updateMeta({ ctaLabel: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                  View All Link Route
                </label>
                <input
                  type="text"
                  value={meta.ctaHref}
                  onChange={(e) => updateMeta({ ctaHref: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-warm-white text-xs font-mono text-deep outline-none focus:border-gold"
                />
              </div>
            </div>

            {/* Editable Filter Pills */}
            <div className="pt-3 border-t border-line/60 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-[10px] uppercase tracking-wider text-muted font-bold inline-flex items-center gap-1.5">
                  <Tag className="w-3 h-3 text-gold" />
                  <span>Category Filter Pills (Editable Names &amp; Custom Groups)</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newTabLabel}
                    onChange={(e) => setNewTabLabel(e.target.value)}
                    placeholder="New category pill..."
                    className="px-2.5 py-1 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                  />
                  <button
                    type="button"
                    onClick={addCustomTab}
                    className="px-2.5 py-1 rounded-lg bg-deep text-warm-white text-[11px] font-semibold hover:bg-gold hover:text-deep transition-colors"
                  >
                    + Add Pill
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {meta.tabs.map((tab, tIdx) => (
                  <div
                    key={tab.id}
                    className="flex items-center gap-1.5 bg-warm-white px-2.5 py-1.5 rounded-lg border border-line"
                  >
                    <span className="text-[10px] font-mono text-muted shrink-0">
                      {tab.id}
                    </span>
                    <input
                      type="text"
                      value={tab.label}
                      onChange={(e) => updateTabLabel(tIdx, e.target.value)}
                      className="flex-1 min-w-0 text-xs font-medium text-deep bg-transparent outline-none border-b border-transparent focus:border-gold"
                    />
                    {tab.id !== "all" && (
                      <button
                        type="button"
                        onClick={() => deleteTab(tab.id)}
                        className="text-red-500 hover:text-red-700 p-0.5 rounded"
                        title={`Remove ${tab.label}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 2. Preview Category Filter Bar for Cards Below */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {meta.tabs.map((tab) => {
              const count =
                tab.id === "all"
                  ? cards.length
                  : cards.filter((c) => c.categoryGroup === tab.id).length;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivePreviewGroup(tab.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-body font-semibold whitespace-nowrap border transition-all ${
                    activePreviewGroup === tab.id
                      ? "bg-deep text-warm-white border-deep"
                      : "bg-cream/50 text-brown border-line hover:border-gold"
                  }`}
                >
                  {tab.label} ({count})
                </button>
              );
            })}
          </div>

          {/* 3. Collection Cards CRUD Grid */}
          {visibleCardsWithIndex.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-dashed border-line bg-cream/20 space-y-2">
              <p className="font-body text-xs text-muted">
                No collection cards assigned to this category pill yet.
              </p>
              <button
                type="button"
                onClick={addCard}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-deep text-warm-white text-xs font-semibold hover:bg-gold hover:text-deep transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Card Here</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleCardsWithIndex.map(({ card, realIdx }) => {
                const currentHref = card.href || "";
                const isPreset = presetValueSet.has(currentHref);

                return (
                  <div
                    key={card.id || realIdx}
                    className="p-4 rounded-xl border border-line bg-cream/30 space-y-3 flex flex-col justify-between"
                  >
                    {/* Card Toolbar */}
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-line/60">
                      <span className="text-[10px] font-mono font-bold bg-warm-white px-2 py-0.5 rounded-full border border-line text-deep">
                        Card #{realIdx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveCard(realIdx, -1)}
                          disabled={realIdx === 0}
                          className="p-1 rounded-md border border-line bg-warm-white text-deep hover:border-gold disabled:opacity-35"
                          title="Move earlier"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveCard(realIdx, 1)}
                          disabled={realIdx === cards.length - 1}
                          className="p-1 rounded-md border border-line bg-warm-white text-deep hover:border-gold disabled:opacity-35"
                          title="Move later"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateCard(realIdx)}
                          className="p-1 rounded-md border border-line bg-warm-white text-deep hover:border-gold"
                          title="Duplicate card"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeCard(realIdx)}
                          className="p-1 rounded-md text-red-500 hover:text-red-700 hover:bg-red-50 ml-0.5"
                          title="Delete card"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Portrait Card Live Preview + Badge/Category Fields */}
                    <div className="flex items-start gap-3">
                      <div className="relative w-20 h-28 rounded-xl overflow-hidden border border-line shadow-sm shrink-0 bg-[#EDE7DD]">
                        <img
                          src={card.imageUrl}
                          alt={card.badge}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/20" />
                        <span className="absolute top-1.5 left-1.5 right-1.5 text-[6px] uppercase tracking-wider font-semibold text-white bg-black/50 px-1.5 py-0.5 rounded-full truncate">
                          {card.badge}
                        </span>
                        <span className="absolute bottom-1.5 right-1.5 text-[6.5px] uppercase font-bold text-white bg-black/60 px-1.5 py-0.5 rounded-full">
                          {card.ctaText || "Explore"} ↗
                        </span>
                      </div>

                      <div className="flex-1 min-w-0 space-y-2 text-xs font-body">
                        <div>
                          <label className="text-[10px] uppercase text-muted font-semibold block">
                            Top Pill Label (on photo)
                          </label>
                          <input
                            type="text"
                            value={card.badge}
                            onChange={(e) => updateCard(realIdx, { badge: e.target.value })}
                            placeholder="e.g. Weddings & Nuptials"
                            className="w-full px-2.5 py-1 rounded-lg border border-line bg-warm-white text-xs font-semibold text-deep outline-none focus:border-gold"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] uppercase text-muted font-semibold block">
                            Filter Tab Category
                          </label>
                          <select
                            value={card.categoryGroup}
                            onChange={(e) =>
                              updateCard(realIdx, { categoryGroup: e.target.value })
                            }
                            className="w-full px-2.5 py-1 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                          >
                            {groupTabs.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Picture Controls + Button Text + Destination Link */}
                    <div className="space-y-2 text-xs font-body">
                      <div>
                        <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                          Card Picture (Upload or URL)
                        </label>
                        <PhotoUploadControl
                          value={card.imageUrl}
                          onChange={(newUrl) => updateCard(realIdx, { imageUrl: newUrl })}
                        />
                        {portfolioPhotos.length > 0 && (
                          <div className="mt-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPickerCardIdx(pickerCardIdx === realIdx ? null : realIdx)
                              }
                              className="text-[11px] font-semibold text-gold hover:underline inline-flex items-center gap-1"
                            >
                              <ImageIcon className="w-3 h-3" />
                              <span>
                                {pickerCardIdx === realIdx
                                  ? "Hide Portfolio Photo Picker"
                                  : "Choose from Portfolio Photos"}
                              </span>
                            </button>
                            {pickerCardIdx === realIdx && (
                              <div className="mt-2 p-2 rounded-xl border border-line bg-warm-white max-h-40 overflow-y-auto grid grid-cols-4 gap-1.5">
                                {portfolioPhotos.map((p) => {
                                  const usedElsewhere = cards.some(
                                    (c, cIdx) => cIdx !== realIdx && c.imageUrl === p.src
                                  );
                                  return (
                                    <button
                                      key={p.id}
                                      type="button"
                                      onClick={() => {
                                        updateCard(realIdx, { imageUrl: p.src });
                                        setPickerCardIdx(null);
                                      }}
                                      className={`relative aspect-square rounded-lg overflow-hidden border ${
                                        card.imageUrl === p.src
                                          ? "border-gold ring-2 ring-gold"
                                          : usedElsewhere
                                          ? "border-amber-300 opacity-50"
                                          : "border-line hover:border-gold"
                                      }`}
                                      title={
                                        usedElsewhere
                                          ? "Already used in another collection card"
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

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-line/50">
                        <div>
                          <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                            Button Text
                          </label>
                          <input
                            type="text"
                            value={card.ctaText || "Explore"}
                            onChange={(e) => updateCard(realIdx, { ctaText: e.target.value })}
                            placeholder="Explore"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] uppercase text-muted font-semibold inline-flex items-center gap-1">
                              <Compass className="w-3 h-3 text-gold" />
                              <span>Destination Route</span>
                            </label>
                            {currentHref && (
                              <a
                                href={currentHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] font-semibold text-gold hover:underline inline-flex items-center gap-0.5"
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
                                updateCard(realIdx, { href: val });
                              }
                            }}
                            className="w-full px-2 py-1.5 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold mb-1.5"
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
                            onChange={(e) => updateCard(realIdx, { href: e.target.value })}
                            placeholder="/sessions/... or /portfolio?category=..."
                            className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-warm-white text-xs font-mono text-deep outline-none focus:border-gold"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
