import { NextResponse } from "next/server";
import {
  checkWhatsAppSocketHealth,
  getWhatsAppStatus,
  getWhatsAppStatusAsync,
} from "@/lib/integrations/whatsapp/baileys";
import { syncInstagramInbox } from "@/lib/integrations/instagram/client";

export const dynamic = "force-dynamic";

export async function HEAD() {
  return new NextResponse(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  let whatsappState = "serverless_skipped";
  let whatsappDiagnostics: Record<string, any> | null = null;

  // Trigger persistent worker resume, zombie-socket check & IG sync without blocking HTTP healthcheck response
  if (!process.env.VERCEL) {
    const status = getWhatsAppStatus();
    whatsappState = status.state;
    whatsappDiagnostics = status.diagnostics || null;
    void checkWhatsAppSocketHealth().catch(() => {});
    void getWhatsAppStatusAsync().catch(() => {});
    void syncInstagramInbox().catch(() => {});
  }

  return NextResponse.json(
    {
      status: "ok",
      service: "lamsparks-build-suite",
      whatsappState,
      whatsappDiagnostics,
      timestamp: new Date().toISOString(),
      uptime: Math.round(process.uptime()),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
