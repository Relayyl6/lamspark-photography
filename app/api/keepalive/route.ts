import { NextResponse } from "next/server";
import {
  checkWhatsAppSocketHealth,
  getWhatsAppStatus,
  getWhatsAppStatusAsync,
} from "@/lib/integrations/whatsapp/baileys";
import { getInstagramStatus } from "@/lib/integrations/instagram/client";

export const dynamic = "force-dynamic";

const g = globalThis as unknown as { __lamsparks_keepalive_booted?: boolean };

export async function HEAD() {
  return new NextResponse(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  let whatsappState = "serverless_skipped";
  let whatsappDiagnostics: Record<string, any> | null = null;

  // Keep Render/WhatsApp worker warm without polling Postgres on every ping so Neon can scale to zero when idle.
  // Only query Postgres once on cold worker boot to restore saved WA/IG sessions, or when IG is actively connected.
  if (!process.env.VERCEL) {
    const isColdBoot = !g.__lamsparks_keepalive_booted;
    g.__lamsparks_keepalive_booted = true;

    const status = getWhatsAppStatus();
    whatsappState = status.state;
    whatsappDiagnostics = status.diagnostics || null;
    void checkWhatsAppSocketHealth().catch(() => {});

    if (isColdBoot) {
      void getWhatsAppStatusAsync().catch(() => {});
      void getInstagramStatus().catch(() => {});
    }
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
