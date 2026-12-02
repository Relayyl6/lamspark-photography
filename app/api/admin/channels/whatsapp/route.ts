import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import {
  getWhatsAppStatusAsync,
  initWhatsApp,
  disconnectWhatsApp,
} from "@/lib/integrations/whatsapp/baileys";

export const dynamic = "force-dynamic";

const DEFAULT_WORKER_URL = "https://lamspark-photography.onrender.com";

function getRelaySecret(): string {
  return (
    process.env.WHATSAPP_WORKER_SECRET ||
    process.env.STUDIO_AUTH_SECRET ||
    process.env.DATABASE_URL ||
    ""
  ).trim();
}

function buildRelayHeaders(method: string): Record<string, string> {
  const ts = String(Date.now());
  const secret = getRelaySecret();
  const sig = secret
    ? crypto.createHmac("sha256", secret).update(`${ts}:${method}`).digest("hex")
    : "";
  return {
    "x-lamsparks-proxied": "1",
    "x-lamsparks-relay-ts": ts,
    "x-lamsparks-relay-sig": sig,
  };
}

function verifyRelaySignature(req: NextRequest): boolean {
  const ts = req.headers.get("x-lamsparks-relay-ts") || "";
  const sig = req.headers.get("x-lamsparks-relay-sig") || "";
  const secret = getRelaySecret();
  if (!ts || !sig || !secret) return false;
  const age = Math.abs(Date.now() - Number(ts));
  if (!Number.isFinite(age) || age > 120_000) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${ts}:${req.method}`)
    .digest("hex");
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

async function authorizeRequest(req: NextRequest): Promise<boolean> {
  const admin = await requireAdmin();
  if (admin) return true;
  return verifyRelaySignature(req);
}

async function proxyToPersistentWorker(req: NextRequest, bodyText?: string) {
  const workerBase = (
    process.env.WHATSAPP_WORKER_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    DEFAULT_WORKER_URL
  )
    .trim()
    .replace(/\/$/, "");

  const targetUrl = `${workerBase}/api/admin/channels/whatsapp`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);

  try {
    const cookie = req.headers.get("cookie");
    const upstream = await fetch(targetUrl, {
      method: req.method,
      signal: controller.signal,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...buildRelayHeaders(req.method),
        ...(cookie ? { cookie } : {}),
      },
      ...(bodyText !== undefined ? { body: bodyText } : {}),
    });

    const data = await upstream.json().catch(() => null);
    if (!upstream.ok || !data) {
      const msg =
        data?.error ||
        `Worker host responded with HTTP ${upstream.status}. Render may be deploying or waking up.`;
      return NextResponse.json(
        {
          success: false,
          error: msg,
          status: {
            state: "disconnected",
            qrCodeDataUrl: null,
            pairingCode: null,
            user: null,
            error: msg,
            statusTone: "error",
            statusMessage: `Worker error (HTTP ${upstream.status})`,
            statusDetail: msg,
            workerHost: "render-proxy",
          },
        },
        { status: 502 }
      );
    }

    return NextResponse.json(data, { status: upstream.status });
  } catch (err: any) {
    const msg =
      err?.name === "AbortError"
        ? "Timed out waiting for Render WhatsApp worker (25s). It may be cold-starting — retry in a few seconds."
        : err?.message || "Failed to reach persistent WhatsApp worker on Render.";
    return NextResponse.json(
      {
        success: false,
        error: msg,
        status: {
          state: "disconnected",
          qrCodeDataUrl: null,
          pairingCode: null,
          user: null,
          error: msg,
          statusTone: "error",
          statusMessage: "Cannot reach WhatsApp worker",
          statusDetail: msg,
          workerHost: "render-proxy",
        },
      },
      { status: 502 }
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET(req: NextRequest) {
  if (!(await authorizeRequest(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // On Vercel serverless, forward to persistent Render host that maintains the WebSocket
  if (process.env.VERCEL && req.headers.get("x-lamsparks-proxied") !== "1") {
    return proxyToPersistentWorker(req);
  }

  const status = await getWhatsAppStatusAsync();
  return NextResponse.json({ success: true, status });
}

export async function POST(req: NextRequest) {
  if (!(await authorizeRequest(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await req.text();

  // On Vercel serverless, forward to persistent Render host so the WebSocket stays alive across QR/515/login
  if (process.env.VERCEL && req.headers.get("x-lamsparks-proxied") !== "1") {
    return proxyToPersistentWorker(req, rawBody);
  }

  try {
    const body = rawBody ? JSON.parse(rawBody) : {};
    const { action, phoneNumber } = body;

    if (action === "start") {
      const status = await initWhatsApp({ forceRefresh: true });
      return NextResponse.json({ success: true, status });
    }

    if (action === "pair") {
      const status = await initWhatsApp({
        phoneNumber: phoneNumber || "+2348130847299",
        forceRefresh: true,
      });
      return NextResponse.json({ success: true, status });
    }

    if (action === "disconnect") {
      await disconnectWhatsApp();
      return NextResponse.json({
        success: true,
        status: {
          state: "disconnected",
          qrCodeDataUrl: null,
          pairingCode: null,
          user: null,
          error: null,
          statusTone: "info",
          statusMessage: "Device unlinked",
          statusDetail: "WhatsApp Web unlinked cleanly. Chat history preserved in Neon.",
        },
        message: "WhatsApp Web unlinked successfully. Chat history and client records remain preserved in database.",
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    console.error("[WhatsApp Channel API Error]", err);
    return NextResponse.json(
      {
        success: false,
        error: err.message,
        status: {
          state: "disconnected",
          qrCodeDataUrl: null,
          pairingCode: null,
          user: null,
          error: err.message,
          statusTone: "error",
          statusMessage: "WhatsApp link error",
          statusDetail: err.message,
        },
      },
      { status: 500 }
    );
  }
}
