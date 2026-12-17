import type { SessionTypeMeta } from "./types";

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

export interface CuratedGalleryPhotoInput {
  id: string;
  src: string;
  alt: string;
  caption: string;
  sessionType: string;
  category: string;
  slug: string;
  eventTypeName?: string;
}

export const DEFAULT_CURATED_TABS: CuratedCollectionTab[] = [
  { id: "all", label: "All Collections" },
  { id: "studio", label: "Studio & Family" },
  { id: "maternity", label: "Maternity & Motherhood" },
  { id: "wedding", label: "Weddings & Couples" },
  { id: "event", label: "Events & Milestones" },
  { id: "official", label: "Official & Executive" },
];

export const DEFAULT_CURATED_META: CuratedCollectionsMeta = {
  kicker: "Curated Collections",
  headline: "Unhurried Sessions for. Every Milestone",
  ctaLabel: "View all session types",
  ctaHref: "/sessions",
  tabs: DEFAULT_CURATED_TABS,
};

export function normalizeCuratedMeta(raw?: any): CuratedCollectionsMeta {
  if (!raw || typeof raw !== "object") return DEFAULT_CURATED_META;
  const rawTabs = Array.isArray(raw.tabs)
    ? raw.tabs
        .filter((t: any) => t && typeof t === "object" && (t.id || t.label))
        .map((t: any, idx: number) => ({
          id: String(t.id || `group-${idx}`)
            .trim()
            .toLowerCase()
            .replace(/\s+/g, "-"),
          label: String(t.label || t.id || "Collection").trim(),
        }))
    : [];

  const hasAll = rawTabs.some((t: CuratedCollectionTab) => t.id === "all");
  const mergedTabs =
    rawTabs.length > 0
      ? hasAll
        ? rawTabs
        : [{ id: "all", label: "All Collections" }, ...rawTabs]
      : DEFAULT_CURATED_TABS;

  return {
    kicker: typeof raw.kicker === "string" && raw.kicker.trim() ? raw.kicker : DEFAULT_CURATED_META.kicker,
    headline:
      typeof raw.headline === "string" && raw.headline.trim()
        ? raw.headline
        : DEFAULT_CURATED_META.headline,
    ctaLabel:
      typeof raw.ctaLabel === "string" && raw.ctaLabel.trim()
        ? raw.ctaLabel
        : DEFAULT_CURATED_META.ctaLabel,
    ctaHref:
      typeof raw.ctaHref === "string" && raw.ctaHref.trim()
        ? raw.ctaHref
        : DEFAULT_CURATED_META.ctaHref,
    tabs: mergedTabs,
  };
}

export function normalizeCuratedCards(raw: any): CuratedCollectionCard[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter((c): c is Record<string, any> => Boolean(c && typeof c === "object"))
    .map((c, idx) => ({
      id: String(c.id || `curated-${idx}`),
      badge: String(c.badge || "Curated Session").trim(),
      categoryGroup: String(c.categoryGroup || "studio")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-"),
      imageUrl: String(c.imageUrl || "/images/client/weddings_1.webp").trim(),
      href: String(c.href || "/sessions").trim(),
      ctaText: typeof c.ctaText === "string" && c.ctaText.trim() ? c.ctaText.trim() : "Explore",
    }));
}

export function mapSessionSlugToGroup(
  slug: string,
  sessionCat?: string
): "studio" | "maternity" | "wedding" | "event" | "official" {
  const s = (slug || "").toLowerCase();
  if (s.includes("maternity") || s.includes("motherhood") || s.includes("newborn")) {
    return "maternity";
  }
  if (s.includes("wedding") || s.includes("couple")) {
    return "wedding";
  }
  if (s.includes("event") || s.includes("cultural") || s.includes("milestone") || s.includes("memorial")) {
    return "event";
  }
  if (
    s.includes("official") ||
    s.includes("individual") ||
    s.includes("commercial") ||
    s.includes("woodhall") ||
    s.includes("corporate")
  ) {
    return "official";
  }
  if (sessionCat === "events") return "event";
  if (sessionCat === "portraits") return "official";
  return "studio";
}

function getBadgeForGroup(
  group: "studio" | "maternity" | "wedding" | "event" | "official",
  explicitTitle?: string
): string {
  if (
    explicitTitle &&
    explicitTitle.length <= 28 &&
    !explicitTitle.toLowerCase().includes("archive") &&
    !explicitTitle.toLowerCase().includes("files to send")
  ) {
    return explicitTitle;
  }
  switch (group) {
    case "maternity":
      return "Maternity & Motherhood";
    case "wedding":
      return "Weddings & Nuptials";
    case "event":
      return "Event Coverage";
    case "official":
      return "Official & Executive";
    case "studio":
    default:
      return "Studio & Family";
  }
}

export function deriveDefaultCuratedCards(
  sessions: SessionTypeMeta[],
  galleryPhotos: CuratedGalleryPhotoInput[] = []
): CuratedCollectionCard[] {
  const seenImages = new Set<string>();
  const countPerGroup: Record<string, number> = {
    studio: 0,
    maternity: 0,
    wedding: 0,
    event: 0,
    official: 0,
  };
  const cards: CuratedCollectionCard[] = [];

  for (const st of sessions || []) {
    if (!st.heroImage || st.slug === "not-sure") continue;
    if (seenImages.has(st.heroImage)) continue;
    const group = mapSessionSlugToGroup(st.slug, st.category);
    if (countPerGroup[group] >= 3) continue;

    seenImages.add(st.heroImage);
    countPerGroup[group]++;
    cards.push({
      id: `session-${st.slug}`,
      badge: getBadgeForGroup(group, st.title),
      categoryGroup: group,
      imageUrl: st.heroImage,
      href: `/sessions/${st.slug}`,
      ctaText: "Explore",
    });
  }

  for (const gp of galleryPhotos || []) {
    if (!gp.src || seenImages.has(gp.src)) continue;
    const group = mapSessionSlugToGroup(gp.sessionType || gp.slug);
    if (countPerGroup[group] >= 3) continue;

    seenImages.add(gp.src);
    countPerGroup[group]++;
    cards.push({
      id: `gal-${gp.id}`,
      badge: getBadgeForGroup(group, gp.eventTypeName || gp.category),
      categoryGroup: group,
      imageUrl: gp.src,
      href: `/portfolio?category=${encodeURIComponent(gp.slug || "studio")}`,
      ctaText: "Explore",
    });
  }

  return cards;
}
