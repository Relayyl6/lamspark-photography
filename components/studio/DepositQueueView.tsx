"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle,
  Eye,
  UploadCloud,
  Check,
  X,
  Sparkles,
  Loader2,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
  Image as ImageIcon,
  ShieldCheck,
  Plus,
} from "lucide-react";

interface DepositItem {
  id: string;
  reference_code: string;
  client_id: string;
  client_name: string;
  whatsapp: string;
  client_email: string | null;
  session_type: string;
  stage: string;
  purpose_text: string;
  agreed_price: number;
  deposit_screenshot_url: string | null;
  payment: {
    id: string;
    amountExpected: number;
    amountRecorded: number | null;
    status: string;
    bankReference: string | null;
    aiCheck: any;
    accountingCheck?: {
      expectedAmount: number;
      extractedAmount: number | null;
      status: string;
      amountMatches: boolean;
      isOfficialAccount: boolean;
      shortfall: number;
      surplus: number;
      badge: {
        label: string;
        variant: "success" | "warning" | "danger" | "info";
      };
      notes: string;
    };
  };
  created_at: string;
}

export function DepositQueueView() {
  const [deposits, setDeposits] = useState<DepositItem[]>([]);
  const [manualEligible, setManualEligible] = useState<
    Array<{
      id: string;
      reference_code: string;
      client_name: string;
      whatsapp: string;
      session_type: string;
      stage: string;
      total: number;
      expectedDeposit: number;
    }>
  >([]);
  const [focusRef, setFocusRef] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [bankRefs, setBankRefs] = useState<Record<string, string>>({});
  const [zoomedReceiptUrl, setZoomedReceiptUrl] = useState<string | null>(null);
  const [uploadingDepositId, setUploadingDepositId] = useState<string | null>(null);
  const [isProcessingId, setIsProcessingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [bankDetails, setBankDetails] = useState<{ bankName: string; accountNumber: string; accountName: string } | null>(null);

  // Manual Deposit Verification / WhatsApp Receipt Modal
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualEnquiryId, setManualEnquiryId] = useState("");
  const [manualBankRef, setManualBankRef] = useState("");
  const [manualAmount, setManualAmount] = useState("");
  const [manualReceiptUrl, setManualReceiptUrl] = useState<string | null>(null);
  const [manualAssetId, setManualAssetId] = useState<string | null>(null);
  const [isUploadingManual, setIsUploadingManual] = useState(false);
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const ref = new URLSearchParams(window.location.search).get("ref");
      if (ref) setFocusRef(ref.trim().toUpperCase());
    } catch {}
  }, []);

  useEffect(() => {
    if (zoomedReceiptUrl) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [zoomedReceiptUrl]);

  async function loadDeposits() {
    setIsLoading(true);
    try {
      const [depRes, cfgRes] = await Promise.all([
        fetch(`/api/admin/deposits?_t=${Date.now()}`, { cache: "no-store" }),
        fetch(`/api/config?_t=${Date.now()}`, { cache: "no-store" }),
      ]);
      const data = await depRes.json();
      if (data.deposits) {
        setDeposits(data.deposits);
      }
      if (Array.isArray(data.manualEligibleBookings)) {
        setManualEligible(data.manualEligibleBookings);
      }
      const cfgData = await cfgRes.json().catch(() => ({}));
      if (cfgData?.config?.bankDetails) {
        setBankDetails(cfgData.config.bankDetails);
      }
    } catch (err) {
      console.error("Failed to load deposits:", err);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadDeposits();
  }, []);

  // Upload or replace deposit receipt directly
  async function handleUploadReceipt(e: React.ChangeEvent<HTMLInputElement>, deposit: DepositItem) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingDepositId(deposit.id);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("partition", "private");
      formData.append("enquiryId", deposit.id);
      formData.append("sessionType", deposit.session_type || "general");
      if (deposit.payment.amountExpected) {
        formData.append("expectedDeposit", String(deposit.payment.amountExpected));
      }
      if (deposit.agreed_price) {
        formData.append("totalAmount", String(deposit.agreed_price));
      }

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      const uploadedUrl = data.url || data.privateUrl || data.storageKey;

      if (uploadedUrl) {
        setStatusMessage(`Receipt attached for Ref: ${deposit.reference_code}`);
        setTimeout(() => setStatusMessage(null), 3500);
        await loadDeposits();
      } else {
        alert(data.error || "Upload failed");
      }
    } catch (err: any) {
      console.error("Receipt upload error:", err);
      alert("Failed to upload receipt: " + err.message);
    } finally {
      setUploadingDepositId(null);
    }
  }

  // Verify and record deposit in DB
  async function handleVerifyDeposit(deposit: DepositItem) {
    const bankRef = bankRefs[deposit.id]?.trim();
    if (!bankRef) {
      alert("Please enter the confirmed bank transaction reference from your bank statement.");
      return;
    }

    setIsProcessingId(deposit.id);
    try {
      const res = await fetch("/api/admin/deposits", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enquiryId: deposit.id,
          action: "verify",
          bankReference: bankRef,
          amountRecorded: deposit.payment.amountExpected,
        }),
      });
      const data = await res.json();

      if (data.success) {
        setDeposits((prev) => prev.filter((d) => d.id !== deposit.id));
        setStatusMessage(`Verified & recorded deposit for ${deposit.reference_code}! Confirmed booking created.`);
        setTimeout(() => setStatusMessage(null), 4000);
      } else {
        alert(data.error || "Failed to verify deposit");
      }
    } catch (err: any) {
      console.error("Verification error:", err);
      alert("Verification failed: " + err.message);
    } finally {
      setIsProcessingId(null);
    }
  }

  // Manual Modal helpers
  function openManualModal(prefillRef?: string | null) {
    const match =
      (prefillRef
        ? manualEligible.find((m) => m.reference_code.toUpperCase() === prefillRef.toUpperCase())
        : null) || manualEligible[0];
    setManualEnquiryId(match?.id || "");
    setManualAmount(match?.expectedDeposit ? String(match.expectedDeposit) : "");
    setManualBankRef("");
    setManualReceiptUrl(null);
    setManualAssetId(null);
    setIsManualModalOpen(true);
  }

  async function handleManualReceiptUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingManual(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("partition", "private");
      if (manualEnquiryId) fd.append("enquiryId", manualEnquiryId);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (data.url || data.privateUrl) {
        setManualReceiptUrl(data.url || data.privateUrl);
        if (data.assetId) setManualAssetId(data.assetId);
        if (data.aiCheck?.reference && !manualBankRef) {
          setManualBankRef(data.aiCheck.reference);
        }
        if (data.aiCheck?.extractedAmount && !manualAmount) {
          setManualAmount(String(data.aiCheck.extractedAmount));
        }
      } else {
        alert(data.error || "Upload failed");
      }
    } catch (err: any) {
      alert("Upload failed: " + err.message);
    } finally {
      setIsUploadingManual(false);
    }
  }

  async function handleSubmitManualVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!manualEnquiryId || !manualBankRef.trim()) {
      alert("Please choose a booking and enter the bank transaction reference.");
      return;
    }
    setIsSubmittingManual(true);
    try {
      const res = await fetch("/api/admin/deposits", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enquiryId: manualEnquiryId,
          action: "verify",
          bankReference: manualBankRef.trim(),
          amountRecorded: manualAmount ? Number(manualAmount) : undefined,
          screenshotAssetId: manualAssetId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to verify deposit");
      }
      setIsManualModalOpen(false);
      setStatusMessage("Deposit confirmed & booking locked on studio schedule.");
      setTimeout(() => setStatusMessage(null), 4000);
      await loadDeposits();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsSubmittingManual(false);
    }
  }

  // Reject deposit
  async function handleRejectDeposit(deposit: DepositItem) {
    const reason = prompt(
      `Enter reason for rejecting transfer (e.g. payment not reflecting in ${bankDetails?.bankName || "bank"} statement):`
    );
    if (!reason) return;

    setIsProcessingId(deposit.id);
    try {
      const res = await fetch("/api/admin/deposits", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enquiryId: deposit.id,
          action: "reject",
          reason,
        }),
      });
      const data = await res.json();

      if (data.success) {
        setDeposits((prev) => prev.filter((d) => d.id !== deposit.id));
        setStatusMessage(`Deposit rejected for ${deposit.reference_code}. Enquiry moved to Agreed to Price.`);
        setTimeout(() => setStatusMessage(null), 4000);
      } else {
        alert(data.error || "Failed to reject deposit");
      }
    } catch (err: any) {
      console.error("Reject error:", err);
      alert("Rejection failed: " + err.message);
    } finally {
      setIsProcessingId(null);
    }
  }

  return (
    <div className="space-y-6 w-full max-w-full min-w-0 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="font-body text-xs uppercase tracking-label text-gold font-semibold block mb-1">
            Hard Rule #1 Enforcement
          </span>
          <h1 className="font-display text-3xl sm:text-4xl text-deep font-normal">
            Deposit Queue
          </h1>
          <p className="font-body text-xs sm:text-sm text-brown/80 mt-1">
            Verify client transfers (or upload a WhatsApp transfer screenshot sent to you) and confirm booking slots.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openManualModal(focusRef)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-deep hover:bg-gold hover:text-deep text-warm-white text-xs font-body font-semibold transition-all shadow-xs shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Record Manual Deposit</span>
        </button>
      </div>

      {/* Official Receiving Bank Account Banner */}
      <div className="p-3.5 bg-gold/10 border border-gold/30 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs">
        <div className="text-xs text-deep font-body flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-semibold text-gold uppercase tracking-wider text-[10px]">
            Receiving Account:
          </span>
          <span className="font-semibold text-deep">
            {bankDetails?.bankName || "—"} · <strong className="font-mono">{bankDetails?.accountNumber || "—"}</strong> · {bankDetails?.accountName || "—"}
          </span>
        </div>
        <span className="self-start sm:self-auto text-[10px] uppercase tracking-wider bg-gold text-deep font-bold px-2.5 py-0.5 rounded-full">
          Active Channel
        </span>
      </div>

      {statusMessage && (
        <div className="p-3 bg-emerald-100 text-emerald-800 rounded-xl border border-emerald-300 text-xs font-semibold flex items-center gap-2 animate-in fade-in">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Queue Content */}
      {isLoading ? (
        <div className="p-12 text-center flex items-center justify-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin text-gold" />
          <span className="font-body text-xs text-muted">Checking pending deposits from Neon DB...</span>
        </div>
      ) : deposits.length === 0 ? (
        <div className="p-12 text-center bg-warm-white rounded-2xl border border-line">
          <CheckCircle className="w-10 h-10 text-gold mx-auto mb-3 opacity-60" />
          <h3 className="font-display text-2xl text-deep font-medium">All Deposits Cleared</h3>
          <p className="font-body text-xs text-muted mt-1">
            No pending bank transfer screenshots in the queue.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {deposits.map((enq) => {
            const expected = enq.payment.amountExpected;
            const aiData = enq.payment.aiCheck;
            const isFocused = Boolean(focusRef && enq.reference_code.toUpperCase() === focusRef);

            return (
              <div
                key={enq.id}
                className={`bg-warm-white p-3.5 rounded-xl border shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-2.5 ${
                  isFocused ? "border-gold ring-2 ring-gold/40 bg-amber-50/30" : "border-line"
                }`}
              >
                {/* Compact Header */}
                <div className="flex items-start justify-between gap-1.5 pb-2 border-b border-line/60">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold text-gold block">
                      {enq.reference_code}
                    </span>
                    <h3 className="font-display text-sm sm:text-base text-deep font-semibold leading-tight truncate">
                      {enq.client_name}
                    </h3>
                    <span className="text-[10px] font-body text-brown capitalize truncate block">
                      {enq.session_type}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] font-bold text-deep bg-gold/15 border border-gold/30 px-2 py-0.5 rounded-full shrink-0">
                    ₦{expected.toLocaleString()}
                  </span>
                </div>

                {/* Compact Receipt Preview */}
                <div
                  onClick={() => enq.deposit_screenshot_url && setZoomedReceiptUrl(enq.deposit_screenshot_url)}
                  className="h-24 w-full rounded-lg overflow-hidden border border-line bg-[#16120F]/5 relative group cursor-pointer"
                >
                  {enq.deposit_screenshot_url ? (
                    <img
                      src={enq.deposit_screenshot_url}
                      alt="Transfer Receipt"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center text-muted">
                      <ImageIcon className="w-5 h-5 mb-0.5 opacity-40" />
                      <span className="text-[10px]">No receipt yet</span>
                    </div>
                  )}
                  {enq.deposit_screenshot_url && (
                    <div className="absolute bottom-1 right-1 bg-deep/85 text-warm-white px-1.5 py-0.5 rounded text-[9px] font-body flex items-center gap-1">
                      <Eye className="w-2.5 h-2.5 text-gold" />
                      <span>Zoom</span>
                    </div>
                  )}
                </div>

                {/* Upload Receipt + Accounting Status */}
                <div className="flex items-center justify-between gap-1 text-[10px] font-body">
                  <label className="cursor-pointer inline-flex items-center gap-1 px-2 py-1 rounded-md bg-cream hover:bg-white border border-line font-semibold text-deep transition-colors hover:border-gold">
                    {uploadingDepositId === enq.id ? (
                      <Loader2 className="w-3 h-3 text-gold animate-spin" />
                    ) : (
                      <UploadCloud className="w-3 h-3 text-gold" />
                    )}
                    <span>{enq.deposit_screenshot_url ? "Replace" : "Upload Receipt"}</span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      disabled={uploadingDepositId === enq.id}
                      className="hidden"
                      onChange={(e) => handleUploadReceipt(e, enq)}
                    />
                  </label>
                  {enq.payment.accountingCheck?.badge && (
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border truncate max-w-[105px] ${
                        enq.payment.accountingCheck.badge.variant === "danger"
                          ? "bg-rose-100 text-rose-800 border-rose-300"
                          : enq.payment.accountingCheck.badge.variant === "warning"
                          ? "bg-amber-100 text-amber-900 border-amber-300"
                          : enq.payment.accountingCheck.badge.variant === "info"
                          ? "bg-blue-100 text-blue-900 border-blue-300"
                          : "bg-emerald-100 text-emerald-800 border-emerald-300"
                      }`}
                      title={enq.payment.accountingCheck.notes}
                    >
                      {enq.payment.accountingCheck.badge.label}
                    </span>
                  )}
                </div>

                {/* Compact Bank Reference + Actions */}
                <div className="space-y-2 pt-1 border-t border-line/60">
                  <input
                    type="text"
                    placeholder="Bank ref (e.g. NIP / FDL-...)"
                    value={bankRefs[enq.id] || ""}
                    onChange={(e) =>
                      setBankRefs((prev) => ({ ...prev, [enq.id]: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-line font-body text-[11px] text-deep focus:border-gold focus:outline-none bg-cream/40"
                  />

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isProcessingId === enq.id}
                      onClick={() => handleVerifyDeposit(enq)}
                      className="flex-1 inline-flex items-center justify-center gap-1 bg-deep hover:bg-brown text-warm-white font-body text-[10px] uppercase tracking-wider font-semibold py-1.5 rounded-lg transition-all disabled:opacity-50"
                    >
                      {isProcessingId === enq.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Check className="w-3 h-3 text-gold" />
                      )}
                      <span>Verify</span>
                    </button>

                    <button
                      type="button"
                      disabled={isProcessingId === enq.id}
                      onClick={() => handleRejectDeposit(enq)}
                      className="px-2.5 py-1.5 border border-line hover:border-red-400 text-red-600 font-body text-[10px] uppercase tracking-wider font-semibold rounded-lg transition-colors"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* High-Resolution Zoom Lightbox */}
      {mounted && zoomedReceiptUrl && createPortal(
        <div
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex flex-col items-center justify-center p-2.5 sm:p-4 md:p-6 animate-in fade-in duration-200"
          onClick={() => setZoomedReceiptUrl(null)}
        >
          <div
            className="relative max-w-4xl max-h-[94vh] bg-warm-white rounded-2xl overflow-hidden shadow-2xl border border-line flex flex-col w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 sm:px-5 sm:py-3.5 border-b border-line bg-cream/70">
              <div className="flex items-center gap-2 min-w-0">
                <Eye className="w-4 h-4 text-gold shrink-0" />
                <h3 className="font-display text-sm sm:text-base font-semibold text-deep truncate">
                  High-Resolution Bank Transfer Receipt Inspector
                </h3>
              </div>
              <button
                onClick={() => setZoomedReceiptUrl(null)}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-full text-deep hover:bg-cream border border-line transition-colors flex items-center justify-center shrink-0 ml-2"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-auto max-h-[72vh] p-4 flex items-center justify-center bg-[#181411]/5">
              <img
                src={zoomedReceiptUrl}
                alt="Full Zoomed Bank Transfer Receipt"
                className="max-h-[68vh] w-auto object-contain rounded-lg shadow-sm"
              />
            </div>

            <div className="px-4 py-3 sm:px-5 border-t border-line bg-cream/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-body text-brown">
              <span>Verify: Account Name, Sender Name, Session Ref, and Date/Timestamp against your bank statement.</span>
              <button
                onClick={() => setZoomedReceiptUrl(null)}
                className="w-full sm:w-auto px-5 py-2.5 bg-deep hover:bg-gold hover:text-deep text-warm-white text-xs uppercase tracking-wider rounded-xl font-semibold transition-all text-center"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Owner Manual Deposit Verification / WhatsApp Receipt Modal */}
      {mounted && isManualModalOpen && createPortal(
        <div
          className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setIsManualModalOpen(false)}
        >
          <div
            className="bg-warm-white rounded-2xl border border-line max-w-md w-full p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h3 className="font-display text-lg text-deep font-semibold">
                  Record &amp; Verify Client Deposit
                </h3>
                <p className="text-[11px] text-muted">
                  Confirm transfer received via bank statement or upload screenshot sent on WhatsApp.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsManualModalOpen(false)}
                className="w-7 h-7 rounded-lg border border-line flex items-center justify-center text-muted hover:text-deep"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitManualVerify} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-deep mb-1">
                  Booking / Client *
                </label>
                <select
                  required
                  value={manualEnquiryId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setManualEnquiryId(id);
                    const found = manualEligible.find((m) => m.id === id);
                    if (found) setManualAmount(String(found.expectedDeposit || ""));
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs text-deep"
                >
                  <option value="">Select awaiting booking...</option>
                  {manualEligible.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.reference_code} — {m.client_name} ({m.session_type}) · Expected ₦{m.expectedDeposit.toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-deep mb-1">
                    Bank Ref *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualBankRef}
                    onChange={(e) => setManualBankRef(e.target.value)}
                    placeholder="e.g. NIP / FDL-..."
                    className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs text-deep"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-deep mb-1">
                    Amount Paid (₦)
                  </label>
                  <input
                    type="number"
                    value={manualAmount}
                    onChange={(e) => setManualAmount(e.target.value)}
                    placeholder="e.g. 224000"
                    className="w-full px-3 py-2 rounded-lg border border-line bg-white text-xs text-deep"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-deep mb-1">
                  Upload Transfer Receipt (Optional)
                </label>
                <label className="w-full px-3 py-2.5 rounded-lg border border-dashed border-line hover:border-gold bg-cream/40 text-xs font-semibold text-deep flex items-center justify-center gap-2 cursor-pointer">
                  {isUploadingManual ? (
                    <Loader2 className="w-4 h-4 animate-spin text-gold" />
                  ) : (
                    <UploadCloud className="w-4 h-4 text-gold" />
                  )}
                  <span>
                    {isUploadingManual
                      ? "Uploading..."
                      : manualReceiptUrl
                      ? "Receipt Attached (Click to Replace)"
                      : "Upload Screenshot from Client"}
                  </span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    disabled={isUploadingManual}
                    className="hidden"
                    onChange={handleManualReceiptUpload}
                  />
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-line text-xs font-semibold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingManual}
                  className="px-5 py-2 rounded-lg bg-deep text-warm-white hover:bg-gold hover:text-deep text-xs font-semibold disabled:opacity-50"
                >
                  {isSubmittingManual ? "Confirming..." : "Confirm Deposit & Lock Slot"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
