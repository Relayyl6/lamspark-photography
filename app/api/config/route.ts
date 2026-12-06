import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { getServerStudioConfig } from "@/lib/studio-config-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

export async function GET() {
  try {
    const config = await getServerStudioConfig(sql);
    return NextResponse.json(
      { success: true, config },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    console.error("[config GET]", err);
    return NextResponse.json({ error: err.message || "Failed to load config" }, { status: 500 });
  }
}
