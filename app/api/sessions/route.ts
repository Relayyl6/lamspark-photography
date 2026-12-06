import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { getLiveAddOns, getLivePackages, getLiveSessionTypes } from "@/lib/catalog/live";
import { getServerStudioConfig } from "@/lib/studio-config-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

export async function GET() {
  try {
    const [sessionsMap, packages, addOns, config] = await Promise.all([
      getLiveSessionTypes(),
      getLivePackages(),
      getLiveAddOns(),
      getServerStudioConfig(sql),
    ]);

    return NextResponse.json(
      {
        sessions: Object.values(sessionsMap),
        packages,
        addOns,
        config,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err: any) {
    console.error("[sessions GET]", err);
    return NextResponse.json(
      { error: err?.message || "Failed to load catalog from database" },
      { status: 500 }
    );
  }
}
