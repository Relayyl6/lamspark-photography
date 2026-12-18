import React from "react";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/metadata";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { HeroOverhaulSection } from "@/components/HeroOverhaulSection";
import { CuratedCollectionsSection } from "@/components/CuratedCollectionsSection";
import {
  EditorialTestimonialSection,
  type TrustStatItem,
} from "@/components/EditorialTestimonialSection";
import { LiveCalendarSection } from "@/components/LiveCalendarSection";
import type { EditorialTestimonial } from "@/lib/testimonials-data";
import { neon } from "@neondatabase/serverless";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

export const metadata: Metadata = buildPageMetadata({
  title: "LamSparks Photography | Bespoke Portrait & Event Photography in Abuja",
  absoluteTitle: true,
  description:
    "Bespoke portrait & event photography in Abuja, Nigeria by Osemene. Explore Toddler, Maternity, Newborn, Family, Executive & Wedding collections, view live calendar slots, and reserve your shoot online.",
  path: "/",
  image: "/og/home.jpg",
  imageAlt: "LamSparks Photography · Bespoke Portrait & Event Photography in Abuja, Nigeria",
});

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

function parseSettingJson(val: any) {
  if (typeof val === "string" && (val.startsWith("{") || val.startsWith("["))) {
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }
  return val;
}

async function getHomeData() {
  try {
    const keys = [
      "hero_wheel_cards",
      "hero_kicker",
      "hero_headline",
      "hero_subtitle",
      "curated_collections",
      "curated_collections_meta",
      "about_stats",
      "site_testimonials",
    ];
    const [settingsRows, siteContentRows] = await Promise.all([
      sql
        .query(`SELECT key, value FROM settings WHERE key = ANY($1::text[])`, [keys])
        .catch(() => []),
      sql
        .query(`SELECT key, value FROM site_content WHERE key = ANY($1::text[])`, [keys])
        .catch(() => []),
    ]);

    const map: Record<string, any> = {};
    for (const r of [...siteContentRows, ...settingsRows]) {
      if (r && r.key) {
        map[r.key] = parseSettingJson(r.value);
      }
    }

    const aboutStats: TrustStatItem[] | undefined =
      Array.isArray(map.about_stats) && map.about_stats.length > 0
        ? map.about_stats
        : undefined;

    const testimonials: EditorialTestimonial[] | undefined =
      Array.isArray(map.site_testimonials) && map.site_testimonials.length > 0
        ? map.site_testimonials
        : undefined;

    return {
      hero: {
        cards: Array.isArray(map.hero_wheel_cards) ? map.hero_wheel_cards : null,
        copy: {
          kicker: typeof map.hero_kicker === "string" ? map.hero_kicker : "",
          headline: typeof map.hero_headline === "string" ? map.hero_headline : "",
          subtitle: typeof map.hero_subtitle === "string" ? map.hero_subtitle : "",
        },
      },
      aboutStats,
      testimonials,
      curatedCards: Array.isArray(map.curated_collections) ? map.curated_collections : null,
      curatedMeta:
        map.curated_collections_meta && typeof map.curated_collections_meta === "object"
          ? map.curated_collections_meta
          : null,
    };
  } catch (e) {
    console.error("[getHomeData error]", e);
    return {
      hero: { cards: null, copy: null },
      aboutStats: undefined,
      testimonials: undefined,
      curatedCards: null,
      curatedMeta: null,
    };
  }
}

export default async function HomePage() {
  const homeData = await getHomeData();

  const heroCardsToPreload = homeData.hero.cards || [];

  return (
    <>
      {/* High-Priority HTML Preload Scanner Links (Instantly Fetches Hero Cards Before React Hydration) */}
      {heroCardsToPreload
        .filter((c: any) => Boolean(c?.image))
        .map((c: any, idx: number) => (
          <link
            key={`preload-${c.id || idx}-${c.image}`}
            rel="preload"
            as="image"
            href={c.image}
            type="image/webp"
            fetchPriority="high"
          />
        ))}

      {/* Editorial Navigation */}
      <Nav />

      <main className="flex-1 relative z-10">
        {/* Overhauled Editorial 3D Arched Panorama Hero with Integrated 3D Nikon Camera */}
        <HeroOverhaulSection
          initialCards={homeData.hero.cards}
          initialCopy={homeData.hero.copy}
        />

        {/* Live Studio Calendar: Free or Booked, At a Glance (Fetched from Neon DB) */}
        <LiveCalendarSection />

        {/* Unboxed Full-Width Curated Collections strictly from Neon DB */}
        <CuratedCollectionsSection
          initialCards={homeData.curatedCards}
          initialMeta={homeData.curatedMeta}
        />

        {/* Full-Screen-Width Editorial Testimonial Carousel with Synced Studio Trust Box */}
        <EditorialTestimonialSection
          initialStats={homeData.aboutStats}
          initialTestimonials={homeData.testimonials}
        />
      </main>

      {/* Deep Organic Editorial Footer */}
      <Footer />
    </>
  );
}
