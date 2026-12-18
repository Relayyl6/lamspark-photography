"use client";

import React, { useState, useEffect, useCallback } from "react";
import { HeroWheelEditor } from "./HeroWheelEditor";
import { CuratedCollectionsEditor } from "./CuratedCollectionsEditor";
import { ContactGalleryEditor } from "./ContactGalleryEditor";
import {
  FileText,
  Save,
  Check,
  Loader2,
  Quote,
  Plus,
  Trash2,
  Layers,
  Grid,
  RefreshCw,
  Camera,
} from "lucide-react";

interface ContentField {
  key: string;
  label: string;
  section: string;
  description: string;
  isTextarea?: boolean;
}

const CONTENT_SCHEMA: ContentField[] = [
  {
    key: "hero_kicker",
    label: "Hero Eyebrow Kicker",
    section: "Homepage Hero",
    description: "Red accent banner text above master headline",
  },
  {
    key: "hero_headline",
    label: "Master Display Headline",
    section: "Homepage Hero",
    description: "Main bold title on homepage (use period to split lines)",
  },
  {
    key: "hero_subtitle",
    label: "Hero Subtitle Description",
    section: "Homepage Hero",
    description: "Short introductory editorial statement under title",
    isTextarea: true,
  },
  {
    key: "studio_hours",
    label: "Concierge Working Hours",
    section: "Contact & Service Area",
    description: "Operating schedule (West Africa Time, WAT = UTC+1)",
  },
  {
    key: "studio_address",
    label: "Service Coverage Area",
    section: "Contact & Service Area",
    description: "Operating region for shoots and sessions",
  },
  {
    key: "concierge_phone_primary",
    label: "Concierge Primary Phone",
    section: "Direct Communication",
    description: "Primary telephone line",
  },
  {
    key: "concierge_phone_secondary",
    label: "Concierge Secondary Phone",
    section: "Direct Communication",
    description: "Secondary studio direct line",
  },
  {
    key: "concierge_whatsapp",
    label: "WhatsApp Direct Number (E.164)",
    section: "Direct Communication",
    description: "Number formatted without + for WhatsApp wa.me links",
  },
  {
    key: "concierge_email",
    label: "Concierge Email Address",
    section: "Direct Communication",
    description: "Official studio inquiry email",
  },
];

type SubTab = "general" | "wheel" | "collections" | "contact" | "testimonials";

export function SiteContentEditor() {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>("general");
  const [contentValues, setContentValues] = useState<Record<string, any>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [savingKeys, setSavingKeys] = useState<Record<string, boolean>>({});
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});

  // Dynamic Array Collections
  const [wheelCards, setWheelCards] = useState<any[]>([]);
  const [testimonials, setTestimonials] = useState<any[]>([]);
  const [pendingReviews, setPendingReviews] = useState<any[]>([]);
  const [portfolioPhotos, setPortfolioPhotos] = useState<Array<{ id: string; src: string; caption?: string; category?: string }>>([]);

  const [loadError, setLoadError] = useState<string | null>(null);

  const loadContent = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(`/api/admin/content?_t=${Date.now()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status} loading content`);
      }
      const data = await res.json();
      if (data.content) {
        setContentValues(data.content);
        if (Array.isArray(data.content.hero_wheel_cards)) setWheelCards(data.content.hero_wheel_cards);
        if (Array.isArray(data.content.site_testimonials)) setTestimonials(data.content.site_testimonials);
      }
    } catch (err: any) {
      console.error("Failed to load content:", err);
      setLoadError(
        err?.name === "AbortError"
          ? "Request timed out loading content from Neon. Click Retry below."
          : err?.message || "Failed to load site content."
      );
    } finally {
      clearTimeout(timeout);
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContent();

    fetch("/api/admin/testimonials")
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.reviews)) {
          setPendingReviews(d.reviews);
        }
      })
      .catch(() => {});

    fetch("/api/portfolio")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.galleries)) {
          const flat: Array<{ id: string; src: string; caption?: string; category?: string }> = [];
          const seen = new Set<string>();
          for (const g of d.galleries) {
            for (const item of g.items || []) {
              if (item?.src && !seen.has(item.src)) {
                seen.add(item.src);
                flat.push({ id: item.id, src: item.src, caption: item.caption, category: g.title });
              }
            }
          }
          setPortfolioPhotos(flat);
        }
      })
      .catch(() => {});
  }, [loadContent]);

  async function saveItem(key: string, value: any) {
    setSavingKeys((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await fetch("/api/admin/content", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value }),
      });
      const data = await res.json();
      if (data.success) {
        setSavedKeys((prev) => ({ ...prev, [key]: true }));
        setTimeout(() => {
          setSavedKeys((prev) => ({ ...prev, [key]: false }));
        }, 2500);
      }
    } catch (err) {
      console.error(`Failed to save ${key}:`, err);
    } finally {
      setSavingKeys((prev) => ({ ...prev, [key]: false }));
    }
  }

  const sections = Array.from(new Set(CONTENT_SCHEMA.map((f) => f.section)));

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div>
        <span className="font-body text-xs uppercase tracking-label text-gold font-semibold block mb-1">
          Website CMS · Neon PostgreSQL
        </span>
        <h1 className="font-display text-3xl sm:text-4xl text-deep font-normal">
          Site Content &amp; Copy Single Source of Truth
        </h1>
        <p className="font-body text-xs sm:text-sm text-brown/80 mt-1">
          Everything written here persists to Neon DB and directly controls the public website. Zero hardcoded mock data.
        </p>
      </div>

      {/* Subtabs Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-line text-xs font-body font-semibold">
        {[
          { id: "general", label: "General Copy & Info", icon: FileText },
          { id: "wheel", label: "Hero 3D Wheel", icon: Layers },
          { id: "collections", label: "Curated Collections", icon: Grid },
          { id: "contact", label: "Contact Photos", icon: Camera },
          { id: "testimonials", label: "Testimonials & Reviews", icon: Quote },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id as SubTab)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl whitespace-nowrap transition-all ${
                isActive
                  ? "bg-deep text-warm-white shadow-sm"
                  : "bg-warm-white text-deep/70 hover:bg-cream hover:text-deep border border-line/60"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loadError ? (
        <div className="p-8 rounded-2xl bg-rose-50 border border-rose-200 text-center space-y-3">
          <p className="font-body text-xs font-semibold text-rose-800">{loadError}</p>
          <button
            type="button"
            onClick={loadContent}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-deep text-warm-white text-xs font-semibold hover:bg-gold hover:text-deep transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Loading Content</span>
          </button>
        </div>
      ) : isLoading ? (
        <div className="p-12 text-center flex items-center justify-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin text-gold" />
          <span className="font-body text-xs text-muted">Loading live content blobs from Neon...</span>
        </div>
      ) : (
        <div>
          {/* TAB 1: General Copy */}
          {activeSubTab === "general" && (
            <div className="space-y-8">
              {sections.map((sec) => (
                <div
                  key={sec}
                  className="bg-warm-white p-5 sm:p-7 rounded-2xl border border-line shadow-sm space-y-5"
                >
                  <div className="border-b border-line pb-3">
                    <h3 className="font-display text-xl text-deep font-semibold">
                      {sec}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {CONTENT_SCHEMA.filter((f) => f.section === sec).map((field) => {
                      const isSaving = savingKeys[field.key];
                      const isSaved = savedKeys[field.key];
                      const currentVal = contentValues[field.key] ?? "";

                      return (
                        <div
                          key={field.key}
                          className={field.isTextarea ? "md:col-span-2 space-y-2" : "space-y-2"}
                        >
                          <div className="flex items-center justify-between">
                            <label className="block text-xs font-semibold text-deep uppercase tracking-wider">
                              {field.label}
                            </label>
                            <span className="text-[10px] font-mono text-muted">
                              key: {field.key}
                            </span>
                          </div>

                          <p className="text-[11px] text-muted font-body">
                            {field.description}
                          </p>

                          <div className="flex gap-2">
                            {field.isTextarea ? (
                              <textarea
                                rows={3}
                                value={currentVal}
                                onChange={(e) =>
                                  setContentValues((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.value,
                                  }))
                                }
                                className="flex-1 px-3.5 py-2.5 rounded-xl border border-line bg-cream/40 text-xs font-body text-deep focus:outline-none focus:border-gold"
                              />
                            ) : (
                              <input
                                type="text"
                                value={currentVal}
                                onChange={(e) =>
                                  setContentValues((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.value,
                                  }))
                                }
                                className="flex-1 px-3.5 py-2 rounded-xl border border-line bg-cream/40 text-xs font-body text-deep focus:outline-none focus:border-gold"
                              />
                            )}

                            <button
                              type="button"
                              onClick={() => saveItem(field.key, contentValues[field.key] ?? "")}
                              disabled={isSaving}
                              className={`px-4 py-2 rounded-xl text-xs font-body font-semibold transition-all shrink-0 flex items-center gap-1.5 ${
                                isSaved
                                  ? "bg-emerald-600 text-white"
                                  : "bg-deep text-warm-white hover:bg-gold hover:text-deep"
                              }`}
                            >
                              {isSaving ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : isSaved ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Save className="w-3.5 h-3.5" />
                              )}
                              <span>{isSaved ? "Saved" : "Save"}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 2: Hero 3D Wheel Cards */}
          {activeSubTab === "wheel" && (
            <HeroWheelEditor
              initialCards={wheelCards}
              initialPortfolioPhotos={portfolioPhotos}
              onSaved={(updatedCards) => setWheelCards(updatedCards)}
            />
          )}

          {/* TAB 2B: Curated Collections CRUD */}
          {activeSubTab === "collections" && (
            <CuratedCollectionsEditor
              initialCards={Array.isArray(contentValues.curated_collections) ? contentValues.curated_collections : null}
              initialMeta={contentValues.curated_collections_meta || null}
              initialPortfolioPhotos={portfolioPhotos}
              onSaved={(updatedCards, updatedMeta) =>
                setContentValues((prev) => ({
                  ...prev,
                  curated_collections: updatedCards,
                  curated_collections_meta: updatedMeta,
                }))
              }
            />
          )}

          {/* TAB 2C: Contact Screen Photos */}
          {activeSubTab === "contact" && (
            <ContactGalleryEditor
              initialFrames={
                Array.isArray(contentValues.contact_showcase_photos)
                  ? contentValues.contact_showcase_photos
                  : undefined
              }
              initialPortfolioPhotos={portfolioPhotos}
              onSaved={(updatedFrames) =>
                setContentValues((prev) => ({
                  ...prev,
                  contact_showcase_photos: updatedFrames,
                }))
              }
            />
          )}

          {/* TAB 3: Testimonials */}
          {activeSubTab === "testimonials" && (
            <div className="bg-warm-white p-5 sm:p-7 rounded-2xl border border-line shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
                <div>
                  <h3 className="font-display text-xl text-deep font-semibold">
                    Client Testimonials &amp; Love Notes ({testimonials.length})
                  </h3>
                  <p className="text-xs text-muted font-body mt-0.5">
                    Live feedback displayed across Homepage and the /love-notes showcase.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const newT = {
                        id: `test-${Date.now()}`,
                        index: String(testimonials.length + 1).padStart(2, "0"),
                        clientName: "New Client",
                        roleOrLocation: "Abuja, Nigeria",
                        headline: "Pure Artistry & Dignity",
                        quote: "Our session was calm, unhurried, and deeply meaningful.",
                        avatarUrl: "/images/client/events_2.jpg",
                        active: true,
                      };
                      setTestimonials([...testimonials, newT]);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cream border border-line text-xs font-body font-semibold text-deep hover:bg-gold/20"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Testimonial</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => saveItem("site_testimonials", testimonials)}
                    disabled={savingKeys["site_testimonials"]}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-deep text-warm-white text-xs font-body font-semibold hover:bg-gold hover:text-deep"
                  >
                    {savingKeys["site_testimonials"] ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : savedKeys["site_testimonials"] ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>{savedKeys["site_testimonials"] ? "Saved to DB" : "Save All Testimonials"}</span>
                  </button>
                </div>
              </div>

              {/* Pending / Submitted Client Reviews Moderation Queue */}
              {pendingReviews.length > 0 && (
                <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/60 border border-amber-300/70 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-display text-base text-deep font-semibold">
                      Submitted Client Reviews ({pendingReviews.filter((r) => !r.active).length} Pending Approval)
                    </h4>
                    <span className="text-[11px] text-muted">
                      Edit grammar/wording below before approving to publish on homepage Testimonials.
                    </span>
                  </div>
                  <div className="space-y-3">
                    {pendingReviews.map((rev, rIdx) => (
                      <div key={rev.id} className="p-3.5 rounded-xl bg-warm-white border border-line space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full font-bold ${
                            rev.active ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
                          }`}>
                            {rev.active ? "Approved & Published" : "Pending Review"}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await fetch("/api/admin/testimonials", {
                                  method: "PUT",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    id: rev.id,
                                    firstName: rev.first_name,
                                    sessionType: rev.session_type,
                                    context: rev.context,
                                    quote: rev.quote,
                                    active: true,
                                  }),
                                });
                                const d = await res.json();
                                if (d.success) {
                                  setPendingReviews((prev) => prev.map((x) => (x.id === rev.id ? { ...x, active: true } : x)));
                                  const refreshed = await fetch("/api/admin/content").then((r) => r.json());
                                  if (Array.isArray(refreshed.content?.site_testimonials)) {
                                    setTestimonials(refreshed.content.site_testimonials);
                                  }
                                }
                              }}
                              className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-[11px]"
                            >
                              {rev.active ? "Save Changes" : "Approve & Publish"}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await fetch(`/api/admin/testimonials?id=${encodeURIComponent(rev.id)}`, { method: "DELETE" });
                                setPendingReviews((prev) => prev.filter((x) => x.id !== rev.id));
                              }}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                              title="Delete review"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={rev.first_name || ""}
                            onChange={(e) => {
                              const next = [...pendingReviews];
                              next[rIdx] = { ...next[rIdx], first_name: e.target.value };
                              setPendingReviews(next);
                            }}
                            placeholder="Client Name"
                            className="px-2.5 py-1.5 rounded-lg border border-line bg-white font-semibold"
                          />
                          <input
                            type="text"
                            value={rev.session_type || ""}
                            onChange={(e) => {
                              const next = [...pendingReviews];
                              next[rIdx] = { ...next[rIdx], session_type: e.target.value };
                              setPendingReviews(next);
                            }}
                            placeholder="Review Title / Headline"
                            className="px-2.5 py-1.5 rounded-lg border border-line bg-white"
                          />
                          <input
                            type="text"
                            value={rev.context || ""}
                            onChange={(e) => {
                              const next = [...pendingReviews];
                              next[rIdx] = { ...next[rIdx], context: e.target.value };
                              setPendingReviews(next);
                            }}
                            placeholder="Session / Location"
                            className="px-2.5 py-1.5 rounded-lg border border-line bg-white"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={rev.quote || ""}
                          onChange={(e) => {
                            const next = [...pendingReviews];
                            next[rIdx] = { ...next[rIdx], quote: e.target.value };
                            setPendingReviews(next);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-serif italic"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-4">
                {testimonials.map((t, idx) => (
                  <div
                    key={t.id || idx}
                    className="p-5 rounded-xl border border-line bg-cream/30 space-y-4 relative"
                  >
                    <button
                      type="button"
                      onClick={() => setTestimonials(testimonials.filter((_, i) => i !== idx))}
                      className="absolute top-4 right-4 text-red-500 hover:text-red-700 p-1 rounded-md hover:bg-red-50"
                      title="Remove review"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[10px] uppercase text-muted font-semibold block">Client Name</label>
                        <input
                          type="text"
                          value={t.clientName}
                          onChange={(e) => {
                            const updated = [...testimonials];
                            updated[idx].clientName = e.target.value;
                            setTestimonials(updated);
                          }}
                          className="w-full px-3 py-1.5 rounded-lg border border-line bg-warm-white text-xs font-semibold text-deep outline-none focus:border-gold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] uppercase text-muted font-semibold block">Role / Location</label>
                        <input
                          type="text"
                          value={t.roleOrLocation}
                          onChange={(e) => {
                            const updated = [...testimonials];
                            updated[idx].roleOrLocation = e.target.value;
                            setTestimonials(updated);
                          }}
                          className="w-full px-3 py-1.5 rounded-lg border border-line bg-warm-white text-xs text-deep outline-none focus:border-gold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] uppercase text-muted font-semibold block">Headline</label>
                        <input
                          type="text"
                          value={t.headline}
                          onChange={(e) => {
                            const updated = [...testimonials];
                            updated[idx].headline = e.target.value;
                            setTestimonials(updated);
                          }}
                          className="w-full px-3 py-1.5 rounded-lg border border-line bg-warm-white text-xs font-semibold text-gold outline-none focus:border-gold"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] uppercase text-muted font-semibold block">Quote Body</label>
                      <textarea
                        rows={2}
                        value={t.quote}
                        onChange={(e) => {
                          const updated = [...testimonials];
                          updated[idx].quote = e.target.value;
                          setTestimonials(updated);
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-line bg-warm-white text-xs font-serif italic text-deep outline-none focus:border-gold"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
