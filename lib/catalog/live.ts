import { neon } from "@neondatabase/serverless";
import { getServerStudioConfig } from "@/lib/studio-config-server";
import type { SessionTypeSlug, PackageItem, SessionTypeMeta, AddOnItem } from "@/lib/types";

/**
 * Reads all active session types strictly from Neon Postgres (`session_override` + `settings.studio_config`).
 * Zero hardcoded seed fallbacks.
 */
export async function getLiveSessionTypes(options?: {
  includeInactive?: boolean;
}): Promise<Record<SessionTypeSlug, SessionTypeMeta>> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("DATABASE_URL is not configured.");

  const sql = neon(dbUrl, { fetchOptions: { cache: "no-store" } });
  const [rows, cfg] = await Promise.all([
    sql.query(
      `SELECT * FROM session_override ${
        options?.includeInactive ? "" : "WHERE active IS NOT FALSE"
      } ORDER BY sort_order ASC, title ASC`
    ),
    getServerStudioConfig(sql),
  ]);

  const result: Record<string, SessionTypeMeta> = {};
  for (const row of rows) {
    let tierLowestPrice: number | null = null;
    if (row.slug === "family" && cfg.family.packages.length > 0) {
      tierLowestPrice = Math.min(...cfg.family.packages.map((p) => p.priceTierA));
    } else if (Array.isArray(row.package_tiers) && row.package_tiers.length > 0) {
      const tierPrices = row.package_tiers
        .map((t: any) => (t.promoPrice ? Number(t.promoPrice) : Number(t.price)))
        .filter((p: number) => !isNaN(p) && p > 0);
      if (tierPrices.length > 0) {
        tierLowestPrice = Math.min(...tierPrices);
      }
    }

    const effectiveFrom = tierLowestPrice ?? row.price_override ?? row.from_price ?? null;

    result[row.slug] = {
      slug: row.slug as SessionTypeSlug,
      title: row.title || row.slug,
      tagline: row.tagline || "",
      description: row.description_override || "",
      fromPrice: effectiveFrom !== null ? Number(effectiveFrom) : null,
      promoPrice: row.promo_price != null ? Number(row.promo_price) : null,
      heroImage: row.cover_image_url || "/images/client/weddings_1.webp",
      defaultDepositPercent: Number(row.deposit_percent ?? cfg.depositPercent ?? 70),
      depositPercent: Number(row.deposit_percent ?? cfg.depositPercent ?? 70),
      standardDeliveryDays: row.delivery_days || row.standard_delivery_days || "7 business days",
      expressDeliveryDays: row.express_delivery_days || undefined,
      category: (row.category || "studio") as SessionTypeMeta["category"],
      sortOrder: Number(row.sort_order ?? 0),
      active: row.active !== false,
    };
  }

  return result;
}

/**
 * Reads all packages strictly from Neon Postgres (`session_override.package_tiers` & `settings.studio_config.family.packages`).
 * Zero hardcoded fallback arrays.
 */
export async function getLivePackages(sessionSlug?: string): Promise<PackageItem[]> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("DATABASE_URL is not configured.");

  const sql = neon(dbUrl, { fetchOptions: { cache: "no-store" } });
  const [rows, cfg] = await Promise.all([
    sessionSlug
      ? sql.query(`SELECT slug, package_tiers, delivery_days, standard_delivery_days FROM session_override WHERE slug = $1 AND active IS NOT FALSE`, [sessionSlug])
      : sql.query(`SELECT slug, package_tiers, delivery_days, standard_delivery_days FROM session_override WHERE active IS NOT FALSE ORDER BY sort_order ASC`),
    getServerStudioConfig(sql),
  ]);

  const result: PackageItem[] = [];
  for (const row of rows) {
    if (row.slug === "family") {
      result.push(
        ...cfg.family.packages.map((fp, idx) => ({
          id: fp.id,
          sessionType: "family" as SessionTypeSlug,
          name: fp.name,
          price: fp.priceTierA,
          badge: fp.badge || undefined,
          sort: idx + 1,
          deliveryDaysText: row.delivery_days || row.standard_delivery_days || "7 to 10 business days",
          inclusions: fp.inclusions,
        }))
      );
      continue;
    }

    if (Array.isArray(row.package_tiers) && row.package_tiers.length > 0) {
      result.push(
        ...row.package_tiers.map((t: any, idx: number) => ({
          id: t.id || `${row.slug}-${String(t.name || idx).toLowerCase().replace(/\s+/g, "-")}`,
          sessionType: row.slug as SessionTypeSlug,
          name: t.name,
          price: t.promoPrice ? Number(t.promoPrice) : t.price != null ? Number(t.price) : null,
          badge: t.badge || undefined,
          sort: Number(t.sort ?? idx + 1),
          deliveryDaysText: t.deliveryDaysText || row.delivery_days || row.standard_delivery_days || "7 business days",
          inclusions: Array.isArray(t.inclusions) ? t.inclusions : [],
        }))
      );
    }
  }

  return result;
}

/**
 * Reads add-ons strictly from Neon Postgres (`settings.studio_config.addOns`).
 */
export async function getLiveAddOns(sessionSlug?: string): Promise<AddOnItem[]> {
  const cfg = await getServerStudioConfig();
  const list = Array.isArray(cfg.addOns) ? cfg.addOns : [];
  if (!sessionSlug) return list;
  return list.filter((a) => a.sessionType === sessionSlug || a.sessionType === "all");
}
