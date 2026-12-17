"use client";

import React from "react";
import { ClientErrorFallback } from "@/components/ClientErrorFallback";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0, backgroundColor: "#FAF7F2", color: "#1A1410", fontFamily: "system-ui, sans-serif" }}>
        <ClientErrorFallback error={error} reset={reset} />
      </body>
    </html>
  );
}
