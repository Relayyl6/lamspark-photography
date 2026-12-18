export type CuratedGroupId = string;

export interface CuratedCollectionTab {
  id: CuratedGroupId;
  label: string;
}

export interface CuratedCollectionCard {
  id: string;
  badge: string;
  categoryGroup: CuratedGroupId;
  imageUrl: string;
  href: string;
  ctaText?: string;
}

export interface CuratedCollectionsMeta {
  kicker: string;
  headline: string;
  ctaLabel: string;
  ctaHref: string;
  tabs: CuratedCollectionTab[];
}

export function normalizeCuratedMeta(raw?: any): CuratedCollectionsMeta {
  if (!raw || typeof raw !== "object") {
    return { kicker: "", headline: "", ctaLabel: "", ctaHref: "/sessions", tabs: [] };
  }
  const tabs = Array.isArray(raw.tabs)
    ? raw.tabs
        .filter((t: any) => t && typeof t === "object" && (t.id || t.label))
        .map((t: any, idx: number) => ({
          id: String(t.id || `group-${idx}`)
            .trim()
            .toLowerCase()
            .replace(/\s+/g, "-"),
          label: String(t.label || t.id || "").trim(),
        }))
    : [];

  return {
    kicker: typeof raw.kicker === "string" ? raw.kicker : "",
    headline: typeof raw.headline === "string" ? raw.headline : "",
    ctaLabel: typeof raw.ctaLabel === "string" ? raw.ctaLabel : "",
    ctaHref: typeof raw.ctaHref === "string" && raw.ctaHref.trim() ? raw.ctaHref : "/sessions",
    tabs,
  };
}

export function normalizeCuratedCards(raw: any): CuratedCollectionCard[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, any> => Boolean(c && typeof c === "object"))
    .map((c, idx) => ({
      id: String(c.id || `curated-${idx}`),
      badge: String(c.badge || "").trim(),
      categoryGroup: String(c.categoryGroup || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-"),
      imageUrl: String(c.imageUrl || "").trim(),
      href: String(c.href || "/sessions").trim(),
      ctaText: typeof c.ctaText === "string" ? c.ctaText.trim() : "",
    }));
}
