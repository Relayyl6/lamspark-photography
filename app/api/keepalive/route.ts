import { NextResponse } from "next/server";
import { getWhatsAppStatus, getWhatsAppStatusAsync } from "@/lib/integrations/whatsapp/baileys";
import { syncInstagramInbox } from "@/lib/integrations/instagram/client";

export const dynamic = "force-dynamic";

export async function HEAD() {
  return new NextResponse(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  let whatsappState = "serverless_skipped";

  // Trigger persistent worker resume & IG sync without blocking the HTTP healthcheck response
  if (!process.env.VERCEL) {
    whatsappState = getWhatsAppStatus().state;
    void getWhatsAppStatusAsync().catch(() => {});
    void syncInstagramInbox().catch(() => {});
  }

  return NextResponse.json(
    {
      status: "ok",
      service: "lamsparks-build-suite",
      whatsappState,
      timestamp: new Date().toISOString(),
      uptime: Math.round(process.uptime()),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
