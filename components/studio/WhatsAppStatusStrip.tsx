"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Loader2, Info, AlertTriangle } from "lucide-react";

export interface WhatsAppClientStatus {
  state: "disconnected" | "connecting" | "qr_ready" | "connected";
  qrCodeDataUrl: string | null;
  pairingCode: string | null;
  user: {
    id: string;
    name?: string;
    phone?: string;
  } | null;
  lastConnectedAt?: string;
  error?: string | null;
  statusMessage?: string | null;
  statusDetail?: string | null;
  statusTone?: "info" | "success" | "warning" | "error";
  workerHost?: string;
}

export function WhatsAppStatusStrip({
  status,
  loading = false,
}: {
  status: WhatsAppClientStatus;
  loading?: boolean;
}) {
  const tone =
    status.statusTone ||
    (status.error
      ? "error"
      : status.state === "connected"
      ? "success"
      : status.state === "connecting" || status.state === "qr_ready"
      ? "info"
      : "info");

  const headline =
    status.statusMessage ||
    (loading
      ? "Contacting studio WhatsApp worker..."
      : status.state === "connected"
      ? "WhatsApp linked & active"
      : status.state === "qr_ready"
      ? status.pairingCode
        ? "Pairing code active — enter on phone"
        : "QR code active — scan now"
      : status.state === "connecting"
      ? "Connecting to WhatsApp servers..."
      : status.error
      ? "WhatsApp connection failed"
      : "Ready to link device");

  const detail =
    status.statusDetail ||
    status.error ||
    (status.state === "connected"
      ? `Linked to ${status.user?.phone || "studio line"} · Live sync enabled.`
      : status.state === "qr_ready"
      ? "WhatsApp → Linked Devices → Link a Device (waiting for scan)."
      : status.state === "connecting"
      ? "Negotiating Noise encryption & keeping WebSocket open..."
      : "Uses persistent Render worker so QR & 515 restart stay alive.");

  const styles =
    tone === "error"
      ? "bg-red-50/90 border-red-200 text-red-800"
      : tone === "success"
      ? "bg-emerald-50/90 border-emerald-200 text-emerald-800"
      : tone === "warning"
      ? "bg-amber-50/90 border-amber-200 text-amber-800"
      : "bg-slate-50 border-slate-200 text-slate-700";

  return (
    <div className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${styles}`}>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold leading-tight">
        {loading || status.state === "connecting" ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        ) : tone === "error" ? (
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-600" />
        ) : tone === "success" ? (
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
        ) : tone === "warning" ? (
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
        ) : (
          <Info className="w-3.5 h-3.5 shrink-0 text-slate-500" />
        )}
        <span className="truncate">{headline}</span>
      </div>
      <p className="text-[10.5px] opacity-80 leading-snug mt-0.5 pl-5 line-clamp-1">
        {detail}
      </p>
    </div>
  );
}
