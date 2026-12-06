import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { expireStaleHeldBookings } from "@/lib/booking-hold";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

export async function GET() {
  const result = await expireStaleHeldBookings(sql);
  return NextResponse.json(
    { success: true, ...result, ranAt: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
