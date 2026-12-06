"use client";

import React, { useState, useEffect } from "react";
import {
  Printer,
  Plus,
  Trash2,
  Mail,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  DollarSign,
  ExternalLink,
  Loader2,
  Image as ImageIcon,
  Users,
  Sparkles,
  X,
} from "lucide-react";
import {
  computeAdditionalPeopleDayOf,
  getFamilyExtraPictureRate,
  type StudioConfig,
} from "@/lib/studio-config";
import type { DayOfChargeItem } from "@/lib/types";

interface EnquiryFinanceAndChargesPanelProps {
  enquiryId: string;
  referenceCode: string;
  sessionType: string;
  locationType?: string;
  locationDetail?: string | null;
  answers?: Record<string, any>;
  agreedPrice: number;
  depositAmount: number;
  balanceDue: number;
  customQuote?: boolean;
  emailLogs?: Array<{
    email_type: string;
    status: string;
    attempt_count?: number;
    resend_count?: number;
    last_error?: string | null;
    sent_at?: string | null;
  }>;
  onUpdated?: (patch: {
    agreed_price: number;
    deposit_amount: number;
    balance_amount: number;
    answers: Record<string, any>;
  }) => void;
}

export function EnquiryFinanceAndChargesPanel({
  enquiryId,
  referenceCode,
  sessionType,
  locationType,
  locationDetail,
  answers = {},
  agreedPrice,
  depositAmount,
  balanceDue,
  customQuote,
  emailLogs: initialLogs = [],
  onUpdated,
}: EnquiryFinanceAndChargesPanelProps) {
  const [config, setConfig] = useState<StudioConfig | null>(null);
  const [bespokeInput, setBespokeInput] = useState<string>(agreedPrice > 0 ? String(agreedPrice) : "");
  const [savingBespoke, setSavingBespoke] = useState(false);

  // Day-of charges state
  const [preset, setPreset] = useState<"additional_people" | "extra_pictures" | "lateness" | "custom">(
    sessionType === "family" ? "additional_people" : "extra_pictures"
  );
  const [actualHeadcount, setActualHeadcount] = useState<number>(
    Number(answers.peopleCount || 2) + 1
  );
  const [extraPicCount, setExtraPicCount] = useState<number>(1);
  const [latenessHours, setLatenessHours] = useState<number>(1);
  const [customLabel, setCustomLabel] = useState("");
  const [customAmount, setCustomAmount] = useState("");
  const [chargeNote, setChargeNote] = useState("");
  const [savingCharge, setSavingCharge] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Email log & resend state
  const [emailLogs, setEmailLogs] = useState(initialLogs);
  const [resendingType, setResendingType] = useState<string | null>(null);
  const [moodLightboxOpen, setMoodLightboxOpen] = useState(false);

  useEffect(() => {
    fetch(`/api/config?_t=${Date.now()}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.config) setConfig(d.config);
      })
      .catch(() => {});

    fetch(`/api/admin/bookings/email-resend?enquiryId=${encodeURIComponent(enquiryId)}&_t=${Date.now()}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.lifecycle)) {
          setEmailLogs(d.lifecycle);
        }
      })
      .catch(() => {});
  }, [enquiryId]);

  if (!config) {
    return (
      <div className="p-4 rounded-2xl border border-line bg-warm-white text-xs text-muted flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-gold" />
        <span>Loading booking financials &amp; studio rules...</span>
      </div>
    );
  }

  const charges: DayOfChargeItem[] = Array.isArray(answers.day_of_charges)
    ? answers.day_of_charges
    : [];

  const bookedPeopleCount = Number(answers.peopleCount || config.family.tierAMin);
  const peoplePreview = computeAdditionalPeopleDayOf({
    bookedPeopleCount,
    actualHeadcount,
    packageIdOrName: answers.packageId || answers.packageName,
    config,
  });

  const nonFamilyPicAddon =
    (config.addOns || []).find(
      (a) => a.kind === "per_image" && a.sessionType === sessionType && Number(a.price) > 0
    ) ||
    (config.addOns || []).find(
      (a) => a.kind === "per_image" && a.sessionType === "all" && Number(a.price) > 0
    ) ||
    (config.addOns || []).find((a) => a.kind === "per_image" && Number(a.price) > 0);
  const extraPicRate =
    sessionType === "family"
      ? getFamilyExtraPictureRate(bookedPeopleCount, config)
      : Number(nonFamilyPicAddon?.price || 0);

  const latenessCalcAmount = config.latenessFeePerHour
    ? config.latenessFeeAmount * Math.max(1, latenessHours)
    : config.latenessFeeAmount;

  async function handleSaveBespokePrice() {
    const num = Number(bespokeInput);
    if (!Number.isFinite(num) || num < 0) return;
    setSavingBespoke(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fetch("/api/admin/bookings/charges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enquiryId,
          action: "set_bespoke_price",
          bespokeTotal: num,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update quote");
      setActionSuccess(`Quote price updated to ₦${Number(data.agreed_price).toLocaleString()}.`);
      onUpdated?.(data);
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setSavingBespoke(false);
    }
  }

  async function handleAddCharge() {
    if (!config) {
      setActionError("Studio pricing configuration is still loading.");
      return;
    }
    setSavingCharge(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      let label = "";
      let amount = 0;
      let note = chargeNote.trim();
      let meta: Record<string, any> | undefined;

      if (preset === "additional_people") {
        if (peoplePreview.manualQuoteRequired) {
          throw new Error(
            `Actual headcount (${actualHeadcount}) exceeds ${config.family.tierBMax}. Use "Custom Charge" to enter a manual quote.`
          );
        }
        if (peoplePreview.amount <= 0) {
          throw new Error("Actual headcount must exceed booked count to add a surcharge.");
        }
        label = peoplePreview.label;
        amount = peoplePreview.amount;
        note = note || peoplePreview.note;
        meta = { bookedPeopleCount, actualHeadcount, mode: peoplePreview.mode };
      } else if (preset === "extra_pictures") {
        const count = Math.max(1, Math.round(extraPicCount));
        label = `Extra Edited Pictures (${count}x @ ₦${extraPicRate.toLocaleString()})`;
        amount = count * extraPicRate;
        note = note || `Selected on session day (${answers.familyTierLabel || sessionType})`;
        meta = { count, rate: extraPicRate };
      } else if (preset === "lateness") {
        label = config.latenessFeePerHour
          ? `Lateness Fee (${latenessHours}h past ${config.gracePeriodMinutes}m grace)`
          : `Lateness Fee (Past ${config.gracePeriodMinutes}m grace period)`;
        amount = latenessCalcAmount;
        note = note || "Payable with balance on session day";
      } else {
        label = customLabel.trim();
        amount = Number(customAmount);
        if (!label || !Number.isFinite(amount) || amount < 0) {
          throw new Error("Enter a valid charge label and ₦ amount.");
        }
      }

      const res = await fetch("/api/admin/bookings/charges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enquiryId,
          action: "add_charge",
          charge: { label, amount, note, preset, meta },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add charge");
      setCustomLabel("");
      setCustomAmount("");
      setChargeNote("");
      setActionSuccess(`Added "${label}" (₦${amount.toLocaleString()}) to balance due.`);
      onUpdated?.(data);
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setSavingCharge(false);
    }
  }

  async function handleRemoveCharge(chargeId: string) {
    setActionError(null);
    try {
      const res = await fetch("/api/admin/bookings/charges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enquiryId, action: "remove_charge", chargeId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove charge");
      onUpdated?.(data);
    } catch (e: any) {
      setActionError(e.message);
    }
  }

  async function handleResendEmail(emailType: "deposit_confirmed" | "session_complete") {
    setResendingType(emailType);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fetch("/api/admin/bookings/email-resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enquiryId, emailType }),
      });
      const data = await res.json();
      if (Array.isArray(data.lifecycle)) setEmailLogs(data.lifecycle);
      if (!res.ok) throw new Error(data.error || "Failed to resend email");
      setActionSuccess(`Manually resent "${emailType.replace("_", " ")}" email to client & Osemene.`);
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setResendingType(null);
    }
  }

  const invoiceUrl = `/api/booking/document?ref=${encodeURIComponent(referenceCode)}&type=invoice`;
  const receiptUrl = `/api/booking/document?ref=${encodeURIComponent(referenceCode)}&type=receipt`;

  return (
    <div className="space-y-4">
      {/* 1. Complete Entered Booking Fields */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#FBF9F6] border border-line space-y-3 text-xs font-body">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[10px] font-mono uppercase font-bold text-gold tracking-wider">
            Complete Client Booking Details
          </span>
          <div className="flex items-center gap-2">
            <a
              href={invoiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-deep text-warm-white hover:bg-gold hover:text-deep text-[11px] font-semibold transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Invoice</span>
            </a>
            <a
              href={receiptUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-line bg-warm-white hover:border-gold text-deep text-[11px] font-semibold transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-gold" />
              <span>Official Receipt</span>
            </a>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
          <div>
            <span className="text-[10px] uppercase font-mono text-muted block">Package</span>
            <strong className="text-deep">{answers.packageName || (sessionType === "not-sure" ? "Bespoke Consultation" : "Standard")}</strong>
          </div>
          <div>
            <span className="text-[10px] uppercase font-mono text-muted block">People &amp; Tier</span>
            <strong className="text-deep">
              {answers.peopleCount
                ? `${answers.peopleCount} people (${answers.familyTierLabel || sessionType})`
                : "Not specified"}
            </strong>
          </div>
          <div>
            <span className="text-[10px] uppercase font-mono text-muted block">Outfit Count</span>
            <strong className="text-deep">
              {answers.outfitCount || answers.outfits || 1} outfit(s)
            </strong>
          </div>
          <div className="col-span-2 sm:col-span-3">
            <span className="text-[10px] uppercase font-mono text-muted block">Outfits Planned / Colours</span>
            <span className="text-deep">{answers.outfitsText || "Not provided"}</span>
          </div>
          <div className="col-span-2 sm:col-span-2">
            <span className="text-[10px] uppercase font-mono text-muted block">Session Location</span>
            <span className="text-deep font-medium">
              {locationType === "home" || answers.locationType === "home"
                ? `Home Session · ${answers.locationDetail || locationDetail || ""}`
                : `Studio · ${locationDetail || answers.locationDetail || config.studioLocationNote}`}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-mono text-muted block">Image Sharing Privacy</span>
            <span className="text-deep font-semibold">
              {answers.privacyChoice === "no"
                ? `No sharing (Private${Number(answers.privacyFee || 0) > 0 ? ` · +₦${Number(answers.privacyFee).toLocaleString()}` : " · ₦0"})`
                : "Yes (Sharing allowed)"}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-mono text-muted block mb-1">Mood Board / Inspiration</span>
            {answers.moodBoardUrl ? (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMoodLightboxOpen(true)}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-line bg-warm-white hover:border-gold text-xs font-semibold text-deep transition-colors"
                >
                  {(/^(https?:|\/api\/|data:image\/)/i).test(String(answers.moodBoardUrl)) ? (
                    <img
                      src={String(answers.moodBoardUrl)}
                      alt="Client mood board"
                      className="w-6 h-6 rounded object-cover border border-line"
                    />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 text-gold" />
                  )}
                  <span>View Inspiration Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const src = String(answers.moodBoardUrl);
                    if (src.startsWith("data:")) {
                      const match = src.match(/^data:([^;]+);base64,(.+)$/);
                      if (match) {
                        const bin = atob(match[2]);
                        const bytes = new Uint8Array(bin.length);
                        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                        const blobUrl = URL.createObjectURL(new Blob([bytes], { type: match[1] }));
                        window.open(blobUrl, "_blank", "noopener,noreferrer");
                        return;
                      }
                    }
                    window.open(src, "_blank", "noopener,noreferrer");
                  }}
                  title="Open in new tab"
                  className="p-1.5 rounded-lg border border-line bg-warm-white hover:border-gold text-muted hover:text-deep transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <span className="text-muted">None attached</span>
            )}
          </div>

          {moodLightboxOpen && answers.moodBoardUrl && (
            <div
              onClick={() => setMoodLightboxOpen(false)}
              className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative max-w-2xl w-full bg-warm-white rounded-2xl p-3 border border-line shadow-2xl space-y-2"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-deep">Client Mood Board Inspiration</span>
                  <button
                    type="button"
                    onClick={() => setMoodLightboxOpen(false)}
                    className="p-1 rounded-lg hover:bg-cream text-muted hover:text-deep"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <img
                  src={String(answers.moodBoardUrl)}
                  alt="Client Mood Board Full View"
                  className="w-full max-h-[75vh] object-contain rounded-xl bg-black/5"
                />
              </div>
            </div>
          )}
          <div className="col-span-2">
            <span className="text-[10px] uppercase font-mono text-muted block">Terms Agreement Record</span>
            <span className="text-deep">
              {answers.termsVersion ? `Agreed Terms v${answers.termsVersion}` : "Legacy / Pre-v2"}
              {answers.termsAgreedAt
                ? ` · ${new Date(answers.termsAgreedAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}`
                : ""}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Bespoke Quote Price Control (Always editable for Bespoke or custom quotes) */}
      {(customQuote || sessionType === "not-sure" || agreedPrice === 0) && (
        <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-300/80 space-y-2.5 text-xs">
          <div className="flex items-center gap-2 text-amber-900 font-bold uppercase tracking-wider text-[10px] font-mono">
            <Sparkles className="w-3.5 h-3.5 text-amber-700" />
            <span>Set Quoted Total Amount (Bespoke / Custom Quote)</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              value={bespokeInput}
              onChange={(e) => setBespokeInput(e.target.value)}
              placeholder="Enter agreed total e.g. 350000"
              className="flex-1 px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-mono text-deep outline-none focus:border-deep"
            />
            <button
              type="button"
              disabled={savingBespoke}
              onClick={handleSaveBespokePrice}
              className="px-4 py-2 rounded-xl bg-deep text-warm-white hover:bg-gold hover:text-deep text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {savingBespoke ? "Saving..." : "Set Quote (70% Deposit)"}
            </button>
          </div>
        </div>
      )}

      {/* 3. Day-of Charges Manager */}
      <div className="p-4 sm:p-5 rounded-2xl bg-warm-white border border-line space-y-3 text-xs font-body">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase font-bold text-deep tracking-wider flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 text-gold" />
            Day-of Extra Charges (Added to Shoot-Day Balance Due: ₦{balanceDue.toLocaleString()})
          </span>
        </div>

        {/* Existing Charges List */}
        {charges.length > 0 && (
          <div className="space-y-1.5">
            {charges.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-cream/60 border border-line"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-deep truncate">{c.label}</div>
                  {c.note && <div className="text-[11px] text-muted truncate">{c.note}</div>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono font-bold text-deep">+₦{Number(c.amount).toLocaleString()}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCharge(c.id)}
                    className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg"
                    title="Remove charge"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Preset Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {[
            { id: "additional_people", label: "Additional People (Family)" },
            { id: "extra_pictures", label: "Extra Edited Pictures" },
            { id: "lateness", label: "Lateness Fee" },
            { id: "custom", label: "Custom Charge" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPreset(tab.id as any)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-colors ${
                preset === tab.id
                  ? "bg-deep text-warm-white border-deep"
                  : "bg-cream/60 text-brown border-line hover:border-gold"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Preset Inputs */}
        <div className="p-3 rounded-xl bg-cream/40 border border-line space-y-2.5">
          {preset === "additional_people" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <label className="font-semibold text-deep flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-gold" />
                  Actual headcount on shoot day (Booked: {bookedPeopleCount})
                </label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={actualHeadcount}
                  onChange={(e) => setActualHeadcount(Number(e.target.value) || 1)}
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono text-center font-bold"
                />
              </div>
              <div className="text-[11px] text-brown/90 bg-white p-2.5 rounded-lg border border-line/70">
                {peoplePreview.manualQuoteRequired ? (
                  <span className="text-rose-700 font-semibold">{peoplePreview.note}</span>
                ) : (
                  <>
                    <strong>{peoplePreview.label}:</strong> ₦{peoplePreview.amount.toLocaleString()} — {peoplePreview.note}
                  </>
                )}
              </div>
            </div>
          )}

          {preset === "extra_pictures" && (
            <div className="flex items-center justify-between gap-3">
              <label className="font-semibold text-deep">
                Extra edited pictures (₦{extraPicRate.toLocaleString()} each)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={extraPicCount}
                  onChange={(e) => setExtraPicCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono text-center font-bold"
                />
                <span className="font-mono font-bold text-deep">
                  = ₦{(extraPicCount * extraPicRate).toLocaleString()}
                </span>
              </div>
            </div>
          )}

          {preset === "lateness" && (
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold text-deep">
                Lateness after {config.gracePeriodMinutes}-minute grace period
                {config.latenessFeePerHour ? ` (₦${config.latenessFeeAmount.toLocaleString()}/hr)` : " (Flat fee)"}
              </span>
              <div className="flex items-center gap-2">
                {config.latenessFeePerHour && (
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={latenessHours}
                    onChange={(e) => setLatenessHours(Math.max(1, Number(e.target.value) || 1))}
                    className="w-16 px-2 py-1 rounded-lg border border-line bg-white font-mono text-center"
                  />
                )}
                <span className="font-mono font-bold text-deep">
                  ₦{latenessCalcAmount.toLocaleString()}
                </span>
              </div>
            </div>
          )}

          {preset === "custom" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Charge label (e.g., Home overtime 1h)"
                className="px-3 py-2 rounded-lg border border-line bg-white text-xs outline-none focus:border-gold"
              />
              <input
                type="number"
                min={0}
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                placeholder="Amount in ₦ (e.g. 15000)"
                className="px-3 py-2 rounded-lg border border-line bg-white text-xs font-mono outline-none focus:border-gold"
              />
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={chargeNote}
              onChange={(e) => setChargeNote(e.target.value)}
              placeholder="Optional note for invoice (e.g. approved on set)..."
              className="flex-1 px-3 py-1.5 rounded-lg border border-line bg-white text-xs outline-none focus:border-gold"
            />
            <button
              type="button"
              disabled={savingCharge}
              onClick={handleAddCharge}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-deep text-warm-white hover:bg-gold hover:text-deep font-semibold text-xs transition-colors disabled:opacity-50"
            >
              {savingCharge ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Add Charge</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4. Lifecycle Emails Log & Deliberate Resend */}
      <div className="p-4 sm:p-5 rounded-2xl bg-warm-white border border-line space-y-3 text-xs font-body">
        <div className="flex items-center gap-2 text-[10px] font-mono uppercase font-bold text-deep tracking-wider">
          <Mail className="w-3.5 h-3.5 text-gold" />
          <span>Lifecycle Emails Status &amp; Manual Resend</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            { key: "deposit_confirmed" as const, label: "Deposit Confirmed & Invoice" },
            { key: "session_complete" as const, label: "Session Complete & Receipt" },
          ].map((rule) => {
            const log = emailLogs.find((l) => l.email_type === rule.key);
            const status = log?.status || "not_triggered";
            return (
              <div
                key={rule.key}
                className="p-3 rounded-xl border border-line bg-cream/30 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-deep truncate">{rule.label}</div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[10px] font-mono">
                    {status === "sent" ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                        <CheckCircle2 className="w-3 h-3" /> SENT
                      </span>
                    ) : status === "failed" ? (
                      <span className="inline-flex items-center gap-1 text-rose-700 font-bold">
                        <AlertCircle className="w-3 h-3" /> FAILED
                      </span>
                    ) : status === "pending" ? (
                      <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                        <Clock className="w-3 h-3" /> PENDING
                      </span>
                    ) : (
                      <span className="text-muted">Not sent yet</span>
                    )}
                    {log?.sent_at && (
                      <span className="text-muted">
                        · {new Date(log.sent_at).toLocaleDateString("en-NG")}
                      </span>
                    )}
                    {Number(log?.resend_count || 0) > 0 && (
                      <span className="text-muted">· {log?.resend_count} resend(s)</span>
                    )}
                  </div>
                  {log?.last_error && (
                    <div className="text-[10px] text-rose-700 truncate mt-0.5" title={log.last_error}>
                      {log.last_error}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={resendingType === rule.key}
                  onClick={() => handleResendEmail(rule.key)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-warm-white hover:border-gold text-[11px] font-semibold text-deep shrink-0 disabled:opacity-50"
                >
                  {resendingType === rule.key ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3 text-gold" />
                  )}
                  <span>Resend email</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {actionError}
        </div>
      )}
      {actionSuccess && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {actionSuccess}
        </div>
      )}
    </div>
  );
}
