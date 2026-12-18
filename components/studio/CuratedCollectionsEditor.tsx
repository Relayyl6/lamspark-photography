"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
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
  Sparkles,
  Copy,
  SlidersHorizontal,
  ChevronDown,
  Pencil,
  X,
} from "lucide-react";
import {
  type CuratedCollectionCard,
  type CuratedCollectionsMeta,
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
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [portfolioPhotos, setPortfolioPhotos] = useState<PortfolioPhotoOption[]>(
    initialPortfolioPhotos || []
  );
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [showHeaderSettings, setShowHeaderSettings] = useState(false);
  const [showPortfolioPicker, setShowPortfolioPicker] = useState(false);
  const [activePreviewGroup, setActivePreviewGroup] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [newTabLabel, setNewTabLabel] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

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
      if (loadedSessions.length > 0) {
        setSessions(
          loadedSessions.map((s: any) => ({
            slug: String(s.slug),
            title: String(s.title || s.slug),
          }))
        );
      }

      if (Array.isArray(portfolioRes?.galleries)) {
        const flat: PortfolioPhotoOption[] = [];
        const seen = new Set<string>();
        for (const g of portfolioRes.galleries) {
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
        if (flat.length > 0) {
          setPortfolioPhotos(flat);
        }
      }

      if (contentRes?.content?.curated_collections_meta) {
        setMeta(normalizeCuratedMeta(contentRes.content.curated_collections_meta));
      }

      if (Array.isArray(contentRes?.content?.curated_collections)) {
        setCards(normalizeCuratedCards(contentRes.content.curated_collections));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load Curated Collections from Neon DB.");
    } finally {
      setLoading(false);
    }
  }, []);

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
    if (editingIdx === idx) setEditingIdx(target);
    else if (editingIdx === target) setEditingIdx(idx);
    setDirty(true);
    setSavedBanner(null);
  }

  function addCard() {
    const nonAllGroup =
      activePreviewGroup !== "all"
        ? activePreviewGroup
        : meta.tabs.find((t) => t.id !== "all")?.id || "studio";
    const firstSlug = sessions[0]?.slug || "";
    const newCard: CuratedCollectionCard = {
      id: `curated-${Date.now()}`,
      badge: sessions[0]?.title || "New Collection",
      categoryGroup: nonAllGroup,
      imageUrl: portfolioPhotos[0]?.src || cards[0]?.imageUrl || "",
      href: firstSlug ? `/sessions/${firstSlug}` : "/sessions",
      ctaText: "Explore",
    };
    setCards((prev) => [newCard, ...prev]);
    setEditingIdx(0);
    setShowPortfolioPicker(false);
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
    setEditingIdx(idx + 1);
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
      const cleanedMeta = normalizeCuratedMeta(meta);
      const cleanedCards = cards.map((c, idx) => ({
        id: String(c.id || `curated-${idx}`),
        badge: (c.badge || "Curated Session").trim(),
        categoryGroup: (c.categoryGroup || "studio").trim(),
        imageUrl: (c.imageUrl || "").trim(),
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
      setSavedBanner("Saved Curated Collections & categories to Neon DB.");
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
      label: `Session → ${s.title}`,
    })),
    ...sessions
      .filter((s) => s.slug !== "not-sure")
      .map((s) => ({
        value: `/book?session=${s.slug}`,
        label: `Book → ${s.title}`,
      })),
    { value: "/portfolio", label: "Portfolio Archive (/portfolio)" },
    { value: "/sessions", label: "All Sessions (/sessions)" },
  ];
  const presetValueSet = new Set(presetRoutes.map((p) => p.value));

  const visibleCardsWithIndex = cards
    .map((card, realIdx) => ({ card, realIdx }))
    .filter(({ card }) => activePreviewGroup === "all" || card.categoryGroup === activePreviewGroup);

  const editingCard = editingIdx !== null ? cards[editingIdx] || null : null;

  return (
    <div className="bg-warm-white p-5 sm:p-6 rounded-2xl border border-line shadow-sm space-y-5">
      {/* Compact Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-gold/15 text-deep flex items-center justify-center shrink-0 mt-0.5 border border-gold/30">
            <Grid className="w-4 h-4 text-gold" />
          </div>
          <div>
            <h3 className="font-display text-xl text-deep font-semibold flex items-center gap-2 flex-wrap">
              <span>Curated Collections ({cards.length})</span>
              {dirty && (
                <span className="text-[10px] font-body uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-bold">
                  Unsaved
                </span>
              )}
            </h3>
            <p className="text-xs text-muted font-body mt-0.5">
              Tap any portrait card to edit its photo, badge, category pill, CTA, or destination route.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setShowHeaderSettings((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-body font-medium transition-colors ${
              showHeaderSettings
                ? "bg-deep text-warm-white border-deep"
                : "bg-cream text-deep border-line hover:border-gold"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Header &amp; Pills</span>
            <ChevronDown className={`w-3 h-3 transition-transform ${showHeaderSettings ? "rotate-180" : ""}`} />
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
            <span>{saving ? "Saving..." : savedBanner ? "Saved" : "Save Changes"}</span>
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

      {/* Collapsible Section Header & Filter Pills Drawer (Hidden until toggled) */}
      {showHeaderSettings && !loading && (
        <div className="p-4 rounded-xl border border-line bg-cream/40 space-y-4 animate-in fade-in duration-150">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-body">
            <div>
              <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                Eyebrow
              </label>
              <input
                type="text"
                value={meta.kicker}
                onChange={(e) => updateMeta({ kicker: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                Headline (. splits line)
              </label>
              <input
                type="text"
                value={meta.headline}
                onChange={(e) => updateMeta({ headline: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                Link Text
              </label>
              <input
                type="text"
                value={meta.ctaLabel}
                onChange={(e) => updateMeta({ ctaLabel: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                Link Route
              </label>
              <input
                type="text"
                value={meta.ctaHref}
                onChange={(e) => updateMeta({ ctaHref: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-warm-white text-xs font-mono text-deep outline-none focus:border-gold"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-line/60 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider text-muted font-bold">
                Category Filter Pills
              </span>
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
                  + Add
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {meta.tabs.map((tab, tIdx) => (
                <div
                  key={tab.id}
                  className="flex items-center gap-2 bg-warm-white px-2.5 py-1.5 rounded-lg border border-line"
                >
                  <input
                    type="text"
                    value={tab.label}
                    onChange={(e) => updateTabLabel(tIdx, e.target.value)}
                    className="flex-1 min-w-0 text-xs font-medium text-deep bg-transparent outline-none focus:text-gold"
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
      )}

      {loading ? (
        <div className="p-10 text-center flex items-center justify-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin text-gold" />
          <span className="font-body text-xs text-muted">Loading curated showcase from Neon...</span>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Category Filter Strip */}
          {meta.tabs.length > 0 && (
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
          )}

          {/* Clean Visual Card Grid — Click to Edit */}
          {visibleCardsWithIndex.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-dashed border-line bg-cream/20 space-y-2">
              <p className="font-body text-xs text-muted">
                No cards in this category yet.
              </p>
              <button
                type="button"
                onClick={addCard}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-deep text-warm-white text-xs font-semibold hover:bg-gold hover:text-deep transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Card</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3.5">
              {visibleCardsWithIndex.map(({ card, realIdx }) => (
                <div
                  key={card.id || realIdx}
                  onClick={() => {
                    setEditingIdx(realIdx);
                    setShowPortfolioPicker(false);
                  }}
                  className="group relative rounded-2xl border border-line bg-cream/30 overflow-hidden shadow-xs hover:shadow-md hover:border-gold transition-all cursor-pointer flex flex-col"
                >
                  {/* Visual Card Frame */}
                  <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#EDE7DD]">
                    {card.imageUrl && (
                      <img
                        src={card.imageUrl}
                        alt={card.badge}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/25 pointer-events-none" />

                    {/* Top Badge & Index */}
                    <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1 pointer-events-none">
                      <span className="font-body text-[9px] uppercase tracking-wider text-white font-semibold bg-black/55 backdrop-blur-sm border border-white/20 px-2 py-0.5 rounded-full truncate">
                        {card.badge || "Untagged"}
                      </span>
                      <span className="text-[9px] font-mono font-bold text-white/90 bg-black/50 px-1.5 py-0.5 rounded-full shrink-0">
                        #{realIdx + 1}
                      </span>
                    </div>

                    {/* Bottom CTA + Edit Hint */}
                    <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1">
                      <span className="text-[9px] font-mono text-white/80 truncate">
                        {card.href}
                      </span>
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/90 text-deep text-[9px] font-bold uppercase tracking-wider shadow-xs">
                        <Pencil className="w-2.5 h-2.5" />
                        <span>Edit</span>
                      </span>
                    </div>
                  </div>

                  {/* Minimal Footer Reorder / Delete Bar */}
                  <div
                    className="px-2 py-1.5 bg-warm-white border-t border-line/60 flex items-center justify-between gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveCard(realIdx, -1)}
                        disabled={realIdx === 0}
                        className="p-1 rounded border border-line bg-cream/60 text-deep hover:border-gold disabled:opacity-30"
                        title="Move left"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCard(realIdx, 1)}
                        disabled={realIdx === cards.length - 1}
                        className="p-1 rounded border border-line bg-cream/60 text-deep hover:border-gold disabled:opacity-30"
                        title="Move right"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeCard(realIdx)}
                      className="p-1 rounded text-red-500 hover:bg-red-50"
                      title="Delete card"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Single-Card Inspector Modal (Uncluttered Focused Editing) */}
      {mounted && editingCard && editingIdx !== null && createPortal(
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setEditingIdx(null)}
        >
          <div
            className="bg-warm-white w-full max-w-2xl rounded-2xl border border-line shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-3 bg-cream/40">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono font-bold bg-deep text-warm-white px-2.5 py-0.5 rounded-full">
                  Card #{editingIdx + 1} of {cards.length}
                </span>
                <h4 className="font-display text-lg text-deep font-semibold truncate">
                  {editingCard.badge || "Edit Collection Card"}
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

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-12 gap-5">
              {/* Left Preview */}
              <div className="sm:col-span-4 space-y-2.5">
                <div className="relative aspect-[3/4] rounded-2xl overflow-hidden border border-line bg-[#EDE7DD] shadow-sm">
                  {editingCard.imageUrl && (
                    <img
                      src={editingCard.imageUrl}
                      alt={editingCard.badge}
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/20" />
                  <span className="absolute top-3 left-3 right-3 text-[9px] uppercase tracking-wider font-semibold text-white bg-black/50 backdrop-blur-sm px-2.5 py-1 rounded-full truncate">
                    {editingCard.badge || "Badge Label"}
                  </span>
                  <span className="absolute bottom-3 right-3 text-[10px] uppercase font-bold text-white bg-black/60 backdrop-blur-sm px-3 py-1 rounded-full">
                    {editingCard.ctaText || "Explore"} ↗
                  </span>
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => duplicateCard(editingIdx)}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-cream/60 text-[11px] font-semibold text-deep hover:border-gold"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Duplicate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeCard(editingIdx)}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              {/* Right Focused Inputs */}
              <div className="sm:col-span-8 space-y-3.5 text-xs font-body">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                      Top Pill Badge (on photo)
                    </label>
                    <input
                      type="text"
                      value={editingCard.badge}
                      onChange={(e) => updateCard(editingIdx, { badge: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-line bg-warm-white text-xs font-semibold text-deep outline-none focus:border-gold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                      Category Filter Pill
                    </label>
                    <select
                      value={editingCard.categoryGroup}
                      onChange={(e) =>
                        updateCard(editingIdx, { categoryGroup: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                    >
                      {groupTabs.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                    Picture (Upload or URL)
                  </label>
                  <PhotoUploadControl
                    value={editingCard.imageUrl}
                    onChange={(newUrl) => updateCard(editingIdx, { imageUrl: newUrl })}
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
                            : "Choose from Portfolio Gallery"}
                        </span>
                      </button>
                      {showPortfolioPicker && (
                        <div className="mt-2 p-2.5 rounded-xl border border-line bg-cream/40 max-h-44 overflow-y-auto grid grid-cols-5 gap-1.5">
                          {portfolioPhotos.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                updateCard(editingIdx, { imageUrl: p.src });
                                setShowPortfolioPicker(false);
                              }}
                              className={`relative aspect-square rounded-lg overflow-hidden border ${
                                editingCard.imageUrl === p.src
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

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-line/60">
                  <div>
                    <label className="text-[10px] uppercase text-muted font-semibold block mb-1">
                      Button Label
                    </label>
                    <input
                      type="text"
                      value={editingCard.ctaText || "Explore"}
                      onChange={(e) => updateCard(editingIdx, { ctaText: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] uppercase text-muted font-semibold">
                        Destination Route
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
                      placeholder="/sessions/... or /portfolio?category=..."
                      className="w-full px-3 py-1.5 rounded-xl border border-line bg-warm-white text-xs font-mono text-deep outline-none focus:border-gold"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-line bg-cream/40 flex items-center justify-between gap-3">
              <span className="text-[11px] font-body text-muted">
                Changes update live below; click <strong>Save Changes</strong> to publish to Neon DB.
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
