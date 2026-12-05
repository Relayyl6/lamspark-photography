import { neon } from "@neondatabase/serverless";
import { SESSION_TYPES, PACKAGES, SessionTypeMeta } from "@/lib/catalog/seed";
import { getServerStudioConfig } from "@/lib/studio-config-server";
import type { SessionTypeSlug, PackageItem } from "@/lib/types";

export async function getLiveSessionTypes(): Promise<Record<SessionTypeSlug, SessionTypeMeta>> {
  try {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return SESSION_TYPES;

    const sql = neon(dbUrl);
    const [overrides, cfg] = await Promise.all([
      sql.query(`SELECT * FROM session_override`).catch(() => []),
      getServerStudioConfig(sql),
    ]);
    const map = new Map(overrides.map((o: any) => [o.slug, o]));

    const result: any = {};
    for (const [key, st] of Object.entries(SESSION_TYPES)) {
      const ov: any = map.get(st.slug);
      let tierLowestPrice: number | null = null;
      if (st.slug === "family" && cfg.family?.packages?.length > 0) {
        tierLowestPrice = Math.min(...cfg.family.packages.map((p) => p.priceTierA));
      } else if (Array.isArray(ov?.package_tiers) && ov.package_tiers.length > 0) {
        const tierPrices = ov.package_tiers
          .map((t: any) => (t.promoPrice ? Number(t.promoPrice) : Number(t.price)))
          .filter((p: number) => !isNaN(p) && p > 0);
        if (tierPrices.length > 0) {
          tierLowestPrice = Math.min(...tierPrices);
        }
      }

      const effectiveFrom = tierLowestPrice ?? ov?.price_override ?? st.fromPrice;

      result[key] = {
        ...st,
        heroImage: ov?.cover_image_url || st.heroImage,
        fromPrice: effectiveFrom,
        promoPrice: ov?.promo_price ?? null,
        depositPercent: cfg.depositPercent || 70,
        defaultDepositPercent: cfg.depositPercent || 70,
        standardDeliveryDays: ov?.delivery_days || st.standardDeliveryDays,
      };
    }
    return result as Record<SessionTypeSlug, SessionTypeMeta>;
  } catch {
    return SESSION_TYPES;
  }
}

export async function getLivePackages(sessionSlug?: string): Promise<PackageItem[]> {
  try {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      return sessionSlug ? PACKAGES.filter((p) => p.sessionType === sessionSlug) : PACKAGES;
    }

    const sql = neon(dbUrl);
    const [rows, cfg] = await Promise.all([
      sessionSlug
        ? sql.query(`SELECT slug, package_tiers FROM session_override WHERE slug = $1`, [sessionSlug]).catch(() => [])
        : sql.query(`SELECT slug, package_tiers FROM session_override`).catch(() => []),
      getServerStudioConfig(sql),
    ]);

    const overrideBySlug = new Map<string, PackageItem[]>();
    for (const row of rows) {
      if (Array.isArray(row.package_tiers) && row.package_tiers.length > 0) {
        overrideBySlug.set(
          row.slug,
          row.package_tiers.map((t: any) => ({
            id: t.id || `${row.slug}-${t.name.toLowerCase().replace(/\s+/g, "-")}`,
            sessionType: row.slug as SessionTypeSlug,
            name: t.name,
            price: t.promoPrice ? t.promoPrice : t.price,
            badge: t.badge || undefined,
            sort: t.sort || 1,
            deliveryDaysText: t.deliveryDaysText || "7 to 10 working days",
            inclusions: Array.isArray(t.inclusions) ? t.inclusions : [],
          }))
        );
      }
    }

    // Build dynamic Family packages from studio_config unless specifically overridden otherwise
    const familyConfigPackages: PackageItem[] = cfg.family.packages.map((fp, idx) => ({
      id: fp.id,
      sessionType: "family",
      name: fp.name,
      price: fp.priceTierA,
      badge: fp.badge || undefined,
      sort: idx + 1,
      deliveryDaysText: "7 to 10 working days",
      inclusions: fp.inclusions,
    }));

    if (sessionSlug) {
      if (sessionSlug === "family") return familyConfigPackages;
      return overrideBySlug.get(sessionSlug) || PACKAGES.filter((p) => p.sessionType === sessionSlug);
    }

    let merged = PACKAGES.filter((p) => p.sessionType !== "family").concat(familyConfigPackages);
    for (const [slug, pkgs] of overrideBySlug.entries()) {
      if (slug === "family") continue;
      merged = merged.filter((p) => p.sessionType !== slug).concat(pkgs);
    }
    return merged;
  } catch {
    return sessionSlug ? PACKAGES.filter((p) => p.sessionType === sessionSlug) : PACKAGES;
  }
}
