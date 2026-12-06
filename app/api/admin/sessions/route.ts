import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { neon } from "@neondatabase/serverless";
import { getServerStudioConfig } from "@/lib/studio-config-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

// GET: return all session types strictly from Neon DB (including inactive in studio editor)
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const [rows, cfg] = await Promise.all([
      sql.query(`SELECT * FROM session_override ORDER BY sort_order ASC, title ASC`),
      getServerStudioConfig(sql),
    ]);

    const sessions = rows.map((row: any) => ({
      slug: row.slug,
      title: row.title || row.slug,
      tagline: row.tagline || "",
      description: row.description_override || "",
      fromPrice: row.from_price != null ? Number(row.from_price) : null,
      priceOverride: row.price_override != null ? Number(row.price_override) : null,
      promoPrice: row.promo_price != null ? Number(row.promo_price) : null,
      depositPercent: row.deposit_percent ?? cfg.depositPercent ?? 70,
      defaultDepositPercent: cfg.depositPercent ?? 70,
      heroImage: row.cover_image_url || "/images/client/weddings_1.webp",
      coverImageUrl: row.cover_image_url || null,
      standardDeliveryDays: row.standard_delivery_days || row.delivery_days || "7 business days",
      deliveryDaysOverride: row.delivery_days || null,
      descriptionOverride: row.description_override || null,
      category: row.category || "studio",
      sortOrder: Number(row.sort_order ?? 0),
      active: row.active !== false,
      packageTiers:
        row.slug === "family"
          ? cfg.family.packages.map((fp, idx) => ({
              id: fp.id,
              name: fp.name,
              price: fp.priceTierA,
              priceTierB: fp.priceTierB,
              badge: fp.badge || undefined,
              sort: idx + 1,
              deliveryDaysText: row.delivery_days || row.standard_delivery_days || "7 to 10 business days",
              inclusions: fp.inclusions,
            }))
          : Array.isArray(row.package_tiers)
          ? row.package_tiers
          : [],
      hasOverride: true,
    }));

    return NextResponse.json(
      { sessions },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    console.error("[admin/sessions GET]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// POST: create a brand-new session category directly in Neon DB
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const rawSlug = String(body.slug || body.title || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const title = String(body.title || "").trim();

    if (!rawSlug || !title) {
      return NextResponse.json({ error: "Session slug and title are required" }, { status: 400 });
    }

    const fromPrice = body.fromPrice != null && body.fromPrice !== "" ? Number(body.fromPrice) : null;
    const depositPercent = body.depositPercent != null ? Number(body.depositPercent) : 70;
    const deliveryDays = String(body.standardDeliveryDays || "7 business days");

    const inserted = await sql.query(
      `INSERT INTO session_override (
         slug, title, tagline, description_override, from_price, price_override,
         cover_image_url, deposit_percent, delivery_days, standard_delivery_days,
         category, package_tiers, sort_order, active, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $8, $8, $9, $10::jsonb, $11, true, NOW())
       RETURNING *`,
      [
        rawSlug,
        title,
        body.tagline || "",
        body.description || "",
        fromPrice,
        body.heroImage || "/images/client/weddings_1.webp",
        depositPercent,
        deliveryDays,
        body.category || "studio",
        JSON.stringify(Array.isArray(body.packageTiers) ? body.packageTiers : []),
        Number(body.sortOrder ?? 99),
      ]
    );

    return NextResponse.json({ success: true, session: inserted[0] }, { status: 201 });
  } catch (err: any) {
    console.error("[admin/sessions POST]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// PUT: update session override & package tiers
export async function PUT(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const {
      slug,
      title,
      tagline,
      priceOverride,
      promoPrice,
      depositPercent,
      coverImageUrl,
      deliveryDays,
      descriptionOverride,
      packageTiers,
      category,
      active,
    } = body;

    if (!slug) {
      return NextResponse.json({ error: "slug is required" }, { status: 400 });
    }

    const result = await sql.query(
      `UPDATE session_override
       SET
         title = COALESCE($2, title),
         tagline = COALESCE($3, tagline),
         price_override = $4,
         from_price = COALESCE($4, from_price),
         promo_price = $5,
         deposit_percent = COALESCE($6, deposit_percent),
         cover_image_url = COALESCE($7, cover_image_url),
         delivery_days = COALESCE($8, delivery_days),
         standard_delivery_days = COALESCE($8, standard_delivery_days),
         description_override = COALESCE($9, description_override),
         package_tiers = COALESCE($10::jsonb, package_tiers),
         category = COALESCE($11, category),
         active = COALESCE($12, active),
         updated_at = NOW()
       WHERE slug = $1
       RETURNING *`,
      [
        slug,
        title ?? null,
        tagline ?? null,
        priceOverride ?? null,
        promoPrice ?? null,
        depositPercent ?? null,
        coverImageUrl ?? null,
        deliveryDays ?? null,
        descriptionOverride ?? null,
        packageTiers ? JSON.stringify(packageTiers) : null,
        category ?? null,
        typeof active === "boolean" ? active : null,
      ]
    );

    return NextResponse.json({ success: true, override: result[0] });
  } catch (err: any) {
    console.error("[admin/sessions PUT]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// DELETE: remove a session type from DB
export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const slug = searchParams.get("slug");
    if (!slug) return NextResponse.json({ error: "slug is required" }, { status: 400 });
    await sql.query(`DELETE FROM session_override WHERE slug = $1`, [slug]);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[admin/sessions DELETE]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
