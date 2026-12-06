"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  Clock,
  FileText,
  Receipt,
  ShieldCheck,
  Trash2,
  X,
  Phone,
  Mail,
  MapPin,
  Loader2,
  CheckCircle2,
  XCircle,
  ExternalLink,
} from "lucide-react";
import type { EnquiryRecord } from "@/lib/types";
import { extractDateAndSlotWAT } from "@/lib/booking-time";

type KanbanEnquiry = EnquiryRecord & {
  client_name?: string;
  whatsapp?: string;
  client_email?: string;
};

interface AdminBooking {
  id: string;
  enquiry_id: string;
  shoot_start: string;
  shoot_end: string;
  location_type: string;
  location_detail: string | null;
  status: string;
  enquiry_stage?: string;
  source?: string;
  reference_code: string;
  session_type: string;
  purpose_text: string;
  agreed_price: number;
  deposit_percent?: number;
  deposit_expected?: number;
  deposit_recorded: number;
  balance_due: number;
  bank_reference: string | null;
  payment_status?: string | null;
  line_items?: Array<{ id?: string; label: string; detail?: string; amount: number }>;
  answers?: Record<string, any>;
  client: {
    id: string;
    name: string;
    whatsapp: string;
    email: string | null;
  };
  created_at: string;
}

interface UnifiedPipelineItem {
  id: string;
  enquiryId: string;
  bookingId?: string;
  referenceCode: string;
  clientName: string;
  clientEmail?: string | null;
  whatsapp?: string;
  sessionTitle: string;
  sessionType: string;
  stage: string;
  bookingStatus?: string;
  source: string;
  shootStart?: string | null;
  selectedDate?: string | null;
  timeSlot?: string | null;
  locationDetail?: string | null;
  agreedPrice: number;
  depositPercent: number;
  depositAmount: number;
  balanceDue: number;
  paymentStatus?: string | null;
  bankReference?: string | null;
  lineItems: Array<{ id?: string; label: string; detail?: string; amount: number }>;
  createdAt: string;
}

const STAGE_BADGES: Record<string, { label: string; cls: string }> = {
  enquiry: { label: "ENQUIRY", cls: "bg-slate-100 text-slate-700" },
  agreed_to_price: { label: "PRICE AGREED", cls: "bg-amber-100 text-amber-800" },
  held: { label: "HELD", cls: "bg-amber-100 text-amber-800" },
  deposit_reported: { label: "DEPOSIT REVIEW", cls: "bg-amber-100 text-amber-800" },
  deposit_paid: { label: "CONFIRMED", cls: "bg-emerald-100 text-emerald-700" },
  preparation: { label: "CONFIRMED · PREP", cls: "bg-emerald-100 text-emerald-700" },
  confirmed: { label: "CONFIRMED", cls: "bg-emerald-100 text-emerald-700" },
  rescheduled: { label: "RESCHEDULED", cls: "bg-blue-100 text-blue-700" },
  shot: { label: "SHOT", cls: "bg-purple-100 text-purple-700" },
  editing: { label: "RETOUCHING", cls: "bg-purple-100 text-purple-700" },
  client_review: { label: "CLIENT REVIEW", cls: "bg-indigo-100 text-indigo-700" },
  delivered: { label: "COMPLETED", cls: "bg-gray-100 text-gray-700" },
  completed: { label: "COMPLETED", cls: "bg-gray-100 text-gray-700" },
  closed: { label: "CANCELLED", cls: "bg-red-100 text-red-700" },
  lost: { label: "CANCELLED", cls: "bg-red-100 text-red-700" },
  cancelled: { label: "CANCELLED", cls: "bg-red-100 text-red-700" },
  expired: { label: "EXPIRED", cls: "bg-red-100 text-red-700" },
};

function getInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((n) => n[0])
      .join("")
      .toUpperCase() || "?"
  );
}

function getAvatarColor(name: string) {
  const colors = [
    "bg-amber-100 text-amber-800",
    "bg-blue-100 text-blue-800",
    "bg-emerald-100 text-emerald-800",
    "bg-purple-100 text-purple-800",
    "bg-rose-100 text-rose-800",
    "bg-teal-100 text-teal-800",
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash += name.charCodeAt(i);
  return colors[hash % colors.length];
}

function formatDateYMD(ymd: string) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const d = new Date(`${ymd}T12:00:00+01:00`);
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Lagos",
  });
}

function formatLongDateYMD(ymd: string) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const d = new Date(`${ymd}T12:00:00+01:00`);
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "Africa/Lagos",
  });
}

export default function StudioOverviewPage() {
  const [enquiries, setEnquiries] = useState<KanbanEnquiry[]>([]);
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedItem, setSelectedItem] = useState<UnifiedPipelineItem | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [studioLocationNote, setStudioLocationNote] = useState<string>("");
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [kanbanRes, bookingsRes, cfgRes] = await Promise.all([
        fetch(`/api/admin/kanban?_t=${Date.now()}`, { cache: "no-store" }),
        fetch(`/api/admin/bookings?_t=${Date.now()}`, { cache: "no-store" }),
        fetch(`/api/config?_t=${Date.now()}`, { cache: "no-store" }),
      ]);
      const [kanbanData, bookingsData, cfgData] = await Promise.all([
        kanbanRes.json(),
        bookingsRes.json(),
        cfgRes.json(),
      ]);
      if (Array.isArray(kanbanData.enquiries)) setEnquiries(kanbanData.enquiries);
      if (Array.isArray(bookingsData.bookings)) setBookings(bookingsData.bookings);
      if (cfgData?.config?.studioLocationNote) {
        setStudioLocationNote(cfgData.config.studioLocationNote);
      }
    } catch (err) {
      console.error("[overview fetch]", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Unified real pipeline items joining enquiries with their live booking + estimate records
  const pipelineItems: UnifiedPipelineItem[] = useMemo(() => {
    const bookingByEnquiry = new Map<string, AdminBooking>();
    for (const b of bookings) {
      if (b.enquiry_id) bookingByEnquiry.set(b.enquiry_id, b);
    }

    return enquiries
      .map((enq) => {
        const b = bookingByEnquiry.get(enq.id);
        const answers =
          (typeof enq.answers === "string" ? JSON.parse(enq.answers) : enq.answers) || {};
        const parsedSlot = b?.shoot_start
          ? extractDateAndSlotWAT(b.shoot_start, answers)
          : answers.selectedDate
          ? { date: String(answers.selectedDate), timeSlot: String(answers.timeSlot || "") }
          : null;

        const agreedPrice = Number(b?.agreed_price ?? enq.agreed_price ?? answers.agreedPrice ?? 0);
        const depositPercent = Number(b?.deposit_percent ?? enq.deposit_percent ?? 70);
        const depositAmount = Number(
          b?.deposit_recorded || b?.deposit_expected || enq.deposit_amount || 0
        );
        const balanceDue =
          b?.balance_due != null
            ? Number(b.balance_due)
            : Math.max(0, agreedPrice - depositAmount);

        return {
          id: enq.id,
          enquiryId: enq.id,
          bookingId: b?.id,
          referenceCode: enq.reference_code,
          clientName: b?.client?.name || enq.client_name || "Unknown Client",
          clientEmail: b?.client?.email ?? enq.client_email ?? null,
          whatsapp: b?.client?.whatsapp || enq.whatsapp || "",
          sessionTitle: enq.purpose_text || b?.purpose_text || enq.session_type,
          sessionType: enq.session_type,
          stage: enq.stage,
          bookingStatus: b?.status,
          source: b?.source || enq.source || "Website",
          shootStart: b?.shoot_start || null,
          selectedDate: parsedSlot?.date || null,
          timeSlot: parsedSlot?.timeSlot || null,
          locationDetail: b?.location_detail || answers.locationDetail || studioLocationNote || "Abuja",
          agreedPrice,
          depositPercent,
          depositAmount,
          balanceDue,
          paymentStatus: b?.payment_status || enq.payment?.status || null,
          bankReference: b?.bank_reference || enq.bank_reference || null,
          lineItems:
            Array.isArray(b?.line_items) && b.line_items.length > 0
              ? b.line_items
              : agreedPrice > 0
              ? [
                  {
                    label:
                      answers.packageName ||
                      enq.purpose_text ||
                      `${enq.session_type} Session`,
                    amount: agreedPrice,
                  },
                ]
              : [],
          createdAt: enq.created_at,
        };
      })
      .sort(
        (a, b) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
  }, [enquiries, bookings, studioLocationNote]);

  const depositsQueue = useMemo(
    () => pipelineItems.filter((i) => i.stage === "deposit_reported"),
    [pipelineItems]
  );

  const pendingCount = useMemo(
    () =>
      pipelineItems.filter(
        (i) =>
          ["enquiry", "agreed_to_price", "deposit_reported"].includes(i.stage) ||
          i.bookingStatus === "held"
      ).length,
    [pipelineItems]
  );

  const upcomingCount = useMemo(
    () =>
      bookings.filter((b) =>
        ["confirmed", "rescheduled", "shooting"].includes(b.status)
      ).length,
    [bookings]
  );

  const inProgressCount = useMemo(
    () =>
      pipelineItems.filter((i) =>
        ["deposit_paid", "preparation", "confirmed", "shot", "editing", "client_review"].includes(
          i.stage
        )
      ).length,
    [pipelineItems]
  );

  const completedCount = useMemo(
    () =>
      pipelineItems.filter(
        (i) => i.stage === "delivered" || i.bookingStatus === "completed"
      ).length,
    [pipelineItems]
  );

  const cancelledCount = useMemo(
    () =>
      pipelineItems.filter(
        (i) =>
          ["closed", "lost"].includes(i.stage) ||
          ["cancelled", "expired"].includes(i.bookingStatus || "")
      ).length,
    [pipelineItems]
  );

  const statCards = [
    { label: "Total Bookings", value: pipelineItems.length, href: "/studio/bookings" },
    { label: "Pending / Held", value: pendingCount, href: "/studio/deposits" },
    { label: "Upcoming", value: upcomingCount, href: "/studio/calendar" },
    { label: "In Production", value: inProgressCount, href: "/studio/pipeline" },
    { label: "Completed", value: completedCount, href: "/studio/bookings" },
    { label: "Cancelled", value: cancelledCount, href: "/studio/bookings" },
  ];

  async function handleCancelBooking(item: UnifiedPipelineItem) {
    if (!item.bookingId) return;
    setIsMutating(true);
    try {
      const res = await fetch("/api/admin/bookings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.bookingId, status: "cancelled" }),
      });
      if (res.ok) {
        setToast(`Booking ${item.referenceCode} cancelled.`);
        setTimeout(() => setToast(null), 3500);
        setConfirmCancelId(null);
        setSelectedItem(null);
        await loadData();
      }
    } catch (err) {
      console.error("[cancel booking]", err);
    } finally {
      setIsMutating(false);
    }
  }

  async function handleDeleteBooking(item: UnifiedPipelineItem) {
    setIsMutating(true);
    try {
      const param = item.bookingId
        ? `id=${encodeURIComponent(item.bookingId)}`
        : `ref=${encodeURIComponent(item.referenceCode)}`;
      const res = await fetch(`/api/admin/bookings?${param}`, { method: "DELETE" });
      if (res.ok) {
        setToast(`Removed ${item.referenceCode} from records.`);
        setTimeout(() => setToast(null), 3500);
        setSelectedItem(null);
        await loadData();
      }
    } catch (err) {
      console.error("[delete booking]", err);
    } finally {
      setIsMutating(false);
    }
  }

  function resolveBadge(item: UnifiedPipelineItem) {
    if (item.bookingStatus === "cancelled" || item.bookingStatus === "expired") {
      return STAGE_BADGES[item.bookingStatus];
    }
    if (item.bookingStatus === "completed" || item.stage === "delivered") {
      return STAGE_BADGES.delivered;
    }
    if (item.stage === "deposit_reported") {
      return STAGE_BADGES.deposit_reported;
    }
    if (item.bookingStatus === "held") {
      return STAGE_BADGES.held;
    }
    return (
      STAGE_BADGES[item.stage] ?? {
        label: item.stage.replace(/_/g, " ").toUpperCase(),
        cls: "bg-gray-100 text-gray-700",
      }
    );
  }

  const recentBookings = pipelineItems.slice(0, 10);

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#111827] tracking-tight">
            Overview
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {toast && (
            <span className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-body font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {toast}
            </span>
          )}
          <Link
            href="/studio/calendar"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-gray-200 bg-white text-[#111827] text-sm font-body font-medium hover:bg-gray-50 transition-all"
          >
            <Calendar className="w-3.5 h-3.5 text-gray-500" />
            <span>Calendar</span>
          </Link>
          <Link
            href="/studio/pipeline"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111827] text-white text-sm font-body font-medium hover:bg-[#1f2937] transition-all"
          >
            <span>Open Pipeline</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Stat Cards Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {statCards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="bg-white rounded-xl border border-gray-200 p-4 hover:border-[#C9A96E]/60 hover:shadow-xs transition-all group"
          >
            <p className="font-body text-xs text-gray-500 font-medium mb-2">{card.label}</p>
            <p className="font-display text-3xl font-semibold text-[#111827] group-hover:text-[#C9A96E] transition-colors">
              {loading ? "—" : card.value}
            </p>
          </Link>
        ))}
      </div>

      {/* Recent Bookings Pipeline */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-[#111827]">
            Recent Bookings Pipeline
          </h2>
          <Link
            href="/studio/bookings"
            className="text-xs font-body text-[#C9A96E] hover:underline font-semibold"
          >
            View all →
          </Link>
        </div>

        {loading ? (
          <div className="p-12 text-center">
            <Loader2 className="w-6 h-6 text-[#C9A96E] animate-spin mx-auto mb-3" />
            <p className="text-sm font-body text-gray-400">Loading live bookings from Neon…</p>
          </div>
        ) : recentBookings.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-body text-gray-500 font-medium">No bookings recorded yet.</p>
            <p className="text-xs font-body text-gray-400">
              Client reservations from the site or offline studio entries will appear here immediately.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {recentBookings.map((item) => {
              const badge = resolveBadge(item);
              const initials = getInitials(item.clientName);
              const avatarCls = getAvatarColor(item.clientName);
              const isCancelled =
                item.bookingStatus === "cancelled" ||
                item.bookingStatus === "expired" ||
                ["closed", "lost"].includes(item.stage);
              const isCompleted =
                item.stage === "delivered" ||
                item.stage === "closed" ||
                item.bookingStatus === "completed";
              const isConfirmedOrDone =
                ["deposit_paid", "preparation", "confirmed", "shot", "editing", "client_review", "delivered"].includes(
                  item.stage
                ) || ["confirmed", "completed", "rescheduled"].includes(item.bookingStatus || "");

              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedItem(item)}
                  className="px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-4 hover:bg-gray-50/70 transition-colors cursor-pointer"
                >
                  {/* Avatar + Client Info */}
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center font-body text-xs font-bold shrink-0 ${avatarCls}`}
                    >
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <p className="font-body text-sm font-semibold text-[#111827] truncate">
                        {item.clientName}
                      </p>
                      <p className="font-body text-xs text-gray-400 truncate">
                        {item.clientEmail || item.whatsapp || item.referenceCode}
                        {item.clientEmail && item.whatsapp ? ` · ${item.whatsapp}` : ""}
                      </p>
                    </div>
                  </div>

                  {/* Shoot Date & Time */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-start gap-2 sm:gap-3 lg:gap-0.5 min-w-[165px] shrink-0">
                    {item.selectedDate ? (
                      <>
                        <span className="inline-flex items-center gap-1.5 text-xs font-body text-gray-700 font-medium">
                          <Calendar className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                          {formatDateYMD(item.selectedDate)}
                        </span>
                        {item.timeSlot && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-body text-gray-400">
                            <Clock className="w-3.5 h-3.5 text-gray-300 shrink-0" />
                            {item.timeSlot}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-xs font-body text-gray-400">Date pending</span>
                    )}
                  </div>

                  {/* Session + Agreed Price */}
                  <div className="flex flex-col shrink-0 min-w-[170px] max-w-[240px]">
                    <span className="font-body text-xs font-medium text-[#111827] truncate">
                      {item.sessionTitle}
                    </span>
                    <span className="font-body text-xs text-[#C9A96E] font-semibold">
                      {item.agreedPrice > 0
                        ? `₦${item.agreedPrice.toLocaleString()}`
                        : "Custom Quote"}
                    </span>
                  </div>

                  {/* Status + Inline Actions */}
                  <div
                    className="flex flex-wrap items-center gap-2 shrink-0 lg:justify-end"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-body font-bold uppercase tracking-wide ${badge.cls}`}
                    >
                      {badge.label}
                    </span>

                    {item.stage === "deposit_reported" && (
                      <Link
                        href={`/studio/deposits?ref=${encodeURIComponent(item.referenceCode)}`}
                        className="px-3 py-1.5 rounded-lg bg-[#111827] text-white text-xs font-body font-medium hover:bg-[#1f2937] transition-all inline-flex items-center gap-1.5"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Verify</span>
                      </Link>
                    )}

                    {!isCancelled && isConfirmedOrDone && (
                      <a
                        href={`/api/booking/document?ref=${encodeURIComponent(
                          item.referenceCode
                        )}&type=${
                          item.stage === "delivered" || item.bookingStatus === "completed"
                            ? "receipt"
                            : "invoice"
                        }`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-[#111827] text-white text-xs font-body font-medium hover:bg-[#1f2937] transition-all inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>
                          {item.stage === "delivered" || item.bookingStatus === "completed"
                            ? "Receipt"
                            : "Invoice"}
                        </span>
                      </a>
                    )}

                    {!isCancelled && !isCompleted && item.bookingId && (
                      confirmCancelId === item.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() => handleCancelBooking(item)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-body font-semibold hover:bg-red-700"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(null)}
                            className="px-2 py-1.5 rounded-lg text-xs font-body text-gray-500 hover:text-gray-800"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(item.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-xs font-body font-medium transition-all"
                        >
                          Cancel
                        </button>
                      )
                    )}

                    {isCancelled && (
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => handleDeleteBooking(item)}
                        title="Delete cancelled record"
                        className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pending Deposit Verification Alert */}
      {!loading && depositsQueue.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-amber-900">
              Deposits Awaiting Verification
            </h3>
            <span className="text-xs font-mono text-amber-700 font-semibold">
              {depositsQueue.length} pending
            </span>
          </div>
          <div className="space-y-2">
            {depositsQueue.map((item) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-lg border border-amber-200 px-4 py-3"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                    <p className="font-body text-sm font-semibold text-[#111827]">
                      {item.clientName} · {item.referenceCode}
                    </p>
                    {item.depositAmount > 0 && (
                      <span className="text-xs font-mono text-amber-800 font-bold">
                        Deposit: ₦{item.depositAmount.toLocaleString()} ({item.depositPercent}%)
                      </span>
                    )}
                    {item.agreedPrice > 0 && (
                      <span className="text-[11px] font-mono text-gray-500">
                        · Total ₦{item.agreedPrice.toLocaleString()}
                      </span>
                    )}
                  </div>
                  <p className="font-body text-xs text-gray-500 mt-0.5 ml-4">
                    {item.sessionTitle} · Deposit receipt uploaded.
                  </p>
                </div>
                <Link
                  href={`/studio/deposits?ref=${encodeURIComponent(item.referenceCode)}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111827] text-white text-xs font-body font-semibold hover:bg-[#1f2937] transition-all shrink-0"
                >
                  <span>Verify &amp; Confirm</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SleekNails-inspired Slide-Over Booking Details Drawer */}
      {mounted &&
        selectedItem &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex justify-end">
            <div
              className="fixed inset-0 bg-black/35 backdrop-blur-[2px] animate-in fade-in duration-150"
              onClick={() => setSelectedItem(null)}
            />
            <aside className="relative w-full max-w-md bg-white h-full shadow-2xl border-l border-gray-200 z-10 flex flex-col animate-in slide-in-from-right duration-200">
              {/* Drawer Header */}
              <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between">
                <h2 className="font-display text-xl font-semibold text-[#111827]">
                  Booking Details
                </h2>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {/* Reference Number */}
                <div className="space-y-1.5">
                  <span className="block font-body text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Reference Number
                  </span>
                  <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-between">
                    <span className="font-mono text-sm font-bold text-[#111827]">
                      {selectedItem.referenceCode}
                    </span>
                    <span className="text-[11px] font-body text-gray-500">
                      {selectedItem.source}
                    </span>
                  </div>
                </div>

                {/* Customer Information */}
                <div className="space-y-1.5">
                  <span className="block font-body text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Customer Information
                  </span>
                  <div className="p-4 rounded-xl bg-gray-50 border border-gray-100 space-y-1.5">
                    <p className="font-body text-sm font-semibold text-[#111827]">
                      {selectedItem.clientName}
                    </p>
                    {selectedItem.clientEmail && (
                      <p className="font-body text-xs text-gray-500 flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-gray-400" />
                        <span>{selectedItem.clientEmail}</span>
                      </p>
                    )}
                    {selectedItem.whatsapp && (
                      <p className="font-body text-xs text-gray-500 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-gray-400" />
                        <span>{selectedItem.whatsapp}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Appointment */}
                <div className="space-y-1.5">
                  <span className="block font-body text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Appointment
                  </span>
                  <div className="p-4 rounded-xl bg-gray-50 border border-gray-100 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="font-body text-sm font-semibold text-[#111827]">
                        {selectedItem.selectedDate
                          ? formatLongDateYMD(selectedItem.selectedDate)
                          : "Date Not Scheduled"}
                      </p>
                      <p className="font-body text-xs text-gray-500">
                        {selectedItem.timeSlot ? `${selectedItem.timeSlot} WAT` : "Time slot pending"}
                      </p>
                      {selectedItem.locationDetail && (
                        <p className="font-body text-[11px] text-gray-400 flex items-center gap-1 pt-1">
                          <MapPin className="w-3 h-3 text-gray-400" />
                          <span>{selectedItem.locationDetail}</span>
                        </p>
                      )}
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-body font-bold uppercase tracking-wide shrink-0 ${
                        resolveBadge(selectedItem).cls
                      }`}
                    >
                      {resolveBadge(selectedItem).label}
                    </span>
                  </div>
                </div>

                {/* Services & Estimate Breakdown */}
                <div className="space-y-1.5">
                  <span className="block font-body text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Services
                  </span>
                  <div className="rounded-xl bg-gray-50 border border-gray-100 divide-y divide-gray-200/70">
                    {selectedItem.lineItems.length > 0 ? (
                      selectedItem.lineItems.map((li, idx) => (
                        <div key={li.id || idx} className="p-3.5 flex items-start justify-between gap-3">
                          <div>
                            <p className="font-body text-xs font-semibold text-[#111827]">
                              {li.label}
                            </p>
                            {li.detail && (
                              <p className="font-body text-[11px] text-gray-500 mt-0.5">
                                {li.detail}
                              </p>
                            )}
                          </div>
                          <span className="font-body text-xs font-semibold text-[#111827] shrink-0">
                            ₦{Number(li.amount || 0).toLocaleString()}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="p-3.5 flex items-center justify-between">
                        <span className="font-body text-xs font-semibold text-[#111827]">
                          {selectedItem.sessionTitle}
                        </span>
                        <span className="font-body text-xs text-gray-500">Custom Quote</span>
                      </div>
                    )}

                    {/* Payment Totals */}
                    {selectedItem.agreedPrice > 0 && (
                      <div className="p-3.5 space-y-1.5 bg-white/60 rounded-b-xl">
                        <div className="flex items-center justify-between text-xs font-body">
                          <span className="text-gray-500">Total Agreed</span>
                          <span className="font-bold text-[#111827]">
                            ₦{selectedItem.agreedPrice.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs font-body">
                          <span className="text-gray-500">
                            Deposit ({selectedItem.depositPercent}%)
                          </span>
                          <span className="font-semibold text-emerald-700">
                            ₦{selectedItem.depositAmount.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs font-body">
                          <span className="text-gray-500">Shoot-Day Balance</span>
                          <span className="font-semibold text-[#C9A96E]">
                            ₦{selectedItem.balanceDue.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Drawer Footer */}
              <div className="p-5 border-t border-gray-100 bg-gray-50/70 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={`/api/booking/document?ref=${encodeURIComponent(
                      selectedItem.referenceCode
                    )}&type=invoice`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-gray-200 bg-white text-[#111827] hover:bg-gray-100 text-xs font-body font-semibold transition-all"
                  >
                    <FileText className="w-3.5 h-3.5 text-gray-500" />
                    <span>View Invoice</span>
                  </a>
                  <a
                    href={`/api/booking/document?ref=${encodeURIComponent(
                      selectedItem.referenceCode
                    )}&type=receipt`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#111827] text-white hover:bg-[#1f2937] text-xs font-body font-semibold transition-all"
                  >
                    <Receipt className="w-3.5 h-3.5 text-[#C9A96E]" />
                    <span>View Receipt</span>
                  </a>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <Link
                    href={`/book?ref=${encodeURIComponent(selectedItem.referenceCode)}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 text-xs font-body text-gray-500 hover:text-[#111827]"
                  >
                    <span>Client Portal</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                  {selectedItem.bookingId &&
                    selectedItem.bookingStatus !== "cancelled" &&
                    selectedItem.bookingStatus !== "completed" && (
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => handleCancelBooking(selectedItem)}
                        className="inline-flex items-center gap-1 text-xs font-body font-semibold text-red-600 hover:text-red-700"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancel Booking</span>
                      </button>
                    )}
                </div>
              </div>
            </aside>
          </div>,
          document.body
        )}
    </div>
  );
}
