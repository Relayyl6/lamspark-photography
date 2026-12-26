import { NextRequest, NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { httpStatusForDbError, queryIgnoreMissingTable } from "@/lib/db-utils";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

export async function GET() {
  try {
    // 1. Check settings for rich testimonials (only active)
    const settingsRow = await queryIgnoreMissingTable(
      sql,
      `SELECT value FROM settings WHERE key = 'site_testimonials' LIMIT 1`
    );

    if (
      settingsRow.length > 0 &&
      Array.isArray(settingsRow[0].value) &&
      settingsRow[0].value.length > 0
    ) {
      const activeList = settingsRow[0].value.filter((t: any) => t && t.active !== false);
      if (activeList.length > 0) {
        return NextResponse.json(
          {
            success: true,
            source: "neon_settings",
            testimonials: activeList,
          },
          { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
        );
      }
    }

    // 2. Fallback to testimonial table
    const tableRows = await queryIgnoreMissingTable(
      sql,
      `SELECT id, first_name, session_type, quote, context, active FROM testimonial WHERE active = true ORDER BY created_at DESC`
    );

    const mapped = tableRows.map((t: any, idx: number) => ({
      id: t.id,
      index: String(idx + 1).padStart(2, "0"),
      clientName: t.first_name,
      roleOrLocation: t.context || `${t.session_type} · Abuja`,
      headline: t.session_type || "Exquisite Craftsmanship & Dignity",
      quote: t.quote,
      avatarUrl: "/images/client/events_2.jpg",
      active: t.active,
    }));

    return NextResponse.json(
      {
        success: true,
        source: "neon_table",
        testimonials: mapped,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    console.error("[testimonials GET]", err);
    return NextResponse.json({ error: err.message }, { status: httpStatusForDbError(err) });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const firstName = String(body.firstName || "").trim();
    const lastName = String(body.lastName || "").trim();
    const title = String(body.title || "").trim();
    const comment = String(body.comment || "").trim();

    if (!firstName || !comment) {
      return NextResponse.json(
        { error: "First name and comment are required." },
        { status: 400 }
      );
    }

    const displayName = [firstName, lastName].filter(Boolean).join(" ");
    const context = lastName ? `${lastName} Family · Client Review` : "Client Review · Abuja";

    const inserted = await sql.query(
      `INSERT INTO testimonial (id, first_name, session_type, quote, context, consent_at, active, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, NOW(), false, NOW(), NOW())
       RETURNING id, first_name, session_type, quote, context, active, created_at`,
      [displayName, title || "Client Review", comment, context]
    );

    return NextResponse.json(
      {
        success: true,
        message: "Thank you! Your review has been submitted for studio review before publishing.",
        review: inserted[0],
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[testimonials POST]", err);
    return NextResponse.json({ error: err.message || "Failed to submit review" }, { status: 500 });
  }
}
