import { NextRequest, NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const rows = await sql.query(
      `SELECT id, first_name, session_type, quote, context, consent_at, approved_by, active, created_at, updated_at
       FROM testimonial
       ORDER BY active ASC, created_at DESC`
    );
    return NextResponse.json({ success: true, reviews: rows });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const { id, firstName, sessionType, quote, context, active, headline } = body;
    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    const updated = await sql.query(
      `UPDATE testimonial
       SET
         first_name = COALESCE($1, first_name),
         session_type = COALESCE($2, session_type),
         quote = COALESCE($3, quote),
         context = COALESCE($4, context),
         active = COALESCE($5, active),
         approved_by = CASE WHEN $5 = true THEN $6 ELSE approved_by END,
         updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        firstName ?? null,
        sessionType ?? null,
        quote ?? null,
        context ?? null,
        typeof active === "boolean" ? active : null,
        admin.name || "Osemene",
        id,
      ]
    );

    if (updated.length === 0) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }

    // Sync settings.site_testimonials on publish OR unpublish so homepage carousel always matches
    const row = updated[0];
    const settingsRow = await sql
      .query(`SELECT value FROM settings WHERE key = 'site_testimonials' LIMIT 1`)
      .catch(() => []);
    const existingList: any[] =
      settingsRow.length > 0 && Array.isArray(settingsRow[0].value) ? settingsRow[0].value : [];
    const itemId = `rev-${row.id}`;

    if (row.active) {
      const existingIdx = existingList.findIndex((x) => x.id === itemId);
      const formattedEntry = {
        id: itemId,
        index: String(existingIdx >= 0 ? existingIdx + 1 : existingList.length + 1).padStart(2, "0"),
        clientName: row.first_name,
        roleOrLocation: row.context || "Client Review · Abuja",
        headline: (headline && String(headline).trim()) || row.session_type || "Client Love Note",
        quote: row.quote,
        avatarUrl: "/images/client/events_2.jpg",
        active: true,
      };
      const nextList =
        existingIdx >= 0
          ? existingList.map((x, i) => (i === existingIdx ? { ...x, ...formattedEntry } : x))
          : [...existingList, formattedEntry];

      await sql.query(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ('site_testimonials', $1::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [JSON.stringify(nextList)]
      );
    } else if (typeof active === "boolean" && active === false && existingList.length > 0) {
      const nextList = existingList
        .filter((x) => x.id !== itemId)
        .map((x, idx) => ({ ...x, index: String(idx + 1).padStart(2, "0") }));
      await sql.query(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ('site_testimonials', $1::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [JSON.stringify(nextList)]
      );
    }

    return NextResponse.json({ success: true, review: row });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
    await sql.query(`DELETE FROM testimonial WHERE id = $1`, [id]);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
