import { NextRequest, NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export const dynamic = "force-dynamic";

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

export async function GET(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  const id = context.params?.id;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid asset id" }, { status: 400 });
  }

  try {
    const rows = await sql.query(
      `SELECT storage_key FROM asset WHERE id = $1 LIMIT 1`,
      [id]
    );
    if (rows.length === 0 || !rows[0].storage_key) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 });
    }

    const key = String(rows[0].storage_key);
    if (key.startsWith("http://") || key.startsWith("https://")) {
      return NextResponse.redirect(key);
    }

    const match = key.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      const contentType = match[1];
      const bytes = Buffer.from(match[2], "base64");
      return new NextResponse(bytes, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }

    return NextResponse.json({ error: "Unsupported asset encoding" }, { status: 404 });
  } catch (err: any) {
    console.error("[asset proxy GET error]", err);
    return NextResponse.json({ error: "Failed to load asset" }, { status: 500 });
  }
}
