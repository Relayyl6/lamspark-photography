"use client";

import React from "react";
import { ClientErrorFallback } from "@/components/ClientErrorFallback";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ClientErrorFallback error={error} reset={reset} />;
}
