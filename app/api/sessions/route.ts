import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { SESSION_TYPES, PACKAGES } from "@/lib/catalog/seed";
import { getLivePackages, getLiveSessionTypes } from "@/lib/catalog/live";
import { getServerStudioConfig } from "@/lib/studio-config-server";

export const dynamic = "force-dynamic";

const sql = neon(process.env.DATABASE_URL!);

export async function GET() {
  try {
    const [sessionsMap, packages, config] = await Promise.all([
      getLiveSessionTypes(),
      getLivePackages(),
      getServerStudioConfig(sql),
    ]);

    return NextResponse.json({
      sessions: Object.values(sessionsMap),
      packages,
      config,
    });
  } catch {
    return NextResponse.json({
      sessions: Object.values(SESSION_TYPES),
      packages: PACKAGES,
    });
  }
}
