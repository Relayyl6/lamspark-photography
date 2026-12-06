"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Unlock,
  CheckCircle2,
  Plus,
  Loader2,
  X,
  Globe,
  UserCheck,
  Ban,
  ExternalLink,
} from "lucide-react";
import { extractDateAndSlotWAT } from "@/lib/booking-time";
import { normalizeSlotKey } from "@/lib/studio-config";

interface LiveSessionOption {
  slug: string;
  title: string;
  fromPrice: number | null;
  promoPrice: number | null;
  priceOverride: number | null;
  depositPercent: number;
  packageTiers?: Array<{ id: string; name: string; price: number | null }>;
}

interface AdminBookingSummary {
  id: string;
  enquiry_id: string;
  shoot_start: string;
  status: string;
  source?: string;
  reference_code: string;
  session_type: string;
  purpose_text: string;
  agreed_price: number;
  answers?: Record<string, any>;
  client: {
    id: string;
    name: string;
    whatsapp: string;
    email: string | null;
  };
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function normalizeSlot(s: string): string {
  return normalizeSlotKey(s);
}

function normalizeDate(d: string): string {
  return (d || "").trim().slice(0, 10);
}

function getTodayWAT(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
}

function formatDayHeading(ymd: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const d = new Date(`${ymd}T12:00:00+01:00`);
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "Africa/Lagos",
  });
}

function isOfflineSource(source?: string): boolean {
  const s = (source || "").toLowerCase();
  return (
    s.includes("offline") ||
    s.includes("walk-in") ||
    s.includes("phone") ||
    s.includes("studio direct") ||
    s.includes("studio admin")
  );
}

export function StudioCalendarManager() {
  const todayStr = useMemo(() => getTodayWAT(), []);
  const [currentDate, setCurrentDate] = useState(() => {
    const [y, m] = getTodayWAT().split("-").map((v) => parseInt(v, 10));
    return new Date(y, m - 1, 1);
  });
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => getTodayWAT());
  const [slotFilter, setSlotFilter] = useState<"all" | "website" | "offline" | "locked">("all");

  // Live backend state
  const [bookedSlots, setBookedSlots] = useState<any[]>([]);
  const [lockedSlots, setLockedSlots] = useState<any[]>([]);
  const [blockedDays, setBlockedDays] = useState<string[]>([]);
  const [adminBookings, setAdminBookings] = useState<AdminBookingSummary[]>([]);
  const [liveSessions, setLiveSessions] = useState<LiveSessionOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isActionPending, setIsActionPending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  // Unified SleekNails Modal: Lock Slot / Add Offline Client
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<"offline" | "block">("offline");
  const [modalDate, setModalDate] = useState<string>(() => getTodayWAT());
  const [timeSlots, setTimeSlots] = useState<string[]>([]);
  const [modalSlot, setModalSlot] = useState<string>("");

  useEffect(() => {
    fetch(`/api/config?_t=${Date.now()}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.config?.bookableSlots)) {
          const list = d.config.bookableSlots.map((s: any) => String(s.id || s.label));
          setTimeSlots(list);
          setModalSlot((prev) => prev || list[0] || "");
        }
      })
      .catch(() => {});
  }, []);
  const [blockScope, setBlockScope] = useState<"slot" | "day">("slot");
  const [blockReason, setBlockReason] = useState("");

  // Offline client booking form (uses live DB sessions + editable price)
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [selectedPackageId, setSelectedPackageId] = useState<string>("");
  const [agreedPriceInput, setAgreedPriceInput] = useState<string>("");
  const [markConfirmed, setMarkConfirmed] = useState<boolean>(true);
  const [notes, setNotes] = useState("");
  const [isSubmittingModal, setIsSubmittingModal] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const monthParam = `${currentDate.getFullYear()}-${pad(currentDate.getMonth() + 1)}`;

  const loadCalendarData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [availRes, bookingsRes, sessionsRes] = await Promise.all([
        fetch(`/api/availability?month=${monthParam}&_t=${Date.now()}`, {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        }),
        fetch(`/api/admin/bookings?_t=${Date.now()}`, { cache: "no-store" }),
        fetch(`/api/admin/sessions?_t=${Date.now()}`, { cache: "no-store" }),
      ]);

      const [availData, bookingsData, sessionsData] = await Promise.all([
        availRes.json(),
        bookingsRes.json(),
        sessionsRes.json(),
      ]);

      if (availData.success) {
        setBookedSlots(availData.bookedSlots || []);
        setLockedSlots(availData.lockedSlots || []);
        setBlockedDays(availData.blockedDays || []);
      }
      if (Array.isArray(bookingsData.bookings)) {
        setAdminBookings(bookingsData.bookings);
      }
      if (Array.isArray(sessionsData.sessions)) {
        setLiveSessions(sessionsData.sessions);
        if (!selectedSlug && sessionsData.sessions.length > 0) {
          const first = sessionsData.sessions[0] as LiveSessionOption;
          setSelectedSlug(first.slug);
          const defaultRate = first.promoPrice ?? first.priceOverride ?? first.fromPrice ?? 0;
          setAgreedPriceInput(defaultRate ? String(defaultRate) : "");
          if (first.packageTiers && first.packageTiers.length > 0) {
            setSelectedPackageId(first.packageTiers[0].id);
            if (first.packageTiers[0].price != null) {
              setAgreedPriceInput(String(first.packageTiers[0].price));
            }
          }
        }
      }
    } catch (err) {
      console.error("Failed to load studio calendar data", err);
    } finally {
      setIsLoading(false);
    }
  }, [monthParam, selectedSlug]);

  useEffect(() => {
    loadCalendarData();
  }, [loadCalendarData]);

  // Update default agreed price when session or package changes
  const activeSession = useMemo(
    () => liveSessions.find((s) => s.slug === selectedSlug) || liveSessions[0],
    [liveSessions, selectedSlug]
  );

  function handleSessionChange(newSlug: string) {
    setSelectedSlug(newSlug);
    const s = liveSessions.find((x) => x.slug === newSlug);
    if (!s) return;
    if (s.packageTiers && s.packageTiers.length > 0) {
      setSelectedPackageId(s.packageTiers[0].id);
      const pPrice = s.packageTiers[0].price ?? s.promoPrice ?? s.priceOverride ?? s.fromPrice;
      setAgreedPriceInput(pPrice != null ? String(pPrice) : "");
    } else {
      setSelectedPackageId("");
      const base = s.promoPrice ?? s.priceOverride ?? s.fromPrice;
      setAgreedPriceInput(base != null ? String(base) : "");
    }
  }

  function handlePackageChange(pkgId: string) {
    setSelectedPackageId(pkgId);
    const pkg = activeSession?.packageTiers?.find((p) => p.id === pkgId);
    if (pkg && pkg.price != null) {
      setAgreedPriceInput(String(pkg.price));
    }
  }

  function openModal(tab: "offline" | "block", date = selectedDateStr, slot = timeSlots[0] || "", scope: "slot" | "day" = "slot") {
    setModalTab(tab);
    setModalDate(date);
    setModalSlot(slot);
    setBlockScope(scope);
    setBlockReason("");
    setIsModalOpen(true);
  }

  // Build map from (normalizedDate + normalizedSlot) -> real AdminBookingSummary
  const bookingByDateSlot = useMemo(() => {
    const map = new Map<string, AdminBookingSummary>();
    for (const b of adminBookings) {
      if (["cancelled", "expired"].includes(b.status)) continue;
      const parsed = extractDateAndSlotWAT(b.shoot_start, b.answers || {});
      if (parsed.date && parsed.timeSlot) {
        map.set(`${normalizeDate(parsed.date)}|${normalizeSlot(parsed.timeSlot)}`, b);
      }
    }
    return map;
  }, [adminBookings]);

  // Live month metrics
  const monthStats = useMemo(() => {
    const monthBookings = adminBookings.filter((b) => {
      if (["cancelled", "expired"].includes(b.status)) return false;
      const parsed = extractDateAndSlotWAT(b.shoot_start, b.answers || {});
      return normalizeDate(parsed.date).startsWith(monthParam);
    });
    const offlineCount = monthBookings.filter((b) => isOfflineSource(b.source)).length;
    const websiteCount = monthBookings.length - offlineCount;
    const monthLockedSlots = lockedSlots.filter((l) =>
      normalizeDate(l.date).startsWith(monthParam)
    ).length;
    const monthBlockedDays = blockedDays.filter((d) =>
      normalizeDate(typeof d === "string" ? d : (d as any).date).startsWith(monthParam)
    ).length;

    return {
      totalThisMonth: monthBookings.length + monthLockedSlots,
      websiteBookings: websiteCount,
      offlineWalkins: offlineCount,
      lockedBlocked: monthLockedSlots + monthBlockedDays,
    };
  }, [adminBookings, lockedSlots, blockedDays, monthParam]);

  // Execute slot lock / unlock
  const handleSlotAction = async (
    action: "lock_slot" | "unlock_slot",
    dateStr: string,
    timeSlot: string,
    reason?: string
  ) => {
    setIsActionPending(true);
    try {
      const res = await fetch("/api/admin/calendar-locks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          date: dateStr,
          timeSlot,
          reason: reason || "Studio Unavailable",
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage(
          action === "lock_slot"
            ? `${timeSlot} on ${dateStr} locked`
            : `${timeSlot} on ${dateStr} reopened`
        );
        setTimeout(() => setStatusMessage(null), 3000);
        try {
          Object.keys(sessionStorage).forEach((k) => {
            if (k.startsWith("lamsparks_avail_")) sessionStorage.removeItem(k);
          });
        } catch {}
        await loadCalendarData();
      } else {
        alert(data.error || "Action failed");
      }
    } catch (err: any) {
      alert("Error: " + err.message);
    } finally {
      setIsActionPending(false);
    }
  };

  // Block / Unblock entire day
  const handleDayAction = async (action: "block_day" | "unblock_day", dateStr: string, reason?: string) => {
    setIsActionPending(true);
    try {
      const res = await fetch("/api/admin/calendar-locks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          date: dateStr,
          reason: reason || "Studio Closed",
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage(
          action === "block_day" ? `${dateStr} marked closed` : `${dateStr} reopened`
        );
        setTimeout(() => setStatusMessage(null), 3000);
        await loadCalendarData();
      } else {
        alert(data.error || "Action failed");
      }
    } catch (err: any) {
      alert("Error: " + err.message);
    } finally {
      setIsActionPending(false);
    }
  };

  // Submit unified modal
  async function handleModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsSubmittingModal(true);
    try {
      if (modalTab === "block") {
        if (blockScope === "day") {
          await handleDayAction("block_day", modalDate, blockReason || "Studio Unavailable");
        } else {
          await handleSlotAction("lock_slot", modalDate, modalSlot, blockReason || "Studio Unavailable");
        }
        setSelectedDateStr(modalDate);
        setIsModalOpen(false);
        return;
      }

      // Offline Client Booking tab
      const fullName = `${firstName.trim()} ${lastName.trim()}`.trim() || "Walk-in Client";
      if (!phone.trim()) {
        alert("Please provide the client's WhatsApp/phone number.");
        setIsSubmittingModal(false);
        return;
      }

      const numericPrice = agreedPriceInput.trim()
        ? parseInt(agreedPriceInput.replace(/[^0-9]/g, ""), 10)
        : undefined;

      const selectedPkg = activeSession?.packageTiers?.find((p) => p.id === selectedPackageId);

      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientName: fullName,
          whatsappPhone: phone.trim(),
          clientEmail: email.trim() || undefined,
          sessionType: selectedSlug || activeSession?.slug || "toddler",
          packageId: selectedPackageId || undefined,
          packageName: selectedPkg?.name || undefined,
          selectedDate: modalDate,
          timeSlot: modalSlot,
          source: "Studio Offline / Walk-in",
          priceAgreed: true,
          offlineConfirmed: markConfirmed,
          agreedPriceOverride: Number.isFinite(numericPrice) ? numericPrice : undefined,
          answers: {
            purpose: `${activeSession?.title || selectedSlug || "Studio"} Session`,
            packageId: selectedPackageId || undefined,
            packageName: selectedPkg?.name || undefined,
            selectedDate: modalDate,
            timeSlot: modalSlot,
            notes: notes.trim() || "Booked directly at studio / phone",
          },
        }),
      });

      const data = await res.json();
      if (data.success) {
        setStatusMessage(`Offline booking ${data.referenceCode} saved!`);
        setTimeout(() => setStatusMessage(null), 3500);
        setIsModalOpen(false);
        setFirstName("");
        setLastName("");
        setPhone("");
        setEmail("");
        setNotes("");
        setSelectedDateStr(modalDate);
        await loadCalendarData();
      } else {
        alert(data.error || "Failed to save offline booking");
      }
    } catch (err: any) {
      alert("Error: " + err.message);
    } finally {
      setIsSubmittingModal(false);
    }
  }

  // Month navigation
  const prevMonth = () =>
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  const nextMonth = () =>
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  const jumpToToday = () => {
    const [y, m] = todayStr.split("-").map((v) => parseInt(v, 10));
    setCurrentDate(new Date(y, m - 1, 1));
    setSelectedDateStr(todayStr);
  };

  const monthHeader = currentDate.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  // Month grid cells
  const calendarDays = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const days: Array<{
      dateStr: string;
      dayNum: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      isBlocked: boolean;
      websiteCount: number;
      offlineCount: number;
      lockedCount: number;
    }> = [];

    for (let i = 0; i < firstDay; i++) {
      days.push({
        dateStr: "",
        dayNum: 0,
        isCurrentMonth: false,
        isToday: false,
        isBlocked: false,
        websiteCount: 0,
        offlineCount: 0,
        lockedCount: 0,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${pad(month + 1)}-${pad(d)}`;
      const isBlocked = blockedDays.some(
        (b) => normalizeDate(typeof b === "string" ? b : (b as any).date) === normalizeDate(dateStr)
      );

      // Count bookings per day from real adminBookings + bookedSlots
      const dayAdminBookings = adminBookings.filter((b) => {
        if (["cancelled", "expired"].includes(b.status)) return false;
        const parsed = extractDateAndSlotWAT(b.shoot_start, b.answers || {});
        return normalizeDate(parsed.date) === normalizeDate(dateStr);
      });

      const offlineCount = dayAdminBookings.filter((b) => isOfflineSource(b.source)).length;
      const websiteCount = dayAdminBookings.length - offlineCount;
      const dayLocks = lockedSlots.filter((l) => normalizeDate(l.date) === normalizeDate(dateStr));

      days.push({
        dateStr,
        dayNum: d,
        isCurrentMonth: true,
        isToday: dateStr === todayStr,
        isBlocked,
        websiteCount,
        offlineCount,
        lockedCount: dayLocks.length,
      });
    }

    return days;
  }, [currentDate, adminBookings, lockedSlots, blockedDays, todayStr]);

  const isCurrentDayBlocked = blockedDays.some(
    (b) => normalizeDate(typeof b === "string" ? b : (b as any).date) === normalizeDate(selectedDateStr)
  );

  // Build slot cards for selected day (standard slots + any non-standard booked/locked slots on that day)
  const dayScheduleItems = useMemo(() => {
    const seenNorm = new Set<string>();
    const allSlotNames: string[] = [];

    for (const ts of timeSlots) {
      seenNorm.add(normalizeSlot(ts));
      allSlotNames.push(ts);
    }

    // Add any custom off-grid booked or locked slot times for this day
    for (const [key, b] of Array.from(bookingByDateSlot.entries())) {
      const [d] = key.split("|");
      if (d === normalizeDate(selectedDateStr)) {
        const parsed = extractDateAndSlotWAT(b.shoot_start, b.answers || {});
        if (parsed.timeSlot && !seenNorm.has(normalizeSlot(parsed.timeSlot))) {
          seenNorm.add(normalizeSlot(parsed.timeSlot));
          allSlotNames.push(parsed.timeSlot);
        }
      }
    }
    for (const l of lockedSlots) {
      if (normalizeDate(l.date) === normalizeDate(selectedDateStr)) {
        if (l.timeSlot && !seenNorm.has(normalizeSlot(l.timeSlot))) {
          seenNorm.add(normalizeSlot(l.timeSlot));
          allSlotNames.push(l.timeSlot);
        }
      }
    }

    return allSlotNames
      .map((slot) => {
        const key = `${normalizeDate(selectedDateStr)}|${normalizeSlot(slot)}`;
        const adminBooking = bookingByDateSlot.get(key) || null;
        const availBooked = bookedSlots.find(
          (b) =>
            normalizeDate(b.date) === normalizeDate(selectedDateStr) &&
            normalizeSlot(b.timeSlot) === normalizeSlot(slot)
        );
        const locked = lockedSlots.find(
          (l) =>
            normalizeDate(l.date) === normalizeDate(selectedDateStr) &&
            normalizeSlot(l.timeSlot) === normalizeSlot(slot)
        );

        const isOffline = adminBooking ? isOfflineSource(adminBooking.source) : false;
        const kind: "offline" | "website" | "locked" | "open" = adminBooking || availBooked
          ? isOffline
            ? "offline"
            : "website"
          : locked
          ? "locked"
          : "open";

        return {
          slot,
          kind,
          adminBooking,
          availBooked,
          locked,
        };
      })
      .filter((row) => {
        if (slotFilter === "all") return true;
        return row.kind === slotFilter;
      });
  }, [selectedDateStr, bookingByDateSlot, bookedSlots, lockedSlots, slotFilter]);

  return (
    <div className="space-y-6">
      {/* Top Action Strip & Toast */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {statusMessage ? (
          <div className="px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-body font-semibold flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{statusMessage}</span>
          </div>
        ) : (
          <div />
        )}

        <button
          type="button"
          onClick={() => openModal("offline", selectedDateStr, timeSlots[0] || "")}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#111827] text-white hover:bg-[#1f2937] text-xs sm:text-sm font-body font-semibold transition-all shadow-xs"
        >
          <Lock className="w-3.5 h-3.5 text-[#C9A96E]" />
          <span>Lock Slot / Add Offline Client</span>
        </button>
      </div>

      {/* 4 SleekNails KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-5">
          <span className="font-body text-[10px] uppercase tracking-wider font-bold text-gray-500 block mb-2">
            Total This Month
          </span>
          <span className="font-display text-3xl font-semibold text-[#111827]">
            {isLoading ? "—" : monthStats.totalThisMonth}
          </span>
        </div>

        <div className="bg-blue-50/60 rounded-xl border border-blue-100 p-4 sm:p-5">
          <span className="font-body text-[10px] uppercase tracking-wider font-bold text-blue-700 flex items-center gap-1.5 mb-2">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
            Website Bookings
          </span>
          <span className="font-display text-3xl font-semibold text-blue-700">
            {isLoading ? "—" : monthStats.websiteBookings}
          </span>
        </div>

        <div className="bg-emerald-50/60 rounded-xl border border-emerald-100 p-4 sm:p-5">
          <span className="font-body text-[10px] uppercase tracking-wider font-bold text-emerald-700 flex items-center gap-1.5 mb-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
            Offline / Walk-Ins
          </span>
          <span className="font-display text-3xl font-semibold text-emerald-700">
            {isLoading ? "—" : monthStats.offlineWalkins}
          </span>
        </div>

        <div className="bg-amber-50/60 rounded-xl border border-amber-100 p-4 sm:p-5">
          <span className="font-body text-[10px] uppercase tracking-wider font-bold text-amber-800 flex items-center gap-1.5 mb-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
            Locked / Blocked
          </span>
          <span className="font-display text-3xl font-semibold text-amber-800">
            {isLoading ? "—" : monthStats.lockedBlocked}
          </span>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Month Calendar Grid */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-200 p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#111827]">{monthHeader}</h2>
              <button
                type="button"
                onClick={jumpToToday}
                className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-xs font-body font-medium text-gray-700 transition-colors"
              >
                Today
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={prevMonth}
                className="w-8 h-8 rounded-full border border-gray-200 hover:bg-gray-100 flex items-center justify-center text-gray-600 transition-colors"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={nextMonth}
                className="w-8 h-8 rounded-full border border-gray-200 hover:bg-gray-100 flex items-center justify-center text-gray-600 transition-colors"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-2 text-center">
            {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((d) => (
              <span key={d} className="text-[10px] font-body uppercase font-bold tracking-wider text-gray-400">
                {d}
              </span>
            ))}
          </div>

          {/* Calendar Day Tiles */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {calendarDays.map((cd, idx) => {
              if (!cd.isCurrentMonth) {
                return <div key={`empty-${idx}`} className="aspect-square" />;
              }

              const isSelected = selectedDateStr === cd.dateStr;
              const totalCount = cd.websiteCount + cd.offlineCount;

              return (
                <button
                  key={cd.dateStr}
                  type="button"
                  onClick={() => setSelectedDateStr(cd.dateStr)}
                  className={`aspect-square rounded-xl p-1.5 sm:p-2 flex flex-col justify-between border text-left transition-all relative ${
                    isSelected
                      ? "bg-[#111827] text-white border-[#111827] shadow-sm"
                      : cd.isBlocked
                      ? "bg-red-50 text-red-700 border-red-200"
                      : "bg-white text-[#111827] border-gray-200 hover:border-gray-300 hover:bg-gray-50/70"
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="font-body text-xs sm:text-sm font-semibold">{cd.dayNum}</span>
                    {cd.isToday && (
                      <span
                        className={`hidden sm:inline-block px-1.5 py-0.5 rounded text-[8px] font-body font-bold uppercase tracking-wider ${
                          isSelected ? "bg-white/20 text-white" : "bg-gray-900 text-white"
                        }`}
                      >
                        TODAY
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center gap-1">
                      {cd.websiteCount > 0 && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-blue-500"
                          title={`${cd.websiteCount} website booking(s)`}
                        />
                      )}
                      {cd.offlineCount > 0 && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-emerald-500"
                          title={`${cd.offlineCount} offline booking(s)`}
                        />
                      )}
                      {cd.lockedCount > 0 && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-amber-500"
                          title={`${cd.lockedCount} locked slot(s)`}
                        />
                      )}
                      {cd.isBlocked && (
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500" title="Day Closed" />
                      )}
                    </div>
                    {totalCount > 0 && (
                      <span
                        className={`text-[10px] font-mono font-semibold ${
                          isSelected ? "text-white/80" : "text-gray-400"
                        }`}
                      >
                        {totalCount}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Day Schedule Panel */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-200 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-gray-100">
            <div>
              <span className="font-body text-[10px] uppercase tracking-wider font-bold text-gray-400 block">
                Day Schedule
              </span>
              <h3 className="font-display text-xl font-semibold text-[#111827] mt-0.5">
                {formatDayHeading(selectedDateStr)}
              </h3>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isCurrentDayBlocked ? (
                <button
                  type="button"
                  disabled={isActionPending}
                  onClick={() => handleDayAction("unblock_day", selectedDateStr)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-xs font-body font-semibold transition-all"
                >
                  <Unlock className="w-3 h-3" />
                  <span>Reopen Day</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openModal("block", selectedDateStr, timeSlots[0] || "", "day")}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 text-xs font-body font-semibold transition-all"
                >
                  <Lock className="w-3 h-3" />
                  <span>Lock Day</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => openModal("block", selectedDateStr, timeSlots[0] || "", "slot")}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#111827] text-white hover:bg-[#1f2937] text-xs font-body font-semibold transition-all"
              >
                <Plus className="w-3 h-3" />
                <span>Lock Slot</span>
              </button>
            </div>
          </div>

          {isCurrentDayBlocked && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-body text-red-700 flex items-center gap-2">
              <Ban className="w-4 h-4 shrink-0" />
              <span>This entire day is currently closed to online bookings.</span>
            </div>
          )}

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "all", label: "All Slots" },
              { id: "website", label: "Website" },
              { id: "offline", label: "Offline" },
              { id: "locked", label: "Locked" },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setSlotFilter(pill.id as any)}
                className={`px-3 py-1 rounded-lg text-xs font-body font-medium transition-all ${
                  slotFilter === pill.id
                    ? "bg-[#111827] text-white font-semibold"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Slot Cards */}
          <div className="space-y-2.5">
            {dayScheduleItems.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-dashed border-gray-200 text-xs font-body text-gray-400">
                No slots matching this filter on {selectedDateStr}.
              </div>
            ) : (
              dayScheduleItems.map(({ slot, kind, adminBooking, availBooked, locked }) => {
                if (kind === "offline" && adminBooking) {
                  return (
                    <div
                      key={slot}
                      className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-emerald-700" />
                          <span className="font-body text-xs font-bold text-[#111827]">{slot}</span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-body font-semibold">
                            <UserCheck className="w-3 h-3" />
                            Offline Client
                          </span>
                        </div>
                        <Link
                          href="/studio/bookings"
                          className="text-xs font-body text-gray-500 hover:text-[#111827] inline-flex items-center gap-1"
                        >
                          <span>Manage</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-body text-sm font-semibold text-[#111827]">
                            {adminBooking.client.name}
                          </p>
                          <p className="font-body text-xs text-gray-500">
                            {adminBooking.purpose_text || adminBooking.session_type}
                          </p>
                        </div>
                        <span className="font-body text-sm font-bold text-[#C9A96E]">
                          ₦{Number(adminBooking.agreed_price || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  );
                }

                if (kind === "website") {
                  return (
                    <div
                      key={slot}
                      className="p-4 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-blue-700" />
                          <span className="font-body text-xs font-bold text-[#111827]">{slot}</span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-body font-semibold">
                            <Globe className="w-3 h-3" />
                            Website Booking
                          </span>
                        </div>
                        <Link
                          href="/studio/bookings"
                          className="text-xs font-body text-blue-700 hover:underline inline-flex items-center gap-1"
                        >
                          <span>{adminBooking?.reference_code || availBooked?.referenceCode || "View"}</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-body text-sm font-semibold text-[#111827]">
                            {adminBooking?.client?.name || "Booked Client"}
                          </p>
                          <p className="font-body text-xs text-gray-500">
                            {adminBooking?.purpose_text || availBooked?.sessionType || "Session"}
                          </p>
                        </div>
                        {adminBooking?.agreed_price != null && (
                          <span className="font-body text-sm font-bold text-[#C9A96E]">
                            ₦{Number(adminBooking.agreed_price).toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                }

                if (kind === "locked" && locked) {
                  return (
                    <div
                      key={slot}
                      className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/50 flex items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-amber-700" />
                          <span className="font-body text-xs font-bold text-[#111827]">{slot}</span>
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-body font-semibold">
                            Locked
                          </span>
                        </div>
                        <p className="font-body text-xs text-amber-900/80 pl-5">
                          {locked.reason || "Studio Reserved"}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isActionPending}
                        onClick={() => handleSlotAction("unlock_slot", selectedDateStr, slot)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-emerald-50 text-xs font-body font-semibold text-gray-700 hover:text-emerald-700 transition-all"
                      >
                        <Unlock className="w-3 h-3" />
                        <span>Unlock</span>
                      </button>
                    </div>
                  );
                }

                // Open Online Slot
                return (
                  <div
                    key={slot}
                    className="p-3.5 rounded-xl border border-gray-200 bg-white flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <Clock className="w-3.5 h-3.5 text-gray-400" />
                      <span className="font-body text-xs font-semibold text-[#111827]">{slot}</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-body font-semibold">
                        Open Online
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openModal("offline", selectedDateStr, slot)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-body font-medium text-gray-700 transition-all"
                    >
                      <Lock className="w-3 h-3 text-gray-400" />
                      <span>Lock</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* SleekNails Lock Slot / Add Offline Client Modal */}
      {mounted &&
        isModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[100] bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl border border-gray-200 max-w-lg w-full p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-150 my-auto">
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-xl font-semibold text-[#111827]">
                    Lock Slot / Add Offline Client
                  </h3>
                  <p className="font-body text-xs text-gray-500 mt-0.5">
                    Locked slots are immediately blocked from online customer booking.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Segmented Tabs */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-gray-100">
                <button
                  type="button"
                  onClick={() => setModalTab("offline")}
                  className={`py-2 rounded-lg text-xs font-body font-semibold transition-all ${
                    modalTab === "offline"
                      ? "bg-white text-[#111827] shadow-xs"
                      : "text-gray-500 hover:text-[#111827]"
                  }`}
                >
                  Offline Client Booking
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab("block")}
                  className={`py-2 rounded-lg text-xs font-body font-semibold transition-all ${
                    modalTab === "block"
                      ? "bg-white text-[#111827] shadow-xs"
                      : "text-gray-500 hover:text-[#111827]"
                  }`}
                >
                  Block Time / Unavailable
                </button>
              </div>

              <form onSubmit={handleModalSubmit} className="space-y-4">
                {/* Date & Time Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-body text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                      Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={modalDate}
                      onChange={(e) => setModalDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-body text-[#111827] focus:outline-none focus:border-[#111827]"
                    />
                  </div>
                  {(modalTab === "offline" || blockScope === "slot") && (
                    <div>
                      <label className="block font-body text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                        Time Slot *
                      </label>
                      <select
                        value={modalSlot}
                        onChange={(e) => setModalSlot(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-body text-[#111827] focus:outline-none focus:border-[#111827]"
                      >
                        {timeSlots.map((ts) => (
                          <option key={ts} value={ts}>
                            {ts}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {modalTab === "block" ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block font-body text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                        Lock Scope
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setBlockScope("slot")}
                          className={`py-2 px-3 rounded-lg border text-xs font-body font-semibold transition-all ${
                            blockScope === "slot"
                              ? "border-[#111827] bg-gray-50 text-[#111827]"
                              : "border-gray-200 text-gray-500"
                          }`}
                        >
                          Single Time Slot
                        </button>
                        <button
                          type="button"
                          onClick={() => setBlockScope("day")}
                          className={`py-2 px-3 rounded-lg border text-xs font-body font-semibold transition-all ${
                            blockScope === "day"
                              ? "border-[#111827] bg-gray-50 text-[#111827]"
                              : "border-gray-200 text-gray-500"
                          }`}
                        >
                          Entire Day Closed
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block font-body text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                        Reason
                      </label>
                      <textarea
                        rows={2}
                        placeholder="e.g. Private VIP Shoot, Equipment Maintenance, Personal Day"
                        value={blockReason}
                        onChange={(e) => setBlockReason(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-body text-[#111827] focus:outline-none focus:border-[#111827]"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Client Details */}
                    <div className="space-y-2">
                      <span className="block font-body text-[10px] font-bold uppercase tracking-wider text-gray-500">
                        Client Details
                      </span>
                      <div className="grid grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          required
                          placeholder="First Name"
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-body text-[#111827] focus:outline-none focus:border-[#111827]"
                        />
                        <input
                          type="text"
                          placeholder="Last Name"
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-body text-[#111827] focus:outline-none focus:border-[#111827]"
                        />
                        <input
                          type="tel"
                          required
                          placeholder="WhatsApp / Phone *"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-body text-[#111827] focus:outline-none focus:border-[#111827]"
                        />
                        <input
                          type="email"
                          placeholder="Email Address (Optional)"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-body text-[#111827] focus:outline-none focus:border-[#111827]"
                        />
                      </div>
                    </div>

                    {/* Service & Pricing from Live DB */}
                    <div className="space-y-2.5">
                      <span className="block font-body text-[10px] font-bold uppercase tracking-wider text-gray-500">
                        Session &amp; Agreed Investment
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-body text-gray-600 mb-1">
                            Session Experience
                          </label>
                          <select
                            value={selectedSlug}
                            onChange={(e) => handleSessionChange(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-body text-[#111827] focus:outline-none focus:border-[#111827]"
                          >
                            {liveSessions.map((st) => (
                              <option key={st.slug} value={st.slug}>
                                {st.title}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-body text-gray-600 mb-1">
                            Agreed Price (₦)
                          </label>
                          <input
                            type="number"
                            min={0}
                            placeholder="Live session rate"
                            value={agreedPriceInput}
                            onChange={(e) => setAgreedPriceInput(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-body text-[#111827] focus:outline-none focus:border-[#111827]"
                          />
                        </div>
                      </div>

                      {activeSession?.packageTiers && activeSession.packageTiers.length > 0 && (
                        <div>
                          <label className="block text-[11px] font-body text-gray-600 mb-1">
                            Collection Tier
                          </label>
                          <select
                            value={selectedPackageId}
                            onChange={(e) => handlePackageChange(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-body text-[#111827] focus:outline-none focus:border-[#111827]"
                          >
                            {activeSession.packageTiers.map((pkg) => (
                              <option key={pkg.id} value={pkg.id}>
                                {pkg.name} {pkg.price != null ? `(₦${pkg.price.toLocaleString()})` : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <label className="flex items-center gap-2 text-xs font-body text-gray-600 cursor-pointer pt-0.5">
                        <input
                          type="checkbox"
                          checked={markConfirmed}
                          onChange={(e) => setMarkConfirmed(e.target.checked)}
                          className="rounded border-gray-300 text-[#111827]"
                        />
                        <span>Confirm slot immediately (deposit paid / studio walk-in)</span>
                      </label>

                      <textarea
                        rows={2}
                        placeholder="Notes (e.g. Booked via WhatsApp, cash deposit paid)"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-body text-[#111827] focus:outline-none focus:border-[#111827]"
                      />
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-gray-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-body font-medium text-gray-500 hover:text-gray-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingModal}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#111827] text-white hover:bg-[#1f2937] text-xs font-body font-semibold transition-all disabled:opacity-50"
                  >
                    {isSubmittingModal && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {modalTab === "block"
                        ? blockScope === "day"
                          ? "Close Entire Day"
                          : "Lock Time Slot"
                        : "Save Offline Booking"}
                    </span>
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
