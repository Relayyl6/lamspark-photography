"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { RefreshCw, Home } from "lucide-react";

interface ClientErrorFallbackProps {
  error: Error & { digest?: string };
  reset?: () => void;
}

const RELOAD_LOCK_KEY = "lamsparks_chunk_reload_at";

function isStaleBuildOrChunkError(error?: Error | null): boolean {
  const msg = `${error?.name || ""} ${error?.message || ""}`.toLowerCase();
  return (
    msg.includes("chunkloaderror") ||
    msg.includes("loading chunk") ||
    msg.includes("failed to fetch dynamically imported module") ||
    msg.includes("importing a module script failed") ||
    msg.includes("cannot read properties of undefined") ||
    msg.includes("failed to find server action")
  );
}

export function ClientErrorFallback({ error, reset }: ClientErrorFallbackProps) {
  useEffect(() => {
    console.error("[LamSparks ErrorBoundary]", error);

    if (typeof window === "undefined") return;
    if (isStaleBuildOrChunkError(error)) {
      try {
        const lastReload = Number(sessionStorage.getItem(RELOAD_LOCK_KEY) || "0");
        const now = Date.now();
        // Auto-recover seamlessly once per 20 seconds when a fresh Vercel deployment swaps JS chunk hashes
        if (!lastReload || now - lastReload > 20_000) {
          sessionStorage.setItem(RELOAD_LOCK_KEY, String(now));
          window.location.reload();
        }
      } catch {}
    }
  }, [error]);

  const handleHardReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    } else {
      reset?.();
    }
  };

  return (
    <div className="min-h-[75vh] w-full bg-[#FAF7F2] text-[#1A1410] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full bg-white/90 border border-[#E5DECF] rounded-3xl p-7 sm:p-9 text-center shadow-[0_18px_45px_rgba(24,20,17,0.08)] space-y-5">
        <span className="inline-block font-sans text-[10px] uppercase tracking-[0.26em] text-[#C9A96E] font-bold">
          LamSparks Photography · Abuja
        </span>
        <h1 className="font-serif text-2xl sm:text-3xl font-normal text-[#1A1410]">
          The page refreshed awkwardly
        </h1>
        <p className="font-sans text-xs sm:text-sm text-[#6E6359] leading-relaxed">
          A temporary connection hiccup or recent studio update interrupted this view. Tap below to load the latest page cleanly.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleHardReload}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#1A1410] hover:bg-[#3A2E25] text-[#FAF7F2] px-6 py-3 text-xs font-semibold uppercase tracking-[0.18em] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reload Page</span>
          </button>
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full border border-[#E5DECF] hover:border-[#C9A96E] text-[#1A1410] px-6 py-3 text-xs font-semibold uppercase tracking-[0.18em] transition-colors"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Homepage</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
