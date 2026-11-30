"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Receipt } from "lucide-react";
import type { EnquiryRecord } from "@/lib/types";

// Kanban API returns extra joined fields not on the base type
type KanbanEnquiry = EnquiryRecord & {
  client_name?: string;
  whatsapp?: string;
  client_email?: string;
};

// Status badge config
const STATUS_CONFIG: Record<string, { label: string; cls: string }> = {
  held: { label: "HELD", cls: "bg-amber-100 text-amber-700" },
  deposit_reported: { label: "PENDING", cls: "bg-amber-100 text-amber-700" },
  deposit_confirmed: { label: "CONFIRMED", cls: "bg-green-100 text-green-700" },
  agreed_to_price: { label: "AGREED", cls: "bg-blue-100 text-blue-700" },
  shoot_ready: { label: "UPCOMING", cls: "bg-blue-100 text-blue-700" },
  shoot_day: { label: "SHOOT DAY", cls: "bg-purple-100 text-purple-700" },
  post_production: { label: "POST", cls: "bg-purple-100 text-purple-700" },
  delivered: { label: "COMPLETED", cls: "bg-gray-100 text-gray-600" },
  closed: { label: "CANCELLED", cls: "bg-red-100 text-red-600" },
};

function getInitials(name: string) {
  return name
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
}

function getAvatarColor(name: string) {
  const colors = [
    "bg-amber-100 text-amber-700",
    "bg-blue-100 text-blue-700",
    "bg-green-100 text-green-700",
    "bg-purple-100 text-purple-700",
    "bg-rose-100 text-rose-700",
    "bg-teal-100 text-teal-700",
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash += name.charCodeAt(i);
  return colors[hash % colors.length];
}

function formatCreated(dateStr: string | null | undefined) {
  if (!dateStr) return "TBD";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Lagos",
  });
}

export default function StudioOverviewPage() {
  const [enquiries, setEnquiries] = useState<KanbanEnquiry[]>([]);
  const [bookingsCount, setBookingsCount] = useState<number>(0);
  const [inboxCount, setInboxCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetch("/api/admin/kanban").then((r) => r.json()),
      fetch("/api/admin/bookings").then((r) => r.json()),
      fetch("/api/admin/inbox").then((r) => r.json()),
    ])
      .then(([kanbanData, bookingsData, inboxData]) => {
        if (kanbanData.enquiries) setEnquiries(kanbanData.enquiries);
        if (bookingsData.bookings) setBookingsCount(bookingsData.bookings.length);
        if (Array.isArray(inboxData.conversations)) setInboxCount(inboxData.conversations.length);
      })
      .catch((err) => console.error("[overview fetch]", err))
      .finally(() => setLoading(false));
  }, []);

  const depositsQueue = enquiries.filter((e) => e.stage === "deposit_reported");
  const activeLeads = enquiries.filter((e) => !["delivered", "closed"].includes(e.stage));
  const pending = enquiries.filter((e) => ["held", "deposit_reported", "agreed_to_price"].includes(e.stage));
  const completed = enquiries.filter((e) => e.stage === "delivered");
  const cancelled = enquiries.filter((e) => e.stage === "closed");

  // Recent bookings pipeline — last 8 non-closed, sorted newest first
  const recentBookings = [...enquiries]
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    .slice(0, 8);

  const statCards = [
    { label: "Total Bookings", value: enquiries.length, href: "/studio/pipeline" },
    { label: "Pending", value: pending.length, href: "/studio/deposits" },
    { label: "Upcoming", value: bookingsCount, href: "/studio/bookings" },
    { label: "Waitlist", value: inboxCount, href: "/studio/inbox" },
    { label: "Completed", value: completed.length, href: "/studio/pipeline" },
    { label: "Cancelled", value: cancelled.length, href: "/studio/pipeline" },
  ];

  return (
    <div className="space-y-8 animate-in fade-in duration-200">

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#111827] tracking-tight">
          Overview
        </h1>
        <div className="flex items-center gap-2">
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
            className="bg-white rounded-xl border border-gray-200 p-4 hover:border-[#C9A96E]/50 hover:shadow-sm transition-all group"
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
          <h2 className="font-display text-lg font-semibold text-[#111827]">Recent Bookings Pipeline</h2>
          <Link
            href="/studio/bookings"
            className="text-xs font-body text-[#C9A96E] hover:underline font-semibold"
          >
            View all →
          </Link>
        </div>

        {loading ? (
          <div className="p-12 text-center">
            <div className="w-6 h-6 border-2 border-[#C9A96E] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm font-body text-gray-400">Loading bookings…</p>
          </div>
        ) : recentBookings.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-body text-gray-400">No bookings yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {recentBookings.map((enq) => {
              const status = STATUS_CONFIG[enq.stage] ?? { label: enq.stage.toUpperCase(), cls: "bg-gray-100 text-gray-600" };
              const initials = getInitials(enq.client_name || "?");
              const avatarCls = getAvatarColor(enq.client_name || "?");
              const hasDate = false; // shoot_start is on the booking record, not on kanban enquiry

              return (
                <div
                  key={enq.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center gap-4"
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
                        {enq.client_name}
                      </p>
                      <p className="font-body text-xs text-gray-400 truncate">
                        {enq.reference_code}
                      </p>
                    </div>
                  </div>

                  {/* Date */}
                  <div className="flex items-center gap-1.5 text-xs font-body text-gray-500 shrink-0">
                    <span>Booked {formatCreated(enq.created_at)}</span>
                  </div>

                  {/* Session + Price */}
                  <div className="flex flex-col shrink-0 min-w-[140px]">
                    <span className="font-body text-xs font-medium text-[#111827] truncate">
                      {enq.purpose_text || "Session"}
                    </span>
                    {enq.agreed_price != null && (
                      <span className="font-body text-xs text-[#C9A96E] font-semibold">
                        ₦{Number(enq.agreed_price).toLocaleString()}
                      </span>
                    )}
                  </div>

                  {/* Status Badge + Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-body font-bold uppercase tracking-wide ${status.cls}`}
                    >
                      {status.label}
                    </span>

                    {enq.stage === "deposit_reported" && (
                      <Link
                        href="/studio/deposits"
                        className="px-3 py-1.5 rounded-lg bg-[#111827] text-white text-xs font-body font-medium hover:bg-[#1f2937] transition-all flex items-center gap-1"
                      >
                        <Receipt className="w-3 h-3" />
                        <span>Review</span>
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Deposit Actions Required */}
      {!loading && depositsQueue.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-amber-900">
              Deposits Awaiting Verification
            </h3>
            <span className="text-xs font-mono text-amber-600 font-semibold">
              {depositsQueue.length} pending
            </span>
          </div>
          <div className="space-y-2">
            {depositsQueue.map((enq) => (
              <div
                key={enq.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-lg border border-amber-200 px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                    <p className="font-body text-sm font-semibold text-[#111827]">
                      {enq.client_name} · {enq.reference_code}
                    </p>
                    {enq.agreed_price != null && (
                      <span className="text-xs font-mono text-amber-700 font-bold">
                        ₦{Number(enq.agreed_price).toLocaleString()}
                      </span>
                    )}
                  </div>
                  <p className="font-body text-xs text-gray-500 mt-0.5 ml-4">
                    {enq.purpose_text} · Deposit screenshot submitted.
                  </p>
                </div>
                <Link
                  href="/studio/deposits"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111827] text-white text-xs font-body font-semibold hover:bg-[#1f2937] transition-all shrink-0"
                >
                  <span>Verify & Confirm</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
