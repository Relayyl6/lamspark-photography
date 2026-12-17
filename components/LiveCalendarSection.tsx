"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ArrowRight,
  MessageCircle,
  Sparkles,
  Lock,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from "lucide-react";

interface BookedSlot {
  id: string;
  start: string;
  end: string;
  date: string;
  timeSlot: string;
  sessionType: string;
  status: string;
}

interface LockedSlot {
  date: string;
  timeSlot: string;
  reason?: string;
}

import { normalizeSlotKey, type CalendarCategoryConfig } from "@/lib/studio-config";

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function normalizeSlot(s: string): string {
  return normalizeSlotKey(s);
}

function normalizeDate(d: string): string {
  return (d || "").trim().slice(0, 10);
}

function getAbujaTodayStr(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Lagos",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().split("T")[0];
  }
}

function getAbujaInitialDates(): { monthAnchor: Date; tomorrowStr: string } {
  const todayStr = getAbujaTodayStr();
  const [y, m, d] = todayStr.split("-").map((v) => parseInt(v, 10));
  const tomorrow = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1, 12, 0, 0));
  const ty = tomorrow.getUTCFullYear();
  const tm = tomorrow.getUTCMonth();
  const td = tomorrow.getUTCDate();
  return {
    monthAnchor: new Date(Date.UTC(y, (m || 1) - 1, 1, 12, 0, 0)),
    tomorrowStr: `${ty}-${pad(tm + 1)}-${pad(td)}`,
  };
}

export function LiveCalendarSection() {
  const [categories, setCategories] = useState<CalendarCategoryConfig[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<CalendarCategoryConfig | null>(null);
  const [timeSlotsList, setTimeSlotsList] = useState<string[]>([]);
  const [currentDate, setCurrentDate] = useState<Date>(() => getAbujaInitialDates().monthAnchor);
  const [selectedDayStr, setSelectedDayStr] = useState<string>(() => getAbujaInitialDates().tomorrowStr);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);

  // Live availability data from DB
  const [bookedSlots, setBookedSlots] = useState<BookedSlot[]>([]);
  const [lockedSlots, setLockedSlots] = useState<LockedSlot[]>([]);
  const [blockedDays, setBlockedDays] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const monthParam = `${currentDate.getUTCFullYear()}-${pad(currentDate.getUTCMonth() + 1)}`;

  // Fetch live availability + DB-configured slots & categories directly from Neon
  const fetchAvailability = React.useCallback(() => {
    setIsLoading(true);
    fetch(`/api/availability?month=${monthParam}&_t=${Date.now()}`, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setBookedSlots(data.bookedSlots || []);
          setLockedSlots(data.lockedSlots || []);
          setBlockedDays(data.blockedDays || []);
          if (Array.isArray(data.bookableSlots) && data.bookableSlots.length > 0) {
            setTimeSlotsList(data.bookableSlots.map((s: any) => String(s.id || s.label)));
          }
          if (Array.isArray(data.calendarCategories) && data.calendarCategories.length > 0) {
            setCategories(data.calendarCategories);
            setSelectedCategory((prev) => prev || data.calendarCategories[0]);
          }
        }
      })
      .catch((err) => console.error("Failed to load availability:", err))
      .finally(() => setIsLoading(false));
  }, [monthParam]);

  useEffect(() => {
    // Purge any stale legacy sessionStorage cache
    try {
      Object.keys(sessionStorage).forEach((key) => {
        if (key.startsWith("lamsparks_avail_")) {
          sessionStorage.removeItem(key);
        }
      });
    } catch {}

    fetchAvailability();

    // Listen for real-time booking changes (reschedule, cancellation, hold)
    const handleAvailabilityChanged = () => {
      fetchAvailability();
    };

    window.addEventListener("lamsparks_availability_changed", handleAvailabilityChanged);
    return () => {
      window.removeEventListener("lamsparks_availability_changed", handleAvailabilityChanged);
    };
  }, [fetchAvailability]);

  // Calendar Month Navigation
  const prevMonth = () => {
    setCurrentDate((prev) => new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() - 1, 1, 12, 0, 0)));
  };

  const nextMonth = () => {
    setCurrentDate((prev) => new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() + 1, 1, 12, 0, 0)));
  };

  const monthHeader = currentDate
    .toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "Africa/Lagos",
    })
    .toUpperCase();

  // Days grid calculation
  const calendarDays = useMemo(() => {
    const year = currentDate.getUTCFullYear();
    const month = currentDate.getUTCMonth();
    const firstDay = new Date(Date.UTC(year, month, 1, 12, 0, 0)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0, 12, 0, 0)).getUTCDate();

    const days: {
      dateStr: string;
      dayNum: number;
      isCurrentMonth: boolean;
      isPast: boolean;
      isToday: boolean;
      isBlocked: boolean;
      bookedCount: number;
      openCount: number;
    }[] = [];

    const todayStr = getAbujaTodayStr();

    // Padding for prev month days
    for (let i = 0; i < firstDay; i++) {
      days.push({
        dateStr: "",
        dayNum: 0,
        isCurrentMonth: false,
        isPast: true,
        isToday: false,
        isBlocked: false,
        bookedCount: 0,
        openCount: 0,
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${pad(month + 1)}-${pad(d)}`;
      const isPast = dateStr < todayStr;
      const isToday = dateStr === todayStr;
      const isBlocked = blockedDays.includes(dateStr);

      // Count occupied slots matching configured bookable slots
      const bookedCount = timeSlotsList.filter((slot) => {
        const ns = normalizeSlot(slot);
        return (
          bookedSlots.some((b) => normalizeDate(b.date) === dateStr && normalizeSlot(b.timeSlot) === ns) ||
          lockedSlots.some((l) => normalizeDate(l.date) === dateStr && normalizeSlot(l.timeSlot) === ns)
        );
      }).length;
      const openCount = isPast || isBlocked ? 0 : Math.max(0, timeSlotsList.length - bookedCount);

      days.push({
        dateStr,
        dayNum: d,
        isCurrentMonth: true,
        isPast,
        isToday,
        isBlocked,
        bookedCount,
        openCount,
      });
    }

    return days;
  }, [currentDate, bookedSlots, lockedSlots, blockedDays, timeSlotsList]);

  // Selected date info
  const selectedDayObj = useMemo(() => {
    if (!selectedDayStr) return null;
    const [y, m, d] = selectedDayStr.split("-").map((v) => parseInt(v, 10));
    const dateObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return {
      formatted: dateObj
        .toLocaleDateString("en-US", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "Africa/Lagos",
        })
        .toUpperCase(),
      isPast: selectedDayStr < getAbujaTodayStr(),
      isBlocked: blockedDays.includes(selectedDayStr),
    };
  }, [selectedDayStr, blockedDays]);

  // Compute status for each time slot on selected date
  const slotStatuses = useMemo(() => {
    if (!selectedDayStr) return [];

    const normTargetDate = normalizeDate(selectedDayStr);

    return timeSlotsList.map((slot) => {
      const normSlot = normalizeSlot(slot);

      // Check if slot is booked by a client
      const booked = bookedSlots.find(
        (b) =>
          normalizeDate(b.date) === normTargetDate &&
          normalizeSlot(b.timeSlot) === normSlot
      );
      if (booked) {
        return {
          slot,
          status: booked.status === "held" ? "held" : "booked",
          label: booked.status === "held" ? "Held (20h)" : "Already Booked",
        };
      }

      // Check if slot is locked by studio
      const locked = lockedSlots.find(
        (l) =>
          normalizeDate(l.date) === normTargetDate &&
          normalizeSlot(l.timeSlot) === normSlot
      );
      if (locked) {
        return { slot, status: "locked", label: locked.reason || "Studio Reserved" };
      }

      if (selectedDayObj?.isPast) {
        return { slot, status: "closed", label: "Past" };
      }

      if (selectedDayObj?.isBlocked) {
        return { slot, status: "blocked", label: "Studio Closed" };
      }

      return { slot, status: "open", label: "Open" };
    });
  }, [selectedDayStr, bookedSlots, lockedSlots, selectedDayObj, timeSlotsList]);

  const openSlotCount = slotStatuses.filter((s) => s.status === "open").length;
  const bookedSlotCount = slotStatuses.filter(
    (s) => s.status === "booked" || s.status === "held" || s.status === "locked"
  ).length;

  return (
    <section id="calendar" className="w-full py-12 sm:py-20 px-4 sm:px-8 lg:px-12 xl:px-16 space-y-8 scroll-mt-20">
      {/* Bold Headline & Category Filters (No bounding box, full width) */}
      <div className="space-y-4">
        <h2 className="font-headline uppercase tracking-tight text-[#1A1410] font-black text-3xl sm:text-5xl lg:text-6xl leading-[0.95]">
          FREE OR BOOKED, <span className="text-[#C9A96E]">AT A GLANCE.</span>
        </h2>

        {/* Category Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none pt-1">
          {categories.map((cat) => {
            const isSelected = selectedCategory?.id === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  setSelectedSlot(null);
                }}
                className={`px-4 sm:px-5 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all border ${
                  isSelected
                    ? "bg-[#1A1410] text-[#FDFBF8] border-[#1A1410] shadow-sm"
                    : "bg-white text-[#6E6359] border-[#E5DECF] hover:border-[#C9A96E] hover:text-[#1A1410]"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Main 2-Column Calendar & Times Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Monthly Calendar (7 cols on Desktop) */}
          <div className="lg:col-span-7 space-y-4">
            {/* Month Header & Controls */}
            <div className="flex items-center justify-between pb-3 border-b border-[#E5DECF]">
              <h3 className="font-headline text-2xl sm:text-3xl uppercase tracking-tight text-[#1A1410] font-black">
                {monthHeader}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={prevMonth}
                  className="w-9 h-9 rounded-full bg-white border border-[#E5DECF] hover:border-[#1A1410] flex items-center justify-center text-[#1A1410] hover:bg-[#F8F4EE] transition-colors"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={nextMonth}
                  className="w-9 h-9 rounded-full bg-white border border-[#E5DECF] hover:border-[#1A1410] flex items-center justify-center text-[#1A1410] hover:bg-[#F8F4EE] transition-colors"
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Days of Week */}
            <div className="grid grid-cols-7 gap-1 text-center">
              {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((day) => (
                <span key={day} className="text-[10px] sm:text-[11px] font-mono uppercase font-bold text-[#6E6359]/80 py-1">
                  {day}
                </span>
              ))}
            </div>

            {/* Dates Grid (Square & Generous 2x Proportion) */}
            <div className="grid grid-cols-7 gap-2 sm:gap-3">
              {calendarDays.map((cd, idx) => {
                if (!cd.isCurrentMonth) {
                  return <div key={idx} className="w-full aspect-square" />;
                }

                const isSelected = selectedDayStr === cd.dateStr;

                return (
                  <button
                    key={cd.dateStr}
                    type="button"
                    disabled={cd.isPast || cd.isBlocked}
                    onClick={() => {
                      setSelectedDayStr(cd.dateStr);
                      setSelectedSlot(null);
                    }}
                    className={`w-full aspect-square rounded-2xl flex flex-col items-center justify-center relative text-sm sm:text-base md:text-lg font-semibold transition-all ${
                      isSelected
                        ? "bg-[#1A1410] text-[#FDFBF8] shadow-lg ring-2 ring-[#C9A96E] scale-[1.03]"
                        : cd.isPast || cd.isBlocked
                        ? "text-[#6E6359]/30 cursor-not-allowed bg-transparent"
                        : "bg-white hover:bg-warm-white text-[#1A1410] hover:text-[#C9A96E] border border-[#E5DECF] hover:border-[#C9A96E] shadow-xs hover:scale-[1.02]"
                    }`}
                  >
                    <span className="leading-none">{cd.dayNum}</span>

                    {/* Visual Availability Dot */}
                    {!cd.isPast && !cd.isBlocked && !isSelected && (
                      <span
                        className={`w-2 h-2 rounded-full mt-1.5 transition-colors duration-300 ${
                          isLoading && bookedSlots.length === 0
                            ? "bg-amber-400/60 animate-pulse"
                            : cd.openCount > 0
                            ? "bg-emerald-500"
                            : "bg-neutral-300"
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="pt-3 border-t border-[#E5DECF] flex items-center gap-6 text-[11px] text-[#6E6359]">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>Open Start Times</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#1A1410]" />
                <span>Selected Day</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#E5DECF]" />
                <span>Past / Studio Closed</span>
              </div>
            </div>
          </div>

          {/* Right Column: Sticky Time Slots Box (5 cols on Desktop) */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 p-6 sm:p-8 rounded-3xl bg-white border border-[#E5DECF] shadow-xs space-y-6">
            <div className="space-y-1">
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#C9A96E] font-bold block">
                {selectedCategory?.label ? selectedCategory.label.toUpperCase() : "SESSION SCHEDULE"}
              </span>
              <h3 className="font-headline text-2xl sm:text-3xl uppercase tracking-tight text-[#1A1410] font-black">
                {selectedDayObj?.formatted || "SELECT A DATE"}
              </h3>
              <p className="text-xs text-[#6E6359] pt-1">
                {selectedDayObj?.isBlocked ? (
                  <span className="text-rose-700 font-semibold">Studio is closed on this date.</span>
                ) : selectedDayObj?.isPast ? (
                  <span className="text-neutral-500">This date has already passed.</span>
                ) : (
                  <span>
                    <strong className="text-[#1A1410]">{openSlotCount} start times open</strong> · {bookedSlotCount} already reserved
                  </span>
                )}
              </p>
            </div>

            {/* Time Slot Buttons */}
            <div className="grid grid-cols-2 gap-2.5">
              {slotStatuses.map((item) => {
                const isSelected = selectedSlot === item.slot;
                const isUnavailable = item.status !== "open";

                return (
                  <button
                    key={item.slot}
                    type="button"
                    disabled={isUnavailable}
                    onClick={() => setSelectedSlot(item.slot)}
                    className={`p-3.5 rounded-2xl text-xs font-semibold transition-all flex items-center justify-between border ${
                      isSelected
                        ? "bg-[#1A1410] text-[#FDFBF8] border-[#1A1410] shadow-sm"
                        : isUnavailable
                        ? "bg-[#F8F4EE]/80 text-[#6E6359]/40 border-transparent cursor-not-allowed line-through"
                        : "bg-[#FAF7F2] text-[#1A1410] border-[#E5DECF] hover:border-[#C9A96E] hover:bg-white"
                    }`}
                  >
                    <span>{item.slot}</span>
                    {isUnavailable ? (
                      <span className="text-[9.5px] font-mono no-underline uppercase text-[#6E6359]/70">
                        {item.status === "booked"
                          ? "Booked"
                          : item.status === "held"
                          ? "Held (20h)"
                          : item.status === "locked"
                          ? "Locked"
                          : item.status === "blocked"
                          ? "Closed"
                          : "Past"}
                      </span>
                    ) : (
                      <Clock className={`w-3.5 h-3.5 ${isSelected ? "text-[#C9A96E]" : "text-[#6E6359]"}`} />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Slot Action */}
            {selectedSlot ? (
              <div className="pt-4 border-t border-[#E5DECF] space-y-3 animate-in fade-in">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#6E6359]">Selected Appointment:</span>
                  <span className="font-bold text-[#1A1410]">
                    {selectedSlot} · {selectedDayStr}
                  </span>
                </div>

                <Link
                  href={`/book?session=${selectedCategory?.slug || "family"}&date=${selectedDayStr}&time=${encodeURIComponent(selectedSlot)}`}
                  className="w-full inline-flex items-center justify-center gap-2 p-3.5 rounded-full bg-[#C9A96E] hover:bg-[#b5955a] text-[#111111] text-xs font-bold uppercase tracking-wider transition-all shadow-md group"
                >
                  <span>Book this time slot</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                </Link>
              </div>
            ) : (
              <div className="pt-4 border-t border-[#E5DECF] text-center text-xs text-[#6E6359]">
                Tap any available slot above to lock it directly into your session enquiry.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating / Embedded WhatsApp Help Badge */}
      <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-[#E5DECF]">
        <span className="text-xs text-[#6E6359]">
          Looking for bespoke dates, VIP evening shoots, or multi-day coverage?
        </span>

        <a
          href={`https://wa.me/2348130847299?text=${encodeURIComponent(
            `Hello Osemene! I was browsing your live studio calendar for ${selectedCategory?.label || "a session"} around ${selectedDayStr}. Is a session available?`
          )}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1A1410] text-[#FDFBF8] hover:bg-[#C9A96E] hover:text-[#111111] text-xs font-bold uppercase tracking-wider transition-all shadow-sm shrink-0"
        >
          <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
          <span>Ask Osemene on WhatsApp</span>
        </a>
      </div>
    </section>
  );
}
