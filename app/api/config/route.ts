import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { getServerStudioConfig } from "@/lib/studio-config-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const sql = neon(process.env.DATABASE_URL!);

export async function GET() {
  try {
    const config = await getServerStudioConfig(sql);
    return NextResponse.json({ success: true, config });
  } catch (err: any) {
    console.error("[config GET]", err);
    return NextResponse.json({ error: err.message || "Failed to load config" }, { status: 500 });
  }
}
