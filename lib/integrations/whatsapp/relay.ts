import crypto from "crypto";
import type { NextRequest } from "next/server";

const DEFAULT_WORKER_URL = "https://lamspark-photography.onrender.com";

export function getWhatsAppWorkerUrl(): string {
  return (
    process.env.WHATSAPP_WORKER_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    DEFAULT_WORKER_URL
  )
    .trim()
    .replace(/\/$/, "");
}

function getRelaySecret(): string {
  return (
    process.env.WHATSAPP_WORKER_SECRET ||
    process.env.STUDIO_AUTH_SECRET ||
    process.env.DATABASE_URL ||
    ""
  ).trim();
}

export function buildRelayHeaders(method: string): Record<string, string> {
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

export function verifyRelaySignature(req: NextRequest): boolean {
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

/**
 * Notifies the persistent Render WhatsApp worker on demand to drain any queued
 * outbound replies, eliminating continuous DB polling that keeps Neon compute awake.
 */
export async function triggerRemoteWhatsAppDrain(): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    await fetch(`${getWhatsAppWorkerUrl()}/api/admin/channels/whatsapp`, {
      method: "POST",
      signal: controller.signal,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...buildRelayHeaders("POST"),
      },
      body: JSON.stringify({ action: "drain_queue" }),
    });
  } catch (err) {
    console.warn("[WhatsApp Drain Nudge] Worker unreachable:", err);
  } finally {
    clearTimeout(timeout);
  }
}
