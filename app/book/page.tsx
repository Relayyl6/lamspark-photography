"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle,
  Clock,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  HelpCircle,
  Info,
  Loader2,
  Lock,
  MessageCircle,
  Share2,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
  AlertCircle,
  AlertTriangle,
  User,
  MapPin,
  FileCheck2,
} from "lucide-react";
import { Nav } from "@/components/Nav";
import { calculateEstimate } from "@/lib/estimate/engine";
import { BookingAnswers, EstimateResult, SessionTypeSlug } from "@/lib/types";
import {
  StudioConfig,
  findFamilyPackage,
  getFamilyTier,
  normalizeSlotKey,
} from "@/lib/studio-config";

// Live Kanban Pipeline milestones & stage configurations for client booking tracker
const CLIENT_PIPELINE_STEPS = [
  { step: 0, label: "Slot Reserved", sub: "20h hold window" },
  { step: 1, label: "Deposit Confirmed", sub: "Locked on calendar" },
  { step: 2, label: "Shoot & Prep", sub: "Atelier session day" },
  { step: 3, label: "Master Retouching", sub: "Editorial grading" },
  { step: 4, label: "Gallery Ready", sub: "High-res download" },
];

const KANBAN_STAGE_CONFIG: Record<
  string,
  {
    stepIndex: number;
    badgeLabel: string;
    badgeColor: string;
    title: string;
    description: string;
  }
> = {
  enquiry: {
    stepIndex: 0,
    badgeLabel: "Awaiting Deposit",
    badgeColor: "bg-amber-100 text-amber-900 border-amber-300",
    title: "Your Time Slot is Held",
    description: "Your session slot is temporarily held. Transfer your deposit to lock this date on Osemene's Abuja calendar.",
  },
  agreed_to_price: {
    stepIndex: 0,
    badgeLabel: "Awaiting Deposit",
    badgeColor: "bg-amber-100 text-amber-900 border-amber-300",
    title: "Your Time Slot is Held",
    description: "Your session slot is temporarily held. Transfer your deposit to lock this date on Osemene's Abuja calendar.",
  },
  deposit_reported: {
    stepIndex: 1,
    badgeLabel: "Verifying Deposit",
    badgeColor: "bg-gold/25 text-[#1A1410] border-gold/40",
    title: "Transfer Under Review",
    description: "We received your transfer proof! Osemene's team is reconciling bank settlement. Your slot is safely protected.",
  },
  deposit_paid: {
    stepIndex: 1,
    badgeLabel: "Deposit Confirmed",
    badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-300",
    title: "Session Confirmed & Locked",
    description: "Deposit verified! Your shoot date is permanently locked on Osemene's Abuja schedule.",
  },
  preparation: {
    stepIndex: 2,
    badgeLabel: "Prep & Styling",
    badgeColor: "bg-purple-100 text-purple-900 border-purple-300",
    title: "Wardrobe & Styling Prep",
    description: "Osemene's team is preparing your lighting plan and session location details ahead of shoot day.",
  },
  confirmed: {
    stepIndex: 2,
    badgeLabel: "Confirmed Shoot",
    badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-300",
    title: "Ready for Session Day",
    description: "Everything is prepared! Your session location and call time are confirmed on the Abuja schedule.",
  },
  shot: {
    stepIndex: 2,
    badgeLabel: "Raw Ingest",
    badgeColor: "bg-blue-100 text-blue-900 border-blue-300",
    title: "Photoshoot Complete",
    description: "Your session was successfully photographed! RAW frames have been ingested into our atelier storage.",
  },
  editing: {
    stepIndex: 3,
    badgeLabel: "Master Retouching",
    badgeColor: "bg-indigo-100 text-indigo-900 border-indigo-300",
    title: "Master Retouching in Progress",
    description: "Osemene is hand-retouching and color-grading your chosen portraits with bespoke editorial precision.",
  },
  client_review: {
    stepIndex: 3,
    badgeLabel: "Client Reveal",
    badgeColor: "bg-amber-100 text-amber-900 border-amber-300",
    title: "Private Preview Reveal Ready",
    description: "Your proofing collection is ready for your private selection and client reveal.",
  },
  delivered: {
    stepIndex: 4,
    badgeLabel: "Gallery Delivered",
    badgeColor: "bg-emerald-100 text-emerald-900 border-emerald-300",
    title: "Master Gallery Delivered",
    description: "Your high-resolution, uncompressed master gallery has been delivered! Access your portraits anytime.",
  },
  closed: {
    stepIndex: 4,
    badgeLabel: "Archived & Complete",
    badgeColor: "bg-neutral-100 text-neutral-800 border-neutral-300",
    title: "Atelier Session Complete",
    description: "Heirloom collection delivered and archived in LamSparks master vaults.",
  },
};

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function normalizeSlot(s: string): string {
  return normalizeSlotKey(s);
}

function normalizeDate(d: string): string {
  return (d || "").trim().slice(0, 10);
}

function formatDate(d: Date): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function downloadIcsFile(event: {
  title: string;
  description: string;
  location: string;
  startDate: Date;
  endDate: Date;
}) {
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LamSparks Photography//Bespoke Booking//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:lamsparks-${Date.now()}@lamsparks.com`,
    `DTSTAMP:${formatDate(new Date())}`,
    `DTSTART:${formatDate(event.startDate)}`,
    `DTEND:${formatDate(event.endDate)}`,
    `SUMMARY:${event.title}`,
    `DESCRIPTION:${event.description.replace(/\n/g, "\\n")}`,
    `LOCATION:${event.location}`,
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", `lamsparks-session.ics`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function getGoogleCalendarUrl(event: {
  title: string;
  description?: string;
  details?: string;
  location: string;
  startDate: Date;
  endDate: Date;
}) {
  const detailText = event.description || event.details || "";
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
    event.title
  )}&dates=${formatDate(event.startDate)}/${formatDate(event.endDate)}&details=${encodeURIComponent(
    detailText
  )}&location=${encodeURIComponent(event.location)}`;
}

function BookingWizard() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const refParam = searchParams.get("ref");
  const rawSession = searchParams.get("session") as SessionTypeSlug | null;
  const initialDate = searchParams.get("date") || "";
  const initialTime = searchParams.get("time") || "";
  const initialSession = rawSession || "toddler";
  const initialPkg = searchParams.get("pkg") || undefined;

  // 5-Step Architecture: 1: Session, 2: Package, 3: Date & Time, 4: Your Details, 5: Deposit / Held
  const [step, setStep] = useState(rawSession ? 2 : 1);

  // Core selections
  const [sessionType, setSessionType] = useState<SessionTypeSlug>(initialSession);
  const [packageId, setPackageId] = useState<string>(initialPkg || "");
  const [selectedDate, setSelectedDate] = useState<string>(initialDate); // YYYY-MM-DD
  const [timeSlot, setTimeSlot] = useState<string>(initialTime);

  // Client contact (Decluttered)
  const [clientName, setClientName] = useState("");
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [portfolioConsent, setPortfolioConsent] = useState(false);

  // Dynamic packages, session overrides & studio policy config from Neon DB (no hardcoded defaults)
  const [livePackages, setLivePackages] = useState<any[]>([]);
  const [liveSessions, setLiveSessions] = useState<Record<string, any>>({});
  const [studioConfig, setStudioConfig] = useState<StudioConfig | null>(null);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [missingBookingRef, setMissingBookingRef] = useState<string | null>(null);

  // Brief v2 selections (Family group size, Studio vs Home, Privacy, Outfits text, Mood board)
  const [peopleCount, setPeopleCount] = useState<number>(2);
  const [familyLocationType, setFamilyLocationType] = useState<"studio" | "home">("studio");
  const [homeZone, setHomeZone] = useState<"abuja" | "outside">("abuja");
  const [homeAddress, setHomeAddress] = useState<string>("");
  const [privacyChoice, setPrivacyChoice] = useState<"yes" | "no">("yes");
  const [outfitsText, setOutfitsText] = useState<string>("");
  const [moodBoardUrl, setMoodBoardUrl] = useState<string>("");
  const [isUploadingMoodBoard, setIsUploadingMoodBoard] = useState<boolean>(false);
  const [moodBoardError, setMoodBoardError] = useState<string | null>(null);

  // Live Calendar Availability state (for Step 3 & Reschedule Modal)
  const [bookedSlots, setBookedSlots] = useState<Array<{ date: string; timeSlot: string; status: string }>>([]);
  const [lockedSlots, setLockedSlots] = useState<Array<{ date: string; timeSlot: string; reason?: string }>>([]);
  const [blockedDays, setBlockedDays] = useState<string[]>([]);
  const [isLoadingAvailability, setIsLoadingAvailability] = useState(false);

  // Booking management / status state
  const [activeBooking, setActiveBooking] = useState<any>(null);
  const [isLoadingBooking, setIsLoadingBooking] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [holdRemainingMs, setHoldRemainingMs] = useState<number | null>(null);
  const [reholdError, setReholdError] = useState<string | null>(null);

  // Hydration safety for React portal
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  // Wardrobe outfit selection (Chosen at Step 2 Package stage)
  const [outfitCount, setOutfitCount] = useState<number>(1);
  const [showDirectUpload, setShowDirectUpload] = useState(false);

  // Studio Elegance Notification Modal (Replaces browser alert/confirm)
  const [studioNotice, setStudioNotice] = useState<{
    title: string;
    message: string;
    type?: "success" | "error" | "info";
    details?: { label: string; value: string }[];
    onConfirm?: () => void;
  } | null>(null);

  const showNotice = (
    title: string,
    message: string,
    type: "success" | "error" | "info" = "info",
    details?: { label: string; value: string }[],
    onConfirm?: () => void
  ) => {
    setStudioNotice({ title, message, type, details, onConfirm });
  };

  // Modals for self-serve management
  const [isRescheduleOpen, setIsRescheduleOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [isUpdatingBooking, setIsUpdatingBooking] = useState(false);

  // Receipt upload & AI check state
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [receiptReported, setReceiptReported] = useState(false);
  const [aiAnalysisResult, setAiAnalysisResult] = useState<any>(null);

  // Calendar month state
  const [currentCalendarDate, setCurrentCalendarDate] = useState(() => {
    if (initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate)) {
      const [y, m] = initialDate.split("-").map((v) => parseInt(v, 10));
      return new Date(y, m - 1, 1);
    }
    return new Date();
  });

  // Copy helper
  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopyFeedback(label);
    setTimeout(() => setCopyFeedback(null), 2500);
  };

  // 1. Fetch live sessions, packages & config from Neon DB (strictly no-store)
  useEffect(() => {
    let active = true;
    fetch(`/api/sessions?_t=${Date.now()}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data.packages)) {
          setLivePackages(data.packages);
        }
        if (Array.isArray(data.sessions)) {
          const map: Record<string, any> = {};
          for (const s of data.sessions) {
            map[s.slug] = s;
          }
          setLiveSessions(map);
          if (!rawSession && data.sessions.length > 0 && !data.sessions.some((s: any) => s.slug === sessionType)) {
            setSessionType(data.sessions[0].slug);
          }
        }
        if (data.config) {
          setStudioConfig(data.config);
        } else {
          setCatalogError(data.error || "Studio configuration unavailable.");
        }
        setCatalogLoaded(true);
      })
      .catch((err) => {
        if (!active) return;
        setCatalogError(err?.message || "Failed to load studio catalog.");
        setCatalogLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // 2. If ref parameter is present, load the existing revisitable booking (and purge stale local records on 404)
  useEffect(() => {
    if (!refParam) {
      setMissingBookingRef(null);
      return;
    }

    setIsLoadingBooking(true);
    setMissingBookingRef(null);
    fetch(`/api/booking?ref=${encodeURIComponent(refParam)}&_t=${Date.now()}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        return { status: res.status, data };
      })
      .then(({ status, data }) => {
        if (status === 404 || !data.success || !data.booking) {
          try {
            const raw = localStorage.getItem("lamsparks_saved_bookings");
            if (raw) {
              const existing = JSON.parse(raw);
              if (Array.isArray(existing)) {
                const pruned = existing.filter(
                  (b: any) => String(b?.referenceCode || "").toUpperCase() !== refParam.toUpperCase()
                );
                localStorage.setItem("lamsparks_saved_bookings", JSON.stringify(pruned));
              }
            }
          } catch {}
          setMissingBookingRef(refParam);
          return;
        }
        if (data.success && data.booking) {
          setActiveBooking(data.booking);
          setSessionType(data.booking.sessionType || "toddler");
          setClientName(data.booking.client?.name || "");
          setWhatsappPhone(data.booking.client?.whatsapp || "");
          setClientEmail(data.booking.client?.email || "");
          if (data.booking.payment?.receiptUrl) {
            setReceiptUrl(data.booking.payment.receiptUrl);
            setReceiptReported(true);
          }
          if (data.booking.payment?.aiCheck) {
            setAiAnalysisResult(data.booking.payment.aiCheck);
          }
          // Save or refresh in device localStorage
          try {
            const raw = localStorage.getItem("lamsparks_saved_bookings");
            const existing = raw ? JSON.parse(raw) : [];
            const filtered = existing.filter((b: any) => b.referenceCode !== data.booking.referenceCode);
            const shootStart = data.booking.shootStart || (data.booking.answers?.selectedDate ? `${data.booking.answers.selectedDate} at ${data.booking.answers.timeSlot || ""}` : "");
            const newRecord = {
              referenceCode: data.booking.referenceCode,
              sessionTitle: (liveSessions as any)[data.booking.sessionType]?.title || data.booking.answers?.sessionTypeName || data.booking.sessionType || "Atelier Session",
              shootStart,
              status: data.booking.status || "awaiting_deposit",
              createdAt: new Date().toISOString(),
            };
            localStorage.setItem("lamsparks_saved_bookings", JSON.stringify([newRecord, ...filtered].slice(0, 5)));
          } catch {}
          setStep(5);
        }
      })
      .catch((err) => console.error("Failed to load booking:", err))
      .finally(() => setIsLoadingBooking(false));
  }, [refParam]);

  // Keep package selection valid when sessionType changes
  useEffect(() => {
    const available = livePackages.filter((p) => p.sessionType === sessionType);
    if (available.length > 0 && (!packageId || !available.some((p) => p.id === packageId))) {
      setPackageId(available[0].id);
    }
  }, [sessionType, livePackages, packageId]);

  // Scroll to top on step changes
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  // Fetch live availability for current calendar month & reschedule modal
  const activeAvailMonth = useMemo(() => {
    if (isRescheduleOpen && selectedDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      return selectedDate.slice(0, 7);
    }
    return `${currentCalendarDate.getFullYear()}-${pad(currentCalendarDate.getMonth() + 1)}`;
  }, [currentCalendarDate, isRescheduleOpen, selectedDate]);

  useEffect(() => {
    setIsLoadingAvailability(true);
    fetch(`/api/availability?month=${activeAvailMonth}&_t=${Date.now()}`, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setBookedSlots(data.bookedSlots || []);
          setLockedSlots(data.lockedSlots || []);
          setBlockedDays(data.blockedDays || []);
        }
      })
      .catch(() => {})
      .finally(() => setIsLoadingAvailability(false));
  }, [activeAvailMonth, step]);

  // Live 1-second countdown for the 2-hour temporary hold
  useEffect(() => {
    if (!activeBooking?.holdExpiresAt || activeBooking?.status !== "awaiting_deposit") {
      setHoldRemainingMs(null);
      return;
    }

    const updateTimer = () => {
      const diff = new Date(activeBooking.holdExpiresAt).getTime() - Date.now();
      setHoldRemainingMs(Math.max(0, diff));
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [activeBooking?.holdExpiresAt, activeBooking?.status]);

  // Available packages for current session
  const currentPackages = useMemo(() => {
    return livePackages.filter((p) => p.sessionType === sessionType);
  }, [livePackages, sessionType]);

  const selectedPackage = useMemo(() => {
    return currentPackages.find((p) => p.id === packageId) || currentPackages[0] || null;
  }, [currentPackages, packageId]);

  // Intelligent outfit count recommendation from package inclusions
  useEffect(() => {
    if (!selectedPackage?.inclusions) return;
    for (const inc of selectedPackage.inclusions) {
      const match = inc.match(/(\d+)\s*(?:to\s*(\d+))?\s*(?:outfit|look|wardrobe|change)/i);
      if (match) {
        const detected = parseInt(match[2] || match[1], 10);
        if (detected > 0 && detected <= 8) {
          setOutfitCount(detected);
          break;
        }
      }
    }
  }, [selectedPackage?.id]);

  const TIME_SLOTS = useMemo(() => studioConfig?.bookableSlots || [], [studioConfig]);

  const familyTierInfo = useMemo(
    () =>
      studioConfig
        ? getFamilyTier(peopleCount, studioConfig)
        : { tier: "tierA" as const, label: "Small Group", baseRate: 0 },
    [peopleCount, studioConfig]
  );

  // Upload optional mood board / inspiration image
  const handleMoodBoardUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingMoodBoard(true);
    setMoodBoardError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("partition", "public");
      formData.append("sessionType", sessionType);
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (data.success && data.url) {
        setMoodBoardUrl(data.url);
      } else {
        setMoodBoardError(data.error || "Could not upload inspiration photo.");
      }
    } catch {
      setMoodBoardError("Upload failed. You can also paste an image or Pinterest link below.");
    } finally {
      setIsUploadingMoodBoard(false);
    }
  };

  // Concise answers object feeding estimate engine & photographer shoot record
  const bookingAnswers: BookingAnswers = useMemo(() => {
    if (!studioConfig) {
      return { purpose: `${liveSessions[sessionType]?.title || sessionType} Session`, notes };
    }
    return {
      purpose: `${liveSessions[sessionType]?.title || sessionType} Session`,
      packageId: selectedPackage?.id,
      packageName: selectedPackage?.name,
      selectedDate,
      timeSlot,
      outfits: outfitCount,
      outfitCount: outfitCount,
      outfitsText: outfitsText.trim() || undefined,
      moodBoardUrl: moodBoardUrl.trim() || undefined,
      privacyChoice,
      locationType: familyLocationType,
      homeZone: familyLocationType === "home" ? homeZone : undefined,
      locationDetail:
        familyLocationType === "home"
          ? homeAddress.trim() ||
            (homeZone === "outside" ? "Outside Abuja (Quoted on request)" : "Home Session (Abuja)")
          : studioConfig.studioLocationNote,
      ...(sessionType === "family"
        ? {
            peopleCount,
            familyTier: familyTierInfo.tier,
            familyTierLabel: familyTierInfo.label,
          }
        : {}),
      termsVersion: studioConfig.termsVersion,
      termsAgreedAt: termsAgreed ? new Date().toISOString() : undefined,
      termsAgreedLabel: `Agreed to ${studioConfig.depositPercent}% booking deposit and Terms v${studioConfig.termsVersion}`,
      notes,
    };
  }, [
    notes,
    liveSessions,
    sessionType,
    selectedPackage,
    selectedDate,
    timeSlot,
    outfitCount,
    outfitsText,
    moodBoardUrl,
    privacyChoice,
    peopleCount,
    familyTierInfo,
    familyLocationType,
    homeZone,
    homeAddress,
    studioConfig,
    termsAgreed,
  ]);

  const estimate: EstimateResult = useMemo(() => {
    if (!studioConfig) {
      return {
        sessionType,
        packageName: selectedPackage?.name || "",
        lineItems: [],
        baseTotal: 0,
        addOnsTotal: 0,
        total: 0,
        depositPercent: 0,
        depositAmount: 0,
        balanceAmount: 0,
        quoteRequired: false,
        quoteReasons: [],
        termsNote: "",
        deliveryTimeline: "",
        rulesVersion: "",
        validUntil: "",
      };
    }
    return calculateEstimate(
      sessionType,
      bookingAnswers,
      selectedPackage?.id,
      livePackages,
      (liveSessions as any)[sessionType],
      studioConfig
    );
  }, [sessionType, bookingAnswers, selectedPackage, livePackages, liveSessions, studioConfig]);

  // Calendar Event Data
  const calendarEvent = useMemo(() => {
    let start = new Date();
    let end = new Date(Date.now() + 2 * 60 * 60 * 1000);

    const bookingShootStart =
      activeBooking?.shootStart || (selectedDate && timeSlot ? `${selectedDate} ${timeSlot}` : null);

    if (bookingShootStart) {
      const match = bookingShootStart.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
      if (match) {
        const [, datePart, hourStr, minStr, ampm] = match;
        let hours = parseInt(hourStr, 10);
        const mins = parseInt(minStr, 10);
        if (ampm) {
          if (ampm.toUpperCase() === "PM" && hours < 12) hours += 12;
          if (ampm.toUpperCase() === "AM" && hours === 12) hours = 0;
        }
        start = new Date(`${datePart}T${pad(hours)}:${pad(mins)}:00+01:00`);
        end = new Date(start.getTime() + 90 * 60 * 1000);
      } else {
        const parsed = new Date(bookingShootStart);
        if (!isNaN(parsed.getTime())) {
          start = parsed;
          end = activeBooking?.shootEnd
            ? new Date(activeBooking.shootEnd)
            : new Date(parsed.getTime() + 90 * 60 * 1000);
        }
      }
    }

    const title = `LamSparks Session: ${liveSessions[activeBooking?.sessionType || sessionType]?.title || "Photography"}`;
    const location =
      activeBooking?.locationDetail ||
      studioConfig?.studioLocationNote ||
      "Abuja, Nigeria";
    const description =
      `${studioConfig?.studioName || "LamSparks Photography"} Session\n` +
      `Reference: ${activeBooking?.referenceCode || "Confirmed"}\n` +
      `Client: ${activeBooking?.client?.name || clientName}\n` +
      `Studio Contact: ${studioConfig?.contactPhone || ""}\n\n` +
      `Please arrive 15 minutes before your scheduled slot for wardrobe prep and styling direction.`;

    return { title, location, description, startDate: start, endDate: end };
  }, [activeBooking, sessionType, liveSessions, selectedDate, timeSlot, clientName, studioConfig]);

  // Calendar Month Navigation
  const monthName = currentCalendarDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const prevMonth = () => {
    setCurrentCalendarDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const nextMonth = () => {
    setCurrentCalendarDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  // Build Calendar Days for the Month with live availability counts
  const calendarDays = useMemo(() => {
    const year = currentCalendarDate.getFullYear();
    const month = currentCalendarDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const days: {
      dateStr: string;
      dayNum: number;
      isCurrentMonth: boolean;
      isPast: boolean;
      isToday: boolean;
      isBlocked: boolean;
      openCount: number;
    }[] = [];

    const todayStr = new Date().toISOString().split("T")[0];

    for (let i = 0; i < firstDay; i++) {
      days.push({
        dateStr: "",
        dayNum: 0,
        isCurrentMonth: false,
        isPast: true,
        isToday: false,
        isBlocked: false,
        openCount: 0,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${pad(month + 1)}-${pad(d)}`;
      const isPast = dateStr < todayStr;
      const isToday = dateStr === todayStr;
      const isBlocked = blockedDays.some(
        (b) => normalizeDate(typeof b === "string" ? b : (b as any).date) === dateStr
      );
      const occupiedOnDay = TIME_SLOTS.filter((slot) => {
        const ns = normalizeSlot(slot.id);
        return (
          bookedSlots.some((b) => normalizeDate(b.date) === dateStr && normalizeSlot(b.timeSlot) === ns) ||
          lockedSlots.some((l) => normalizeDate(l.date) === dateStr && normalizeSlot(l.timeSlot) === ns)
        );
      }).length;
      const openCount = isPast || isBlocked ? 0 : Math.max(0, TIME_SLOTS.length - occupiedOnDay);

      days.push({
        dateStr,
        dayNum: d,
        isCurrentMonth: true,
        isPast,
        isToday,
        isBlocked,
        openCount,
      });
    }

    return days;
  }, [currentCalendarDate, bookedSlots, lockedSlots, blockedDays, TIME_SLOTS]);

  // Helper to check availability status of a specific slot on selectedDate
  const getSlotStatus = (dateStr: string, slotLabel: string) => {
    if (!dateStr) return { available: true, badge: "" };
    const normDate = normalizeDate(dateStr);
    const normSlot = normalizeSlot(slotLabel);

    if (blockedDays.some((d) => normalizeDate(typeof d === "string" ? d : (d as any).date) === normDate)) {
      return { available: false, badge: "Closed" };
    }
    const locked = lockedSlots.find(
      (l) => normalizeDate(l.date) === normDate && normalizeSlot(l.timeSlot) === normSlot
    );
    if (locked) return { available: false, badge: "Reserved" };
    const booked = bookedSlots.find(
      (b) => normalizeDate(b.date) === normDate && normalizeSlot(b.timeSlot) === normSlot
    );
    if (booked) {
      return {
        available: false,
        badge: booked.status === "held" ? "Held (20h)" : "Booked",
      };
    }
    return { available: true, badge: "" };
  };

  // Handle Session Selection on Step 1
  const handleSelectSession = (slug: SessionTypeSlug) => {
    setSessionType(slug);
    const available = livePackages.filter((p) => p.sessionType === slug);
    if (available.length > 0) {
      setPackageId(available[0].id);
    }
    setStep(2);
  };

  // Handle Create Booking Submission (Step 4 -> Step 5)
  async function handleCreateBooking() {
    if (!clientName.trim() || !whatsappPhone.trim() || !selectedDate || !timeSlot) {
      showNotice(
        "Required Information",
        "Please ensure your full name, WhatsApp number, session date, and time slot are all filled.",
        "info"
      );
      return;
    }

    if (!termsAgreed) {
      showNotice(
        "Deposit Terms Required",
        "Please review and agree to the booking deposit terms to complete your reservation.",
        "info"
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const shootStartIso = `${selectedDate} ${timeSlot}`;

      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionType,
          packageId: selectedPackage?.id,
          packageName: selectedPackage?.name,
          clientName: clientName.trim(),
          clientEmail: clientEmail.trim() || undefined,
          whatsappPhone: whatsappPhone.trim(),
          selectedDate,
          timeSlot,
          shootStart: shootStartIso,
          answers: bookingAnswers,
          estimate,
          marketingConsent: privacyChoice === "yes",
        }),
      });

      const data = await res.json();
      if (data.success && data.referenceCode) {
        // Re-query booking to get canonical record
        const detailRes = await fetch(`/api/booking?ref=${encodeURIComponent(data.referenceCode)}`);
        const detailData = await detailRes.json();
        if (detailData.success && detailData.booking) {
          setActiveBooking(detailData.booking);
        } else {
          setActiveBooking({
            referenceCode: data.referenceCode,
            status: "awaiting_deposit",
            sessionType,
            shootStart: `${selectedDate} ${timeSlot}`,
            client: { name: clientName, whatsapp: whatsappPhone, email: clientEmail },
            estimate,
            answers: bookingAnswers,
            holdExpiresAt: data.holdExpiresAt,
          });
        }
        // Save to device localStorage so client can track under "My Booking"
        try {
          const raw = localStorage.getItem("lamsparks_saved_bookings");
          const existing = raw ? JSON.parse(raw) : [];
          const filtered = existing.filter((b: any) => b.referenceCode !== data.referenceCode);
          const newRecord = {
            referenceCode: data.referenceCode,
            sessionTitle: liveSessions[sessionType]?.title || sessionType,
            shootStart: `${selectedDate} at ${timeSlot}`,
            status: "awaiting_deposit",
            createdAt: new Date().toISOString(),
          };
          localStorage.setItem("lamsparks_saved_bookings", JSON.stringify([newRecord, ...filtered].slice(0, 5)));
        } catch {}

        try {
          Object.keys(sessionStorage).forEach((k) => {
            if (k.startsWith("lamsparks_avail_")) sessionStorage.removeItem(k);
          });
        } catch {}

        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("lamsparks_availability_changed"));
        }

        // Update URL to make it a revisitable page
        router.replace(`/book?ref=${data.referenceCode}`, { scroll: false });
        setStep(5);
      } else {
        showNotice(
          "Reservation Note",
          data.error || "Failed to reserve slot. Please try another time slot.",
          "error"
        );
      }
    } catch (err: any) {
      console.error("Booking error:", err);
      showNotice(
        "Studio Contact",
        "An unexpected error occurred. Please contact our studio directly via WhatsApp.",
        "error"
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  // Open Reschedule Modal with calendar sync
  const openRescheduleModal = () => {
    const rawDate = activeBooking?.shootStart
      ? activeBooking.shootStart.split("T")[0]
      : (activeBooking?.answers as any)?.selectedDate || selectedDate;
    if (rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      setSelectedDate(rawDate);
      const [y, m] = rawDate.split("-").map(Number);
      setCurrentCalendarDate(new Date(y, m - 1, 1));
    }
    if (activeBooking?.shootTimeSlot || (activeBooking?.answers as any)?.timeSlot) {
      setTimeSlot(activeBooking.shootTimeSlot || (activeBooking.answers as any).timeSlot);
    }
    setIsRescheduleOpen(true);
  };

  // Handle Reschedule
  async function handleReschedule() {
    if (!activeBooking?.referenceCode || !selectedDate || !timeSlot) {
      showNotice("Select Date & Time", "Please pick a new date and time slot for your session.", "info");
      return;
    }

    setIsUpdatingBooking(true);
    try {
      const res = await fetch("/api/booking", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceCode: activeBooking.referenceCode,
          action: "reschedule",
          newDate: selectedDate,
          newTimeSlot: timeSlot,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setIsRescheduleOpen(false);
        const refresh = await fetch(`/api/booking?ref=${encodeURIComponent(activeBooking.referenceCode)}&_t=${Date.now()}`, {
          cache: "no-store",
        });
        const refData = await refresh.json();
        if (refData.success) {
          setActiveBooking(refData.booking);
        }

        // Immediately update availability and notify listeners
        fetch(`/api/availability?month=${activeAvailMonth}&_t=${Date.now()}`, {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        })
          .then((r) => r.json())
          .then((d) => {
            if (d.success) {
              setBookedSlots(d.bookedSlots || []);
              setLockedSlots(d.lockedSlots || []);
              setBlockedDays(d.blockedDays || []);
            }
          })
          .catch(() => {});

        try {
          Object.keys(sessionStorage).forEach((k) => {
            if (k.startsWith("lamsparks_avail_")) sessionStorage.removeItem(k);
          });
        } catch {}

        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("lamsparks_availability_changed"));
        }

        showNotice(
          "Session Rescheduled",
          "Your session has been successfully moved to your selected date and time. Our studio calendar has been updated accordingly.",
          "success",
          [
            { label: "New Date", value: selectedDate },
            { label: "Time Slot", value: timeSlot },
            { label: "Booking Ref", value: activeBooking.referenceCode },
            { label: "Location", value: studioConfig?.studioLocationNote || "Abuja Studio" },
          ]
        );
      } else {
        showNotice("Reschedule Notice", data.error || "Could not reschedule at this time.", "error");
      }
    } catch (err: any) {
      showNotice("Reschedule Failed", "Reschedule failed: " + err.message, "error");
    } finally {
      setIsUpdatingBooking(false);
    }
  }

  // Handle Cancel Booking
  async function handleCancelBooking() {
    if (!activeBooking?.referenceCode) return;

    setIsUpdatingBooking(true);
    try {
      const res = await fetch("/api/booking", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceCode: activeBooking.referenceCode,
          action: "cancel",
          reason: cancelReason || "Cancelled by client",
        }),
      });
      const data = await res.json();
      if (data.success) {
        setIsCancelModalOpen(false);
        const refresh = await fetch(`/api/booking?ref=${encodeURIComponent(activeBooking.referenceCode)}&_t=${Date.now()}`, {
          cache: "no-store",
        });
        const refData = await refresh.json();
        if (refData.success) {
          setActiveBooking(refData.booking);
        }

        // Immediately update availability and notify listeners
        fetch(`/api/availability?month=${activeAvailMonth}&_t=${Date.now()}`, {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        })
          .then((r) => r.json())
          .then((d) => {
            if (d.success) {
              setBookedSlots(d.bookedSlots || []);
              setLockedSlots(d.lockedSlots || []);
              setBlockedDays(d.blockedDays || []);
            }
          })
          .catch(() => {});

        try {
          Object.keys(sessionStorage).forEach((k) => {
            if (k.startsWith("lamsparks_avail_")) sessionStorage.removeItem(k);
          });
        } catch {}

        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("lamsparks_availability_changed"));
        }

        showNotice(
          "Booking Cancelled",
          "Your reservation has been cancelled and the slot has been returned to the atelier schedule.",
          "info"
        );
      } else {
        showNotice("Cancellation Notice", data.error || "Could not cancel booking.", "error");
      }
    } catch (err: any) {
      showNotice("Cancellation Failed", "Cancellation failed: " + err.message, "error");
    } finally {
      setIsUpdatingBooking(false);
    }
  }

  // Handle Re-Reserving an Expired 20-Hour Hold (with collision check against already booked slots)
  async function handleReholdBooking() {
    if (!activeBooking?.referenceCode) return;

    setReholdError(null);
    setIsUpdatingBooking(true);
    try {
      const res = await fetch("/api/booking", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceCode: activeBooking.referenceCode,
          action: "rehold",
        }),
      });
      const data = await res.json();
      if (data.success) {
        setReholdError(null);
        const refresh = await fetch(`/api/booking?ref=${encodeURIComponent(activeBooking.referenceCode)}`);
        const refData = await refresh.json();
        if (refData.success && refData.booking) {
          setActiveBooking(refData.booking);
        }
      } else {
        const errMsg = data.error || "This time slot has already been booked or claimed by another client. Please select an available slot.";
        setReholdError(errMsg);
        setIsRescheduleOpen(true);
      }
    } catch (err: any) {
      const errMsg = err.message || "Failed to re-reserve slot. Please select another open time.";
      setReholdError(errMsg);
      setIsRescheduleOpen(true);
    } finally {
      setIsUpdatingBooking(false);
    }
  }

  // Direct Receipt Upload with AI Parsing & Accounting Check
  async function handleUploadReceipt(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeBooking?.referenceCode) return;

    setIsUploadingReceipt(true);
    try {
      const targetDeposit = activeBooking.estimate?.depositAmount || estimate.depositAmount;
      const targetTotal = activeBooking.estimate?.total || estimate.total;

      const formData = new FormData();
      formData.append("file", file);
      formData.append("partition", "private");
      formData.append("sessionType", activeBooking.sessionType || sessionType);
      formData.append("referenceCode", activeBooking.referenceCode);
      formData.append("expectedDeposit", String(targetDeposit));
      formData.append("totalAmount", String(targetTotal));

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      const uploadedUrl = data.url || data.privateUrl || data.storageKey;

      if (uploadedUrl) {
        const aiCheckData = data.aiCheck || null;

        // Report deposit to DB with AI verification metadata
        const patchRes = await fetch("/api/booking", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            referenceCode: activeBooking.referenceCode,
            action: "report_deposit",
            receiptUrl: uploadedUrl,
            aiCheck: aiCheckData,
            amountExpected: targetDeposit,
            amountRecorded: aiCheckData?.extractedAmount || null,
            bankReference: aiCheckData?.reference || activeBooking.referenceCode,
          }),
        });
        const patchData = await patchRes.json();

        if (!patchRes.ok) {
          showNotice("Receipt Update", patchData.error || "Could not attach deposit receipt.", "error");
          if (patchRes.status === 409) {
            setIsRescheduleOpen(true);
          }
          return;
        }

        setReceiptUrl(uploadedUrl);
        setReceiptReported(true);
        if (aiCheckData) {
          setAiAnalysisResult(aiCheckData);
        }

        // Refresh booking
        const refresh = await fetch(`/api/booking?ref=${encodeURIComponent(activeBooking.referenceCode)}`);
        const refData = await refresh.json();
        if (refData.success && refData.booking) {
          setActiveBooking(refData.booking);
          if (refData.booking.payment?.aiCheck) {
            setAiAnalysisResult(refData.booking.payment.aiCheck);
          }
        }
      } else {
        showNotice("Upload Failed", data.error || "Receipt upload failed.", "error");
      }
    } catch (err: any) {
      showNotice("Upload Error", "Failed to upload receipt: " + err.message, "error");
    } finally {
      setIsUploadingReceipt(false);
    }
  }

  // WhatsApp Pre-filled Fallback Handoff
  const whatsappUrl = useMemo(() => {
    const businessNumber = "2348130847299"; // LamSparks Studio Line (Osemene)
    const ref = activeBooking?.referenceCode || "LS-REF";
    const name = activeBooking?.client?.name || clientName || "Client";
    const sessionTitle = liveSessions[activeBooking?.sessionType || sessionType]?.title || sessionType;
    const pkgName = activeBooking?.answers?.packageName || selectedPackage?.name || "Collection";
    const depositAmt = (activeBooking?.estimate?.depositAmount || estimate.depositAmount).toLocaleString();
    const totalAmt = (activeBooking?.estimate?.total || estimate.total).toLocaleString();

    let shootInfo = "";
    if (activeBooking?.shootStart) {
      const d = new Date(activeBooking.shootStart);
      shootInfo = `Shoot Date: ${d.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" })}\n`;
    } else if (selectedDate && timeSlot) {
      shootInfo = `Shoot Date: ${selectedDate} at ${timeSlot}\n`;
    }

    const text =
      `Hello LamSparks Studio! I have held my session online.\n\n` +
      `Booking Ref: ${ref}\n` +
      `Client: ${name}\n` +
      `Session: ${sessionTitle}\n` +
      `Package: ${pkgName}\n` +
      shootInfo +
      `Deposit Required (70%): ₦${depositAmt}\n` +
      `Total Investment: ₦${totalAmt}\n\n` +
      `I am transferring my deposit now. Here is my reference.`;

    return `https://wa.me/${businessNumber}?text=${encodeURIComponent(text)}`;
  }, [activeBooking, clientName, liveSessions, sessionType, selectedPackage, estimate, selectedDate, timeSlot]);

  // Is this an existing booking view?
  const isExistingBookingView = Boolean(activeBooking && activeBooking.referenceCode);

  return (
    <div className="min-h-screen bg-[#FDFBF8] text-[#1A1410] flex flex-col font-sans selection:bg-[#C9A96E]/20">
      <Nav />

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-24 sm:pt-28 pb-8 sm:pb-12">
        {/* Loading Spinner for Existing Booking or Studio Catalog */}
        {(isLoadingBooking || !catalogLoaded) && (
          <div className="flex flex-col items-center justify-center py-20 space-y-4">
            <Loader2 className="w-8 h-8 animate-spin text-[#C9A96E]" />
            <p className="font-serif text-lg text-[#6E6359]">
              {isLoadingBooking ? "Retrieving your session reservation..." : "Loading studio packages & availability..."}
            </p>
          </div>
        )}

        {/* Booking Deleted / Not Found Banner (purged from device list automatically) */}
        {!isLoadingBooking && catalogLoaded && missingBookingRef && !isExistingBookingView && (
          <div className="max-w-xl mx-auto my-8 p-6 sm:p-8 rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] text-center space-y-4 shadow-xs">
            <div className="w-11 h-11 rounded-full bg-rose-50 text-rose-700 flex items-center justify-center mx-auto border border-rose-200">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-serif text-2xl text-[#1A1410]">Booking Removed or Not Found</h2>
              <p className="text-xs sm:text-sm text-[#6E6359] leading-relaxed">
                Reservation <span className="font-mono font-bold text-[#1A1410]">{missingBookingRef}</span> is no longer on the studio schedule and has been cleared from your device list.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                href="/book"
                onClick={() => setMissingBookingRef(null)}
                className="px-5 py-2.5 rounded-full bg-[#1A1410] text-[#FDFBF8] text-xs font-bold uppercase tracking-wider hover:bg-[#332720] transition-colors"
              >
                Start a New Booking
              </Link>
              <Link
                href="/find-booking"
                className="px-5 py-2.5 rounded-full border border-[#E5DECF] text-xs font-semibold text-[#1A1410] hover:border-[#C9A96E]"
              >
                Find Another Booking
              </Link>
            </div>
          </div>
        )}

        {/* Catalog Unavailable Error */}
        {!isLoadingBooking && catalogLoaded && !studioConfig && !isExistingBookingView && (
          <div className="max-w-xl mx-auto my-8 p-6 rounded-3xl bg-rose-50 border border-rose-200 text-center space-y-2">
            <h2 className="font-serif text-xl text-rose-900">Unable to load Studio Configuration</h2>
            <p className="text-xs text-rose-800">{catalogError || "Please try refreshing the page."}</p>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 5: DEPOSIT / TIME HELD & REVISITABLE BOOKING PAGE                    */}
        {/* ========================================================================= */}
        {!isLoadingBooking && catalogLoaded && studioConfig && isExistingBookingView && (
          <div className="space-y-8 animate-fade-up">
            {/* Confirmation Banner */}
            {activeBooking.status === "cancelled" ? (
              <div className="p-6 rounded-3xl bg-neutral-100 border border-neutral-300 space-y-2 text-center sm:text-left">
                <div className="flex items-center justify-center sm:justify-start gap-2 text-neutral-800">
                  <Info className="w-5 h-5 text-neutral-500" />
                  <h2 className="font-serif text-2xl">This Session Has Been Cancelled</h2>
                </div>
                <p className="text-xs sm:text-sm text-neutral-600">
                  Booking ref <span className="font-mono font-bold">{activeBooking.referenceCode}</span> was released on request.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBooking(null);
                      router.replace("/book", { scroll: false });
                      setStep(1);
                    }}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#1A1410] text-[#FDFBF8] text-xs font-bold uppercase tracking-wider hover:bg-[#C9A96E] hover:text-[#111111] transition-colors"
                  >
                    <span>Book a New Session</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : activeBooking.status === "expired" || (activeBooking.status === "awaiting_deposit" && holdRemainingMs === 0) ? (
              <>
                {/* Expired 20-Hour Hold Banner */}
                <div className="p-5 sm:p-6 rounded-3xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[10px] uppercase font-bold tracking-widest text-rose-800 block">
                        20-Hour Hold Expired · Slot Released
                      </span>
                      <p className="text-xs sm:text-sm text-rose-900 font-medium mt-0.5">
                        The 20-hour reservation window for {activeBooking.referenceCode} has elapsed without a deposit receipt, so the time slot returned to the public calendar.
                      </p>
                      {reholdError && (
                        <p className="text-xs text-rose-700 font-semibold mt-1.5 bg-rose-100/70 p-2 rounded-lg border border-rose-300">
                          {reholdError}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      disabled={isUpdatingBooking}
                      onClick={handleReholdBooking}
                      className="flex-1 sm:flex-initial px-4 py-2 rounded-full bg-[#1A1410] hover:bg-[#C9A96E] text-[#FDFBF8] hover:text-[#111111] text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
                    >
                      {isUpdatingBooking ? "Checking..." : "Re-Reserve Slot (20h)"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRescheduleOpen(true)}
                      className="flex-1 sm:flex-initial px-4 py-2 rounded-full border border-rose-300 bg-white text-rose-900 hover:bg-rose-100 text-xs font-bold uppercase tracking-wider transition-colors"
                    >
                      Choose New Time
                    </button>
                  </div>
                </div>
              </>
            ) : activeBooking.status !== "cancelled" && activeBooking.status !== "expired" && !(activeBooking.status === "awaiting_deposit" && holdRemainingMs === 0) ? (
              (() => {
                const stageKey =
                  activeBooking.stage ||
                  (activeBooking.status === "confirmed"
                    ? "confirmed"
                    : activeBooking.status === "reported"
                    ? "deposit_reported"
                    : "enquiry");
                const currentConfig = KANBAN_STAGE_CONFIG[stageKey] || KANBAN_STAGE_CONFIG.enquiry;
                const currentStepIdx = currentConfig.stepIndex;
                const totalInvestment = activeBooking.estimate?.total ?? estimate.total ?? 0;
                const depositPercent = activeBooking.estimate?.depositPercent || estimate.depositPercent || 70;
                const depositAmount =
                  activeBooking.estimate?.depositAmount ?? Math.round(totalInvestment * (depositPercent / 100));
                const balanceAmount =
                  activeBooking.estimate?.balanceAmount ?? Math.max(0, totalInvestment - depositAmount);
                const outfitsCount =
                  (activeBooking.answers as any)?.outfits ||
                  (activeBooking.answers as any)?.outfitCount ||
                  outfitCount ||
                  1;
                const activeBankName = studioConfig.bankDetails?.bankName || "";
                const activeBankNumber = studioConfig.bankDetails?.accountNumber || "";
                const activeBankAccountName = studioConfig.bankDetails?.accountName || "";

                return (
                  <div className="space-y-6">
                    {/* Sleek, Non-Bloated Booking Header */}
                    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-[#E5DECF]">
                      <div>
                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                          <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#F8F4EE] border border-[#E5DECF] text-[#1A1410]">
                            REF: {activeBooking.referenceCode}
                          </span>
                          <span className="text-xs text-[#6E6359] font-medium">
                            · {liveSessions[activeBooking.sessionType || sessionType]?.title || "Studio Session"}
                          </span>
                        </div>
                        <h1 className="font-serif text-2xl sm:text-3xl text-[#1A1410] font-normal leading-tight">
                          {currentConfig.title},{" "}
                          <span className="text-[#C9A96E] italic font-serif">
                            {activeBooking.client?.name || clientName || "there"}
                          </span>
                        </h1>
                        <p className="text-xs text-[#6E6359] mt-1">
                          Scheduled for {activeBooking.shootDateFormatted || selectedDate} at {activeBooking.shootTimeSlot || timeSlot} · Abuja, Nigeria
                        </p>
                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1 mt-2 inline-block">
                          Confirmation email sent — <strong>check your spam folder if you don&apos;t see it</strong>.
                        </p>
                      </div>

                      {/* Compact, Mobile-Responsive Badge Cluster */}
                      <div className="flex flex-wrap items-center gap-2 self-start md:self-end shrink-0">
                        {/* Compact Stage Indicator with step count */}
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold uppercase tracking-wider border shadow-2xs ${currentConfig.badgeColor}`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" />
                          <span>{currentConfig.badgeLabel}</span>
                          <span className="opacity-60 font-normal">({currentStepIdx + 1}/5)</span>
                        </span>

                        {/* Turn Indicator */}
                        <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-[#1A1410] text-[#E8D5B0] shadow-2xs">
                          {activeBooking.waitingOn === "us" ? "Studio Turn" : "Client Turn"}
                        </span>

                        {/* Hold Countdown */}
                        {holdRemainingMs !== null && holdRemainingMs > 0 && activeBooking.status === "awaiting_deposit" && (
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-mono font-bold bg-amber-500/15 text-amber-900 border border-amber-300 shadow-2xs">
                            <Clock className="w-3.5 h-3.5 inline -mt-0.5" />
                            <span>
                              {pad(Math.floor(holdRemainingMs / 3600000))}h : {pad(Math.floor((holdRemainingMs % 3600000) / 60000))}m left
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 2. Streamlined Two-Column Grid */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
                      {/* Left Column: Direct Action / Payment */}
                      <div className="lg:col-span-7 space-y-6">
                        {activeBooking.status === "awaiting_deposit" ? (
                          <div className="p-6 sm:p-8 rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] shadow-xs space-y-5">
                            <div className="flex items-center justify-between pb-3 border-b border-[#E5DECF]">
                              <div>
                                <span className="text-[10px] uppercase font-bold tracking-wider text-[#C9A96E] block mb-0.5">
                                  Direct Studio Account
                                </span>
                                <h3 className="font-serif text-xl sm:text-2xl text-[#1A1410]">
                                  Transfer Booking Deposit
                                </h3>
                              </div>
                              <div className="text-right">
                                <span className="text-[10px] uppercase font-mono text-[#6E6359] block">
                                  Deposit ({depositPercent}%)
                                </span>
                                <span className="font-serif text-2xl font-bold text-[#C9A96E]">
                                  ₦{depositAmount.toLocaleString()}
                                </span>
                              </div>
                            </div>

                            {/* Clean 2-Column Bank Details Table */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                              <div className="p-3.5 rounded-2xl bg-[#F8F4EE] border border-[#E5DECF]">
                                <span className="text-[#6E6359] uppercase tracking-wider text-[10px] block mb-1">
                                  Bank Name
                                </span>
                                <span className="font-bold text-[#1A1410] text-sm">{activeBankName}</span>
                              </div>

                              <div className="p-3.5 rounded-2xl bg-[#F8F4EE] border border-[#E5DECF] flex items-center justify-between">
                                <div>
                                  <span className="text-[#6E6359] uppercase tracking-wider text-[10px] block mb-1">
                                    Account Number
                                  </span>
                                  <span className="font-mono font-bold text-[#1A1410] text-sm tracking-wider">
                                    {activeBankNumber}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(activeBankNumber, "Account Number Copied")}
                                  className="p-1.5 rounded-lg hover:bg-white text-[#6E6359] hover:text-[#1A1410] transition-colors"
                                  title="Copy Account Number"
                                >
                                  <Copy className="w-4 h-4" />
                                </button>
                              </div>

                              <div className="p-3.5 rounded-2xl bg-[#F8F4EE] border border-[#E5DECF]">
                                <span className="text-[#6E6359] uppercase tracking-wider text-[10px] block mb-1">
                                  Account Name
                                </span>
                                <span className="font-bold text-[#1A1410] text-sm truncate block">
                                  {activeBankAccountName}
                                </span>
                              </div>

                              <div className="p-3.5 rounded-2xl bg-[#F8F4EE] border border-[#E5DECF] flex items-center justify-between">
                                <div>
                                  <span className="text-[#6E6359] uppercase tracking-wider text-[10px] block mb-1">
                                    Payment Reference
                                  </span>
                                  <span className="font-mono font-bold text-[#C9A96E] text-sm">
                                    {activeBooking.referenceCode}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(activeBooking.referenceCode, "Booking Ref Copied")}
                                  className="p-1.5 rounded-lg hover:bg-white text-[#6E6359] hover:text-[#1A1410] transition-colors"
                                  title="Copy Reference"
                                >
                                  <Copy className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {copyFeedback && (
                              <div className="text-center text-xs font-semibold text-emerald-800 bg-emerald-50 py-1.5 rounded-xl border border-emerald-200 animate-in fade-in">
                                ✓ {copyFeedback}
                              </div>
                            )}

                            {/* WhatsApp Primary Action */}
                            <div className="pt-2 space-y-3">
                              <a
                                href={whatsappUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full inline-flex items-center justify-center gap-2.5 p-3.5 rounded-xl bg-[#C9A96E] hover:bg-[#b5955a] text-[#111111] font-sans font-bold text-xs uppercase tracking-wider transition-all shadow-sm group text-center"
                              >
                                <MessageCircle className="w-4 h-4 text-[#111111]" />
                                <span>Confirm Deposit via WhatsApp</span>
                                <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                              </a>

                              <div className="text-center">
                                <button
                                  type="button"
                                  onClick={() => setShowDirectUpload((prev) => !prev)}
                                  className="text-xs text-[#6E6359] hover:text-[#1A1410] underline underline-offset-4 font-medium transition-colors"
                                >
                                  {showDirectUpload ? "Hide direct upload form" : "Or upload transfer receipt directly on this page"}
                                </button>
                              </div>

                              {showDirectUpload && (
                                <div className="p-4 rounded-2xl bg-[#F8F4EE] border border-[#E5DECF] space-y-3 animate-in fade-in">
                                  <label className="block p-4 rounded-xl border-2 border-dashed border-[#E5DECF] hover:border-[#C9A96E] bg-white transition-colors cursor-pointer text-center space-y-1.5">
                                    <input
                                      type="file"
                                      accept="image/*,application/pdf"
                                      onChange={handleUploadReceipt}
                                      disabled={isUploadingReceipt}
                                      className="hidden"
                                    />
                                    <UploadCloud className="w-6 h-6 text-[#C9A96E] mx-auto" />
                                    <div className="text-xs font-semibold text-[#1A1410]">
                                      {isUploadingReceipt ? "Analyzing receipt with AI..." : "Click to select transfer screenshot (JPG, PNG, PDF)"}
                                    </div>
                                  </label>
                                  {receiptReported && (
                                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center gap-2">
                                      <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                                      <span>Receipt uploaded! Studio team is reconciling the transfer.</span>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="p-6 sm:p-8 rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] shadow-xs space-y-5">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                                <ShieldCheck className="w-5 h-5" />
                              </div>
                              <div>
                                <h3 className="font-serif text-xl sm:text-2xl text-[#1A1410]">
                                  {activeBooking.status === "reported" ? "Transfer Under Studio Reconciliation" : "Session Date Confirmed & Locked"}
                                </h3>
                                <p className="text-xs text-[#6E6359] mt-0.5">
                                  {activeBooking.status === "reported"
                                    ? "Your transfer proof was uploaded. Osemene's team is confirming settlement."
                                    : "Your shoot date is reserved on Osemene's Abuja schedule."}
                                </p>
                              </div>
                            </div>

                            <div className="p-4 rounded-2xl bg-[#F8F4EE] border border-[#E5DECF] space-y-2 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="text-[#6E6359]">Location:</span>
                                <span className="font-semibold text-[#1A1410]">{studioConfig.studioLocationNote}</span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-[#6E6359]">Arrival Guideline:</span>
                                <span className="font-semibold text-[#1A1410]">15 minutes before session time</span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-[#6E6359]">Concierge Line:</span>
                                <a href={`tel:${(studioConfig.contactPhone || "").replace(/\s+/g, "")}`} className="font-semibold text-[#C9A96E] hover:underline">{studioConfig.contactPhone}</a>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Right Column: Session & Financial Summary */}
                      <div className="lg:col-span-5 space-y-6">
                        <div className="p-6 sm:p-8 rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] shadow-xs space-y-5">
                          <div className="pb-3 border-b border-[#E5DECF]">
                            <span className="text-[10px] text-[#C9A96E] uppercase tracking-wider font-bold block mb-1">
                              Session Overview
                            </span>
                            <h3 className="font-serif text-2xl text-[#1A1410]">
                              {liveSessions[activeBooking.sessionType || sessionType]?.title}
                            </h3>
                            <p className="text-xs text-[#6E6359] mt-0.5">
                              {activeBooking.answers?.packageName || selectedPackage?.name}
                            </p>
                          </div>

                          {/* Details List */}
                          <div className="space-y-3 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="text-[#6E6359]">Scheduled Slot:</span>
                              <span className="font-semibold text-[#1A1410]">
                                {activeBooking.shootDateFormatted && activeBooking.shootTimeSlot
                                  ? `${new Date(`${activeBooking.shootDateFormatted}T12:00:00`).toLocaleDateString("en-NG", { weekday: "short", month: "short", day: "numeric", year: "numeric" })} at ${activeBooking.shootTimeSlot}`
                                  : `${selectedDate} at ${timeSlot}`}
                              </span>
                            </div>

                            <div className="flex items-center justify-between">
                              <span className="text-[#6E6359]">Wardrobe Outfits:</span>
                              <span className="font-semibold text-[#1A1410]">
                                {outfitsCount} {outfitsCount === 1 ? "Outfit" : "Outfits"} Planned
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-3">
                              <span className="text-[#6E6359] shrink-0">Location:</span>
                              <span className="font-semibold text-[#1A1410] text-right">
                                {activeBooking.locationDetail ||
                                  (activeBooking.answers?.locationType === "home"
                                    ? activeBooking.answers?.locationDetail || "Home Session (Abuja)"
                                    : studioConfig.studioLocationNote)}
                              </span>
                            </div>

                            {activeBooking.answers?.peopleCount && (
                              <div className="flex items-center justify-between">
                                <span className="text-[#6E6359]">People Count:</span>
                                <span className="font-semibold text-[#1A1410]">
                                  {activeBooking.answers.peopleCount} people ({activeBooking.answers.familyTierLabel || "Family"})
                                </span>
                              </div>
                            )}

                            {activeBooking.answers?.outfitsText && (
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[#6E6359] shrink-0">Outfits / Colours:</span>
                                <span className="font-semibold text-[#1A1410] text-right">
                                  {activeBooking.answers.outfitsText}
                                </span>
                              </div>
                            )}

                            <div className="p-2.5 rounded-xl bg-[#F8F4EE] border border-[#E5DECF] text-[11px] text-[#6E6359]">
                              <strong className="text-[#1A1410]">Raw files policy:</strong> We do not release our raw files under any package.
                            </div>
                          </div>

                          {/* Financial Breakdown */}
                          <div className="pt-4 border-t border-[#E5DECF] space-y-2 text-xs">
                            <div className="flex items-center justify-between text-[#6E6359]">
                              <span>Total Investment:</span>
                              <span className="font-semibold text-[#1A1410] text-sm">₦{totalInvestment.toLocaleString()}</span>
                            </div>
                            <div className="flex items-center justify-between text-amber-900 bg-amber-500/10 p-2.5 rounded-xl border border-amber-300/60 font-semibold">
                              <span>Deposit ({depositPercent}%):</span>
                              <span>₦{depositAmount.toLocaleString()}</span>
                            </div>
                            <div className="flex items-center justify-between text-[#6E6359]">
                              <span>Balance on Shoot Day ({100 - depositPercent}%):</span>
                              <span className="font-semibold text-[#1A1410]">₦{balanceAmount.toLocaleString()}</span>
                            </div>
                          </div>

                          {/* Self-Serve Action Bar */}
                          {(() => {
                            const isConfirmedOrDone =
                              ["confirmed", "completed", "rescheduled"].includes(activeBooking.status) ||
                              [
                                "deposit_paid",
                                "deposit_confirmed",
                                "preparation",
                                "confirmed",
                                "shot",
                                "editing",
                                "client_review",
                                "delivered",
                                "closed",
                              ].includes(activeBooking.stage || "");
                            const isReceiptUnlocked =
                              activeBooking.status === "completed" ||
                              ["delivered", "closed"].includes(activeBooking.stage || "");

                            return (
                              <div className="pt-4 border-t border-[#E5DECF] space-y-2.5">
                                {/* Invoice & Official Receipt Downloads */}
                                {isConfirmedOrDone && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <a
                                      href={`/api/booking/document?ref=${encodeURIComponent(activeBooking.referenceCode)}&type=invoice`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-2.5 rounded-xl bg-[#1A1410] hover:bg-[#332720] text-[#FDFBF8] text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                                    >
                                      <FileCheck2 className="w-3.5 h-3.5 text-[#C9A96E]" />
                                      <span>Download Invoice</span>
                                    </a>

                                    {isReceiptUnlocked ? (
                                      <a
                                        href={`/api/booking/document?ref=${encodeURIComponent(activeBooking.referenceCode)}&type=receipt`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="p-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                                      >
                                        <FileCheck2 className="w-3.5 h-3.5" />
                                        <span>Official Receipt</span>
                                      </a>
                                    ) : (
                                      <div className="p-2.5 rounded-xl border border-[#E5DECF] bg-[#F8F4EE] text-[11px] text-[#6E6359] flex items-center justify-center text-center">
                                        Receipt unlocks after shoot
                                      </div>
                                    )}
                                  </div>
                                )}

                                <div className="grid grid-cols-2 gap-2">
                                  {isConfirmedOrDone ? (
                                    <div
                                      className="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-[11px] font-semibold text-emerald-900 text-center flex items-center justify-center gap-1"
                                      title="Confirmed dates are locked. Contact the studio for rescheduling."
                                    >
                                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                      <span>Date Locked</span>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={openRescheduleModal}
                                      className="p-2.5 rounded-xl border border-[#E5DECF] hover:border-[#1A1410] bg-[#F8F4EE] text-xs font-semibold text-[#1A1410] transition-colors text-center"
                                    >
                                      Move Time
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(typeof window !== "undefined" ? window.location.href : "", "Booking Link Copied")}
                                    className="p-2.5 rounded-xl border border-[#E5DECF] hover:border-[#1A1410] bg-[#F8F4EE] text-xs font-semibold text-[#1A1410] transition-colors text-center flex items-center justify-center gap-1.5"
                                  >
                                    <Share2 className="w-3.5 h-3.5 text-[#C9A96E]" />
                                    <span>Copy Link</span>
                                  </button>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  <a
                                    href={getGoogleCalendarUrl(calendarEvent)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-2 rounded-xl border border-[#E5DECF]/70 hover:border-[#1A1410] text-[11px] font-medium text-[#6E6359] hover:text-[#1A1410] transition-colors text-center"
                                  >
                                    + Google Cal
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => downloadIcsFile(calendarEvent)}
                                    className="p-2 rounded-xl border border-[#E5DECF]/70 hover:border-[#1A1410] text-[11px] font-medium text-[#6E6359] hover:text-[#1A1410] transition-colors text-center"
                                  >
                                    + Apple (.ics)
                                  </button>
                                </div>

                                {!isReceiptUnlocked && (
                                  <div className="pt-1 text-center">
                                    <button
                                      type="button"
                                      onClick={() => setIsCancelModalOpen(true)}
                                      className="text-[11px] text-rose-700 hover:text-rose-900 hover:underline transition-colors"
                                    >
                                      Cancel this booking
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : null}
          </div>
        )}

        {/* ========================================================================= */}
        {/* NEW 5-STEP BESPOKE BOOKING WIZARD                                         */}
        {/* ========================================================================= */}
        {!isLoadingBooking && catalogLoaded && studioConfig && !isExistingBookingView && !missingBookingRef && (
          <div className="space-y-8 animate-fade-up">
            {/* 5-Step Stepper Header */}
            <div className="space-y-3 pb-6 border-b border-[#E5DECF]">
              <div className="flex items-center justify-between text-xs tracking-wider">
                <span className="text-[10px] font-mono uppercase font-bold text-[#C9A96E] tracking-[0.2em]">
                  LamSparks Atelier Booking
                </span>
                <span className="text-[10px] font-mono uppercase font-bold text-[#1A1410] tracking-wider">
                  Step {step} of 5
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
                {[
                  { num: 1, label: "Session" },
                  { num: 2, label: "Package" },
                  { num: 3, label: "Date & Time" },
                  { num: 4, label: "Your Details" },
                  { num: 5, label: "Deposit" },
                ].map((s) => (
                  <div key={s.num} className="space-y-1.5">
                    <div
                      className={`h-1 rounded-full transition-all duration-300 ${
                        step >= s.num ? "bg-[#C9A96E]" : "bg-[#E5DECF]"
                      }`}
                    />
                    <span
                      className={`hidden sm:block text-[10px] uppercase tracking-wider font-semibold transition-colors ${
                        step === s.num
                          ? "text-[#1A1410]"
                          : step > s.num
                          ? "text-[#C9A96E]"
                          : "text-[#6E6359]/60"
                      }`}
                    >
                      {s.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <AnimatePresence mode="wait">
              {/* STEP 1: SESSION DISCOVERY ("WHAT ARE WE SHOOTING?") */}
              {step === 1 && (
                <motion.div
                  key="step-1"
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-8 step-transition"
                >
                <div className="text-center max-w-2xl mx-auto space-y-2">
                  <h1 className="font-headline uppercase tracking-tight text-[#1A1410] font-black text-4xl sm:text-6xl md:text-7xl leading-[0.95]">
                    WHAT ARE WE <span className="text-[#C9A96E]">SHOOTING?</span>
                  </h1>
                  <p className="text-xs sm:text-sm text-[#6E6359] font-sans">
                    Choose a session to see its packages, prices and terms.
                  </p>
                </div>

                {/* 4-Column Responsive Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                  {Object.values(liveSessions).map((st: any) => {
                    const lowestPrice = livePackages
                      .filter((p) => p.sessionType === st.slug && p.price !== null)
                      .reduce((min, p) => (p.price && p.price < min ? p.price : min), Infinity);
                    const displayPrice = lowestPrice !== Infinity ? lowestPrice : st.fromPrice;

                    return (
                      <div
                        key={st.slug}
                        className="group relative rounded-3xl overflow-hidden bg-[#1A1410] border border-[#E5DECF] shadow-md flex flex-col justify-end min-h-[380px] sm:min-h-[420px] transition-all duration-300 hover:shadow-xl hover:-translate-y-1"
                      >
                        {/* Background Image */}
                        <img
                          src={st.heroImage || "/images/client/weddings_1.webp"}
                          alt={st.title}
                          className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                        {/* Soft Gradient Overlay */}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/10" />

                        {/* Card Details */}
                        <div className="relative z-10 p-5 text-white flex flex-col justify-end space-y-3">
                          <div className="space-y-1">
                            <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-[#C9A96E] block font-mono">
                              {st.standardDeliveryDays ? `${st.standardDeliveryDays} · ` : ""}
                              {displayPrice ? `From ₦${displayPrice.toLocaleString()}` : "Bespoke Consultation"}
                            </span>
                            <h3 className="font-headline text-2xl sm:text-3xl uppercase tracking-tight text-white font-black leading-none">
                              {st.title}
                            </h3>
                          </div>
                          <p className="text-xs text-white/80 line-clamp-2 font-sans font-normal leading-relaxed">
                            {st.tagline || st.description}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleSelectSession(st.slug)}
                            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-full bg-[#C9A96E] hover:bg-[#b5955a] text-[#111111] text-xs font-bold uppercase tracking-wider transition-all shadow-sm group-hover:shadow"
                          >
                            <span>See packages →</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* STEP 2: PACKAGE PICKER (Inspired by Reference Video 00:21 - 00:24) */}
            {step === 2 && (
              <motion.div
                key="step-2"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-6 sm:space-y-8 step-transition"
              >
                {/* Top Breadcrumb Navigation */}
                <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[#6E6359]">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-1.5 font-bold text-[#1A1410] hover:text-[#C9A96E] transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Change session</span>
                  </button>
                  <span className="text-[#E5DECF]">/</span>
                  <span className="text-[#C9A96E] font-semibold">{liveSessions[sessionType]?.title}</span>
                  <span className="text-[#E5DECF]">/</span>
                  <span className="text-[#6E6359]">Choose a package</span>
                </div>

                {/* Headline: "Pick your package" with key word in gold */}
                <div>
                  <h1 className="font-serif text-3xl sm:text-5xl text-[#1A1410] font-normal">
                    Pick your <span className="text-[#C9A96E] italic font-serif">package</span>
                  </h1>
                  <p className="text-xs sm:text-sm text-[#6E6359] mt-1.5">
                    Select the collection that fits your celebration. Duration, outfit counts, and inclusions are clearly detailed.
                  </p>
                </div>

                {/* Two-Column Editorial Package Picker: Bespoke Photo on Left (Sticky) + Package Cards on Right */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  {/* Left Column: Bespoke Service Editorial Portrait (Sticky on Desktop) */}
                  <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
                    <div className="relative rounded-3xl overflow-hidden shadow-md border border-[#E5DECF] bg-[#F8F4EE] group aspect-[3/4] sm:aspect-[4/5] lg:aspect-[3/4]">
                      <img
                        src={liveSessions[sessionType]?.heroImage || "/images/client/weddings_3.webp"}
                        alt={liveSessions[sessionType]?.title}
                        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent flex flex-col justify-end p-5 text-white">
                        <span className="text-[9px] font-mono uppercase tracking-[0.2em] text-[#C9A96E] font-bold block mb-1">
                          LamSparks Atelier · Abuja
                        </span>
                        <h3 className="font-serif text-2xl text-white font-medium leading-tight">
                          {liveSessions[sessionType]?.title}
                        </h3>
                        <p className="text-xs text-white/80 line-clamp-2 mt-1 font-sans">
                          {liveSessions[sessionType]?.tagline}
                        </p>
                        <div className="pt-3 mt-3 border-t border-white/20 flex items-center justify-between text-[11px] text-white/90">
                          <span>{liveSessions[sessionType]?.standardDeliveryDays || "5–7 business days"}</span>
                          <span className="font-serif font-bold text-[#C9A96E]">
                            {(() => {
                              if (sessionType === "family" && peopleCount > studioConfig.family.tierBMax) {
                                return "Quoted separately";
                              }
                              if (sessionType === "family" && studioConfig.family.packages.length > 0) {
                                const minBase = Math.min(
                                  ...studioConfig.family.packages.map((fp) =>
                                    familyTierInfo.tier === "tierB" ? fp.priceTierB : fp.priceTierA
                                  )
                                );
                                const homeAdd =
                                  familyLocationType === "home" && homeZone === "abuja"
                                    ? studioConfig.family.homeAbujaLogisticsFee
                                    : 0;
                                return `From ₦${(minBase + homeAdd).toLocaleString()}`;
                              }
                              return liveSessions[sessionType]?.fromPrice
                                ? `From ₦${liveSessions[sessionType].fromPrice.toLocaleString()}`
                                : "Bespoke";
                            })()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <p className="px-1 text-[11px] text-[#6E6359] leading-relaxed hidden lg:block">
                      <span className="font-semibold text-[#1A1410]">Atelier Craft Promise:</span>{" "}
                      {liveSessions[sessionType]?.description || "Unhurried, intentional studio sessions tailored to your celebration."}
                    </p>
                  </div>

                  {/* Right Column: Package Cards Grid & Terms Card */}
                  <div className="lg:col-span-8 space-y-6">
                    {/* FAMILY PORTRAITS ONLY: Compact Group Size & Session Location */}
                    {sessionType === "family" && (
                      <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FDFBF8] border border-[#C9A96E]/60 shadow-xs space-y-3">
                        <div className="flex items-center justify-between gap-2.5 flex-wrap sm:flex-nowrap">
                          <div className="min-w-0">
                            <span className="text-[9px] uppercase tracking-[0.18em] font-mono text-[#C9A96E] font-bold block">
                              Step 1 · Group Size (incl. children &amp; babies)
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap mt-1">
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#1A1410] text-[#C9A96E] font-mono">
                                {familyTierInfo.label}
                              </span>
                              <button
                                type="button"
                                onClick={() => setPeopleCount(16)}
                                className={`text-[11px] px-2 py-0.5 rounded-full border transition-colors ${
                                  peopleCount > studioConfig.family.tierBMax
                                    ? "bg-amber-900 text-white border-amber-900 font-bold"
                                    : "bg-[#F8F4EE] text-[#6E6359] border-[#E5DECF] hover:border-[#C9A96E]"
                                }`}
                              >
                                16+?
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 bg-[#F8F4EE] p-1 rounded-xl border border-[#E5DECF]">
                            <button
                              type="button"
                              onClick={() => setPeopleCount((p) => Math.max(2, p - 1))}
                              disabled={peopleCount <= 2}
                              className="w-7 h-7 rounded-lg bg-white border border-[#E5DECF] hover:border-[#1A1410] text-[#1A1410] disabled:opacity-30 flex items-center justify-center font-bold text-sm"
                              aria-label="Decrease number of people"
                            >
                              -
                            </button>
                            <span className="font-mono font-bold text-xs sm:text-sm text-[#1A1410] px-2 min-w-[74px] text-center">
                              {peopleCount} {peopleCount === 1 ? "person" : "people"}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPeopleCount((p) => Math.min(25, p + 1))}
                              className="w-7 h-7 rounded-lg bg-white border border-[#E5DECF] hover:border-[#1A1410] text-[#1A1410] flex items-center justify-center font-bold text-sm"
                              aria-label="Increase number of people"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <p className="text-[11px] text-[#6E6359] leading-snug">
                          Extra people on the day: <strong className="text-[#1A1410]">₦{studioConfig.family.additionalPersonSameTierFee.toLocaleString()}</strong> each in the same tier, or the package tier difference.
                        </p>

                        {/* Studio vs Home Session Toggle (Compact 2-col row on mobile & desktop) */}
                        {peopleCount <= studioConfig.family.tierBMax && (
                          <div className="pt-2.5 border-t border-[#E5DECF]/80 space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setFamilyLocationType("studio")}
                                className={`px-3 py-2 rounded-xl border text-left transition-all ${
                                  familyLocationType === "studio"
                                    ? "bg-[#1A1410] text-[#FDFBF8] border-[#1A1410]"
                                    : "bg-[#F8F4EE] text-[#1A1410] border-[#E5DECF] hover:border-[#C9A96E]"
                                }`}
                              >
                                <div className="font-semibold text-xs">Studio Session</div>
                                <div className={`text-[10px] leading-tight mt-0.5 line-clamp-2 ${familyLocationType === "studio" ? "text-white/75" : "text-[#6E6359]"}`}>
                                  {studioConfig.studioLocationNote || "Abuja location confirmed on booking."}
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => setFamilyLocationType("home")}
                                className={`px-3 py-2 rounded-xl border text-left transition-all ${
                                  familyLocationType === "home"
                                    ? "bg-[#1A1410] text-[#FDFBF8] border-[#1A1410]"
                                    : "bg-[#F8F4EE] text-[#1A1410] border-[#E5DECF] hover:border-[#C9A96E]"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-semibold text-xs">Home Session</span>
                                  <span className="text-[10px] font-mono font-bold text-[#C9A96E]">
                                    +₦{studioConfig.family.homeAbujaLogisticsFee.toLocaleString()}
                                  </span>
                                </div>
                                <div className={`text-[10px] leading-tight mt-0.5 line-clamp-2 ${familyLocationType === "home" ? "text-white/75" : "text-[#6E6359]"}`}>
                                  Abuja home setup (outside Abuja quoted).
                                </div>
                              </button>
                            </div>

                            {familyLocationType === "home" && (
                              <div className="p-2.5 rounded-xl bg-[#F8F4EE] border border-[#E5DECF] space-y-2">
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setHomeZone("abuja")}
                                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                                      homeZone === "abuja"
                                        ? "bg-[#1A1410] text-white border-[#1A1410]"
                                        : "bg-white text-[#6E6359] border-[#E5DECF]"
                                    }`}
                                  >
                                    Within Abuja (+₦{studioConfig.family.homeAbujaLogisticsFee.toLocaleString()})
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setHomeZone("outside")}
                                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                                      homeZone === "outside"
                                        ? "bg-[#1A1410] text-white border-[#1A1410]"
                                        : "bg-white text-[#6E6359] border-[#E5DECF]"
                                    }`}
                                  >
                                    Outside Abuja ({studioConfig.family.homeOutsideAbujaLabel})
                                  </button>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#1A1410] mb-1">
                                    Home Area or Address
                                  </label>
                                  <input
                                    type="text"
                                    value={homeAddress}
                                    onChange={(e) => setHomeAddress(e.target.value)}
                                    placeholder={
                                      homeZone === "outside"
                                        ? "City / State and estate area..."
                                        : "e.g., Wuse II, Gwarinpa, Guzape, Asokoro, Abuja"
                                    }
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DECF] bg-white text-xs text-[#1A1410] focus:outline-none focus:border-[#C9A96E]"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* 16+ Families Quote Notice OR Package Cards Grid */}
                    {sessionType === "family" && peopleCount > studioConfig.family.tierBMax ? (
                      <div className="p-6 sm:p-8 rounded-3xl bg-[#FDFBF8] border border-amber-300 shadow-sm space-y-4">
                        <span className="text-[10px] uppercase tracking-[0.2em] font-mono text-amber-800 font-bold block">
                          Custom Large-Family Quote Required
                        </span>
                        <h3 className="font-serif text-2xl text-[#1A1410]">
                          Families of more than {studioConfig.family.tierBMax} are quoted separately
                        </h3>
                        <p className="text-xs sm:text-sm text-[#6E6359] leading-relaxed">
                          Because groups above {studioConfig.family.tierBMax} people require custom studio staging, lighting, and timing, please request a bespoke quote or message Osemene directly on WhatsApp.
                        </p>
                        <div className="flex flex-wrap gap-3 pt-2">
                          <button
                            type="button"
                            onClick={() => handleSelectSession("not-sure")}
                            className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#1A1410] text-white hover:bg-[#C9A96E] hover:text-[#111111] text-xs font-bold uppercase tracking-wider transition-colors"
                          >
                            <span>Go to Bespoke Request</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={`https://wa.me/${(studioConfig.contactWhatsapp || "+2348130847299").replace(/\D/g, "")}?text=${encodeURIComponent(
                              `Hello Osemene, we'd like a quote for a Family Portrait session for ${peopleCount} people.`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 px-6 py-3 rounded-full border border-[#E5DECF] bg-[#F8F4EE] text-[#1A1410] hover:border-[#C9A96E] text-xs font-bold uppercase tracking-wider transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                            <span>Message Osemene</span>
                          </a>
                        </div>
                      </div>
                    ) : sessionType === "not-sure" ? (
                      <div className="p-6 sm:p-8 rounded-3xl bg-[#FDFBF8] border border-[#C9A96E]/50 shadow-sm space-y-3">
                        <span className="text-[10px] uppercase tracking-[0.2em] font-mono text-[#C9A96E] font-bold block">
                          Bespoke Collection · Quote Prepared After Enquiry
                        </span>
                        <div className="flex items-baseline justify-between gap-4 border-b border-[#E5DECF] pb-3">
                          <h3 className="font-serif text-2xl text-[#1A1410]">Bespoke Consultation</h3>
                          <span className="font-serif text-2xl font-bold text-[#1A1410]">₦0</span>
                        </div>
                        <p className="text-xs sm:text-sm text-[#6E6359] leading-relaxed">
                          Share your outfits, mood board, and ideas below. Bespoke requests reserve without an upfront fee (₦0) — Osemene will set and share your tailored quote directly after reviewing your scope.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {currentPackages.map((pkg) => {
                          const isSelected = selectedPackage?.id === pkg.id;
                          const famPkg = sessionType === "family" ? findFamilyPackage(pkg.id || pkg.name, studioConfig) : null;
                          const basePrice =
                            sessionType === "family" && famPkg
                              ? familyTierInfo.tier === "tierB"
                                ? famPkg.priceTierB
                                : famPkg.priceTierA
                              : pkg.price || 0;
                          const homeAddOn =
                            sessionType === "family" &&
                            familyLocationType === "home" &&
                            homeZone === "abuja"
                              ? studioConfig.family.homeAbujaLogisticsFee
                              : 0;
                          const livePrice = basePrice + homeAddOn;
                          return (
                            <div
                              key={pkg.id}
                              onClick={() => setPackageId(pkg.id)}
                              className={`p-6 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between relative ${
                                isSelected
                                  ? "bg-[#FDFBF8] border-[#C9A96E] ring-2 ring-[#C9A96E] shadow-lg scale-[1.01]"
                                  : "bg-[#FDFBF8]/80 border-[#E5DECF] hover:border-[#C9A96E]/60 hover:bg-[#FDFBF8]"
                              }`}
                            >
                              {/* Radio Dot indicator */}
                              <div className="flex items-start justify-between gap-3 mb-3">
                                <div>
                                  <h3 className="font-serif text-xl sm:text-2xl text-[#1A1410] font-medium leading-snug">
                                    {pkg.name}
                                  </h3>
                                  <span className="text-xs font-semibold text-[#6E6359]">
                                    {sessionType === "family"
                                      ? familyTierInfo.label
                                      : (pkg as any)?.durationMinutes
                                      ? `${(pkg as any).durationMinutes} mins`
                                      : "Standard Duration"}
                                  </span>
                                </div>
                                <div
                                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-1 transition-all ${
                                    isSelected
                                      ? "border-[#C9A96E] bg-[#C9A96E]"
                                      : "border-[#E5DECF] bg-transparent"
                                  }`}
                                >
                                  {isSelected && <div className="w-2 h-2 rounded-full bg-[#1A1410]" />}
                                </div>
                              </div>

                              {/* Price */}
                              <div className="py-2 border-y border-[#E5DECF]/80 my-3">
                                <span className="text-[10px] text-[#6E6359] uppercase tracking-wider block">
                                  {sessionType === "family"
                                    ? familyLocationType === "home"
                                      ? homeZone === "outside"
                                        ? `Home Session · Outside Abuja (${familyTierInfo.label})`
                                        : `Home Session · Abuja (${familyTierInfo.label})`
                                      : `Studio Price (${familyTierInfo.label})`
                                    : "Session Rate"}
                                </span>
                                <span className="font-serif text-2xl font-bold text-[#1A1410] block">
                                  ₦{livePrice.toLocaleString()}
                                </span>
                                {sessionType === "family" && familyLocationType === "home" && homeZone === "abuja" && homeAddOn > 0 && (
                                  <span className="text-[10px] text-[#6E6359] font-mono block mt-0.5">
                                    ₦{basePrice.toLocaleString()} base + ₦{homeAddOn.toLocaleString()} Abuja home setup
                                  </span>
                                )}
                                {sessionType === "family" && familyLocationType === "home" && homeZone === "outside" && (
                                  <span className="text-[10px] text-[#C9A96E] font-medium block mt-0.5">
                                    + {studioConfig.family.homeOutsideAbujaLabel}
                                  </span>
                                )}
                              </div>

                              {/* Inclusions */}
                              <ul className="space-y-2 mb-4 text-xs text-[#6E6359] flex-1">
                                {(pkg.inclusions || []).map((inc: string, i: number) => (
                                  <li key={i} className="flex items-start gap-2">
                                    <Check className="w-3.5 h-3.5 text-[#C9A96E] shrink-0 mt-0.5" />
                                    <span>{inc}</span>
                                  </li>
                                ))}
                              </ul>

                              <div className="pt-2">
                                <span
                                  className={`text-[11px] uppercase tracking-wider font-bold block ${
                                    isSelected ? "text-[#C9A96E]" : "text-[#6E6359]"
                                  }`}
                                >
                                  {isSelected ? "Selected ✓" : "Click to select"}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Wardrobe & Outfit Selection Card (Stage 2: Package & Look Setup) */}
                    <div className="p-5 sm:p-6 rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] shadow-xs space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <span className="text-[10px] uppercase tracking-[0.2em] font-mono text-[#C9A96E] font-bold block mb-1">
                            Wardrobe &amp; Styling Setup
                          </span>
                          <h3 className="font-serif text-lg sm:text-xl text-[#1A1410] font-medium leading-snug">
                            Outfits &amp; Look Changes Planned
                          </h3>
                          <p className="text-xs text-[#6E6359] mt-0.5">
                            How many wardrobe changes or distinct looks will you be wearing during this session?
                          </p>
                        </div>

                        {/* Outfit Counter Stepper */}
                        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 bg-[#F8F4EE] p-1.5 rounded-2xl border border-[#E5DECF]">
                          <button
                            type="button"
                            onClick={() => setOutfitCount((prev) => Math.max(1, prev - 1))}
                            disabled={outfitCount <= 1}
                            className="w-8 h-8 rounded-xl bg-white border border-[#E5DECF] hover:border-[#1A1410] text-[#1A1410] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center font-bold text-base transition-colors shadow-2xs"
                            aria-label="Decrease outfit count"
                          >
                            -
                          </button>
                          <div className="px-3.5 py-1 text-center min-w-[84px]">
                            <span className="font-mono font-bold text-sm text-[#1A1410] block">
                              {outfitCount} {outfitCount === 1 ? "Outfit" : "Outfits"}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setOutfitCount((prev) => Math.min(8, prev + 1))}
                            disabled={outfitCount >= 8}
                            className="w-8 h-8 rounded-xl bg-white border border-[#E5DECF] hover:border-[#1A1410] text-[#1A1410] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center font-bold text-base transition-colors shadow-2xs"
                            aria-label="Increase outfit count"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Quick Select Buttons */}
                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E5DECF]/60">
                        <span className="text-[11px] text-[#6E6359] font-medium mr-1">Quick Select:</span>
                        {[1, 2, 3, 4, 5].map((num) => (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setOutfitCount(num)}
                            className={`px-3 py-1 rounded-full text-xs font-semibold transition-all border ${
                              outfitCount === num
                                ? "bg-[#1A1410] text-[#FDFBF8] border-[#1A1410] shadow-xs"
                                : "bg-[#F8F4EE] text-[#6E6359] border-[#E5DECF] hover:border-[#C9A96E] hover:text-[#1A1410]"
                            }`}
                          >
                            {num} {num === 1 ? "Outfit" : "Outfits"}
                          </button>
                        ))}
                      </div>

                      {/* Outfits & Mood Board Row (Side-by-side on desktop, file upload only) */}
                      <div className="pt-4 border-t border-[#E5DECF]/60 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                        <div className="md:col-span-7">
                          <label className="block text-xs uppercase tracking-wider font-bold text-[#1A1410] mb-1.5">
                            Outfits you plan to wear / colours
                          </label>
                          <input
                            type="text"
                            value={outfitsText}
                            onChange={(e) => setOutfitsText(e.target.value)}
                            placeholder="e.g., White shirts & denim, emerald traditional agbada..."
                            className="w-full h-[44px] px-4 rounded-xl border border-[#E5DECF] bg-[#F8F4EE] text-xs sm:text-sm text-[#1A1410] focus:bg-white focus:outline-none focus:border-[#C9A96E]"
                          />
                        </div>

                        <div className="md:col-span-5">
                          <label className="block text-xs uppercase tracking-wider font-bold text-[#1A1410] mb-1.5">
                            Mood Board Photo <span className="text-[#6E6359] font-normal">(optional)</span>
                          </label>
                          {!moodBoardUrl ? (
                            <label className="w-full h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-[#E5DECF] bg-[#F8F4EE] hover:border-[#C9A96E] hover:bg-white text-xs font-semibold text-[#1A1410] cursor-pointer transition-colors">
                              {isUploadingMoodBoard ? (
                                <Loader2 className="w-4 h-4 animate-spin text-[#C9A96E]" />
                              ) : (
                                <UploadCloud className="w-4 h-4 text-[#C9A96E]" />
                              )}
                              <span>{isUploadingMoodBoard ? "Uploading photo..." : "Upload Inspiration Photo"}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={isUploadingMoodBoard}
                                onChange={handleMoodBoardUpload}
                              />
                            </label>
                          ) : (
                            <div className="h-[44px] px-2.5 rounded-xl border border-[#C9A96E]/60 bg-[#F8F4EE] flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <img
                                  src={moodBoardUrl}
                                  alt="Mood board preview"
                                  className="w-7 h-7 rounded-md object-cover border border-[#E5DECF] shrink-0"
                                />
                                <span className="text-xs font-medium text-[#1A1410] truncate">
                                  Photo attached
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <label className="text-[11px] font-semibold text-[#C9A96E] hover:text-[#1A1410] cursor-pointer">
                                  Change
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    disabled={isUploadingMoodBoard}
                                    onChange={handleMoodBoardUpload}
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => setMoodBoardUrl("")}
                                  className="text-[11px] font-semibold text-rose-700 hover:underline"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          )}
                          {moodBoardError && <p className="text-[11px] text-rose-700 mt-1">{moodBoardError}</p>}
                        </div>
                      </div>
                    </div>

                    {/* Terms & Conditions Card Under Packages */}
                    <div className="p-5 sm:p-6 rounded-3xl bg-[#F8F4EE] border border-[#E5DECF] space-y-4">
                      <div className="flex items-center justify-between gap-2 text-[#1A1410]">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-[#C9A96E]" />
                          <span className="font-bold text-xs uppercase tracking-widest text-[#1A1410]">
                            Key Studio Policies &amp; Terms
                          </span>
                        </div>
                        <Link href="/terms" target="_blank" className="text-[11px] font-bold text-[#C9A96E] hover:underline">
                          Full Terms →
                        </Link>
                      </div>
                      <ul className="space-y-2.5 text-xs text-[#6E6359] leading-relaxed">
                        <li className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C9A96E] shrink-0 mt-1.5" />
                          <span>
                            <strong className="text-[#1A1410]">We do not release our raw files.</strong> Raw, unedited camera files are never provided under any package.
                          </span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C9A96E] shrink-0 mt-1.5" />
                          <span>
                            <strong className="text-[#1A1410]">Booking Deposit:</strong> A {estimate.depositPercent}% non-refundable deposit secures your date and time. The remaining balance ({100 - estimate.depositPercent}%) plus any session-day charges are due on session day or right after.
                          </span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C9A96E] shrink-0 mt-1.5" />
                          <span>
                            <strong className="text-[#1A1410]">Extra Edited Copies:</strong>{" "}
                            {sessionType === "family"
                              ? `₦${studioConfig.family.extraPictureTierAFee.toLocaleString()} per picture (2–${studioConfig.family.tierAMax} people) or ₦${studioConfig.family.extraPictureTierBFee.toLocaleString()} per picture (${studioConfig.family.tierAMax + 1}–${studioConfig.family.tierBMax} people).`
                              : (() => {
                                  const picAddOn = (studioConfig.addOns || []).find(
                                    (a) =>
                                      /extra.*picture|retouched.*picture|edited.*picture/i.test(a.name) &&
                                      (a.sessionType === sessionType || a.sessionType === "all")
                                  );
                                  return picAddOn
                                    ? `₦${picAddOn.price.toLocaleString()} per additional edited picture.`
                                    : "Additional edited pictures are billed at your session tier rate.";
                                })()}
                          </span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C9A96E] shrink-0 mt-1.5" />
                          <span>
                            <strong className="text-[#1A1410]">Rescheduling &amp; Punctuality:</strong> Rescheduling requires at least {studioConfig.rescheduleNoticeHours} hours notice. A {studioConfig.gracePeriodMinutes}-minute grace period applies, after which a ₦{studioConfig.latenessFeeAmount.toLocaleString()} {studioConfig.latenessFeePerHour ? "per hour " : ""}lateness fee applies.
                          </span>
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>

                {/* Sticky Bottom Total Bar */}
                {!(sessionType === "family" && peopleCount > studioConfig.family.tierBMax) && (
                  <div className="sticky bottom-4 z-30 p-4 sm:p-5 rounded-2xl bg-[#1A1410] text-[#FDFBF8] shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div>
                      <span className="text-[10px] text-[#C9A96E] uppercase tracking-widest font-bold block">
                        Selected: {selectedPackage?.name || estimate.packageName} · {outfitCount} {outfitCount === 1 ? "Outfit" : "Outfits"}
                        {sessionType === "family"
                          ? ` · ${familyTierInfo.label}${
                              familyLocationType === "home"
                                ? homeZone === "outside"
                                  ? " · Home (Outside Abuja)"
                                  : " · Home (Abuja)"
                                : " · Studio"
                            }`
                          : ""}
                      </span>
                      <div className="text-sm sm:text-base font-medium">
                        {estimate.quoteRequired
                          ? "Bespoke Quote: ₦0 today (Quoted after scope review)"
                          : `Total ₦${estimate.total.toLocaleString()} · Deposit to book ₦${estimate.depositAmount.toLocaleString()} (${estimate.depositPercent}%)`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3 rounded-full bg-[#C9A96E] hover:bg-[#b5955a] text-[#111111] font-sans text-xs uppercase tracking-wider font-bold transition-all shadow-md group"
                    >
                      <span>Choose a Date</span>
                      <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                    </button>
                  </div>
                )}
              </motion.div>
            )}

            {/* STEP 3: LIVE CALENDAR & TIME (Inspired by Reference Video 00:27 - 00:30) */}
            {step === 3 && (
              <motion.div
                key="step-3"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-8 step-transition"
              >
                {/* Breadcrumb Navigation */}
                <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[#6E6359] mb-3">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="inline-flex items-center gap-1 font-semibold text-[#1A1410] hover:text-[#C9A96E] transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Packages</span>
                  </button>
                  <span>/</span>
                  <span className="text-[#C9A96E] font-medium">{liveSessions[sessionType]?.title}</span>
                  <span>/</span>
                  <span className="text-[#6E6359]">{selectedPackage?.name}</span>
                  <span>/</span>
                  <span>Date &amp; Time</span>
                </div>

                <div>
                  <h1 className="font-serif text-3xl sm:text-5xl text-[#1A1410] font-normal">
                    Free or booked,{" "}
                    <span className="text-[#C9A96E] italic font-serif">at a glance</span>
                  </h1>
                  <p className="text-xs sm:text-sm text-[#6E6359] mt-1.5">
                    Checking Osemene&apos;s calendar... Pick your preferred date and session time slot.
                  </p>
                </div>

                {/* Two-Column Calendar Layout */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  {/* Left Col: Calendar Grid */}
                  <div className="lg:col-span-7 p-6 sm:p-8 rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] shadow-sm space-y-6">
                    {/* Month Navigator */}
                    <div className="flex items-center justify-between pb-4 border-b border-[#E5DECF]">
                      <h3 className="font-serif text-2xl text-[#1A1410] font-normal">
                        {monthName}
                      </h3>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={prevMonth}
                          className="w-9 h-9 rounded-full border border-[#E5DECF] hover:border-[#1A1410] flex items-center justify-center text-[#1A1410] hover:bg-[#F8F4EE] transition-colors"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={nextMonth}
                          className="w-9 h-9 rounded-full border border-[#E5DECF] hover:border-[#1A1410] flex items-center justify-center text-[#1A1410] hover:bg-[#F8F4EE] transition-colors"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Day-of-week header */}
                    <div className="grid grid-cols-7 gap-1 text-center">
                      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                        <span key={day} className="text-[11px] uppercase tracking-wider font-bold text-[#6E6359] py-1">
                          {day}
                        </span>
                      ))}
                    </div>

                    {/* Calendar Day Grid (Square & Generous 2x Proportion) */}
                    <div className="grid grid-cols-7 gap-2 sm:gap-2.5">
                      {calendarDays.map((cd, idx) => {
                        if (!cd.isCurrentMonth) {
                          return <div key={idx} className="w-full aspect-square" />;
                        }

                        const isSelected = selectedDate === cd.dateStr;
                        const isUnavailable = cd.isPast || cd.isBlocked || cd.openCount === 0;

                        return (
                          <button
                            key={cd.dateStr}
                            type="button"
                            disabled={isUnavailable}
                            onClick={() => {
                              setSelectedDate(cd.dateStr);
                              setTimeSlot("");
                            }}
                            className={`w-full aspect-square rounded-2xl flex flex-col items-center justify-center relative text-sm sm:text-base md:text-lg font-semibold transition-all ${
                              isSelected
                                ? "bg-[#1A1410] text-[#FDFBF8] shadow-lg ring-2 ring-[#C9A96E] scale-[1.03]"
                                : isUnavailable
                                ? "text-[#6E6359]/30 cursor-not-allowed bg-transparent"
                                : "hover:bg-[#F8F4EE] text-[#1A1410] hover:text-[#C9A96E] border border-transparent hover:border-[#E5DECF] shadow-xs hover:scale-[1.02]"
                            }`}
                          >
                            <span className="leading-none">{cd.dayNum}</span>
                            {!isUnavailable && !isSelected && (
                              <span className="w-2 h-2 rounded-full bg-emerald-500 mt-1.5" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Legend */}
                    <div className="pt-4 border-t border-[#E5DECF] flex items-center justify-between flex-wrap gap-4 text-xs text-[#6E6359]">
                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          <span>Free Slot</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-[#1A1410]" />
                          <span>Selected Day</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-[#E5DECF]" />
                          <span>Full / Closed</span>
                        </div>
                      </div>
                      {isLoadingAvailability && (
                        <span className="text-[11px] font-mono text-[#C9A96E] flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" /> Syncing live calendar...
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Col: Sticky Time Slots grouped by Morning, Afternoon, Evening */}
                  <div className="lg:col-span-5 lg:sticky lg:top-24 p-6 sm:p-8 rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] shadow-sm space-y-6">
                    <div>
                      <span className="text-[10px] text-[#C9A96E] uppercase tracking-wider font-bold block mb-1">
                        Select Session Time
                      </span>
                      <h3 className="font-serif text-2xl text-[#1A1410]">
                        {selectedDate
                          ? new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", {
                              weekday: "long",
                              month: "long",
                              day: "numeric",
                            })
                          : "Pick a date first"}
                      </h3>
                      <p className="text-xs text-[#6E6359] mt-0.5">
                        {blockedDays.includes(selectedDate)
                          ? "Studio is closed on this selected date."
                          : "Booked slots & active 20-hour holds are locked in real time."}
                      </p>
                    </div>

                    <div className="space-y-4">
                      {Array.from(new Set(TIME_SLOTS.map((s) => s.period || "Session Times"))).map((period) => {
                        const slots = TIME_SLOTS.filter((s) => (s.period || "Session Times") === period);
                        if (slots.length === 0) return null;
                        return (
                          <div key={period} className="space-y-2">
                            <span className="text-[10px] uppercase font-bold tracking-wider text-[#6E6359] block">
                              {period}
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                              {slots.map((slot) => {
                                const isSelected = timeSlot === slot.id;
                                const { available, badge } = getSlotStatus(selectedDate, slot.id);
                                return (
                                  <button
                                    key={slot.id}
                                    type="button"
                                    disabled={!selectedDate || !available}
                                    onClick={() => setTimeSlot(slot.id)}
                                    className={`p-3 rounded-xl border text-xs font-semibold transition-all flex items-center justify-between ${
                                      isSelected
                                        ? "bg-[#1A1410] text-[#FDFBF8] border-[#1A1410] shadow-sm"
                                        : !selectedDate || !available
                                        ? "bg-[#F8F4EE]/50 text-[#6E6359]/40 border-transparent cursor-not-allowed line-through"
                                        : "bg-[#F8F4EE] text-[#1A1410] border-[#E5DECF] hover:border-[#C9A96E]"
                                    }`}
                                  >
                                    <span>{slot.label}</span>
                                    {!available && selectedDate ? (
                                      <span className="text-[9px] font-mono uppercase no-underline text-[#6E6359]/70">
                                        {badge}
                                      </span>
                                    ) : (
                                      <Clock className={`w-3.5 h-3.5 ${isSelected ? "text-[#C9A96E]" : "text-[#6E6359]"}`} />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Sticky Bottom Total Bar */}
                <div className="sticky bottom-4 z-30 p-4 sm:p-5 rounded-2xl bg-[#1A1410] text-[#FDFBF8] shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div>
                    <span className="text-[10px] text-[#C9A96E] uppercase tracking-widest font-bold block">
                      {selectedPackage?.name} · {selectedDate || "Select day"} {timeSlot ? `at ${timeSlot}` : ""}
                    </span>
                    <div className="text-sm sm:text-base font-medium">
                      Deposit to lock slot: ₦{estimate.depositAmount.toLocaleString()} ({estimate.depositPercent}%)
                    </div>
                  </div>
                  <div className="flex items-center gap-3 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="px-5 py-3 rounded-full text-xs font-semibold text-[#FDFBF8] hover:text-[#C9A96E]"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={!selectedDate || !timeSlot}
                      onClick={() => setStep(4)}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-8 py-3 rounded-full bg-[#C9A96E] hover:bg-[#b5955a] text-[#111111] font-sans text-xs uppercase tracking-wider font-bold transition-all shadow-md group disabled:opacity-40"
                    >
                      <span>Continue to Details</span>
                      <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {/* STEP 4: YOUR DETAILS (Decluttered, Frictionless & Under 30s) */}
            {step === 4 && (
              <motion.div
                key="step-4"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-8 step-transition"
              >
                {/* Breadcrumb Navigation */}
                <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[#6E6359] mb-3">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="inline-flex items-center gap-1 font-semibold text-[#1A1410] hover:text-[#C9A96E] transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Date &amp; Time</span>
                  </button>
                  <span>/</span>
                  <span>Almost Done</span>
                </div>

                <div>
                  <h1 className="font-serif text-3xl sm:text-5xl text-[#1A1410] font-normal">
                    Almost <span className="text-[#C9A96E] italic font-serif">done</span>
                  </h1>
                  <p className="text-xs sm:text-sm text-[#6E6359] mt-1.5">
                    Your contact details and wardrobe notes for session day.
                  </p>
                </div>

                {/* 2-Column Layout: Form on Left, Sticky Summary on Right */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  {/* Left Column: Clean Frictionless Form */}
                  <div className="lg:col-span-7 p-6 sm:p-8 rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] shadow-sm space-y-6">
                    {/* Section 1: Contact Details */}
                    <div className="space-y-4">
                      <span className="text-[10px] uppercase tracking-wider font-bold text-[#C9A96E] block pb-1 border-b border-[#E5DECF]">
                        Client Information
                      </span>

                      {/* Full Name */}
                      <div>
                        <label className="block text-xs uppercase tracking-wider font-bold text-[#1A1410] mb-1.5">
                          Full Name <span className="text-[#C9A96E]">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Amina Bello"
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          className="w-full px-4 py-3 rounded-xl border border-[#E5DECF] bg-[#F8F4EE] text-sm text-[#1A1410] focus:bg-[#FDFBF8] focus:outline-none focus:border-[#C9A96E]"
                        />
                      </div>

                      {/* WhatsApp / Phone */}
                      <div>
                        <label className="block text-xs uppercase tracking-wider font-bold text-[#1A1410] mb-1.5">
                          WhatsApp Phone <span className="text-[#C9A96E]">*</span>
                        </label>
                        <input
                          type="tel"
                          required
                          placeholder="e.g. 0813 084 7299"
                          value={whatsappPhone}
                          onChange={(e) => setWhatsappPhone(e.target.value)}
                          className="w-full px-4 py-3 rounded-xl border border-[#E5DECF] bg-[#F8F4EE] text-sm text-[#1A1410] focus:bg-[#FDFBF8] focus:outline-none focus:border-[#C9A96E]"
                        />
                        <span className="text-[11px] text-[#6E6359] mt-1 block">
                          Nigerian numbers normalized automatically. Used for shoot coordination &amp; online gallery delivery.
                        </span>
                      </div>

                      {/* Email */}
                      <div>
                        <label className="block text-xs uppercase tracking-wider font-bold text-[#1A1410] mb-1.5">
                          Email Address <span className="text-[#6E6359] font-normal">(for calendar invite &amp; receipt)</span>
                        </label>
                        <input
                          type="email"
                          placeholder="amina@example.com"
                          value={clientEmail}
                          onChange={(e) => setClientEmail(e.target.value)}
                          className="w-full px-4 py-3 rounded-xl border border-[#E5DECF] bg-[#F8F4EE] text-sm text-[#1A1410] focus:bg-[#FDFBF8] focus:outline-none focus:border-[#C9A96E]"
                        />
                      </div>
                    </div>

                    {/* Section 2: Helpful Session Notes & Wardrobe Ideas */}
                    <div className="space-y-4 pt-2">
                      <span className="text-[10px] uppercase tracking-wider font-bold text-[#C9A96E] block pb-1 border-b border-[#E5DECF]">
                        Session Notes &amp; Wardrobe Ideas
                      </span>

                      {/* Session Location Preference (Editable on Step 4 for all sessions) */}
                      <div className="space-y-2.5">
                        <span className="block text-xs uppercase tracking-wider font-bold text-[#1A1410]">
                          Session Location
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label
                            className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                              familyLocationType === "studio"
                                ? "bg-[#FDFBF8] border-[#1A1410]"
                                : "bg-[#F8F4EE]/70 border-[#E5DECF] hover:border-[#C9A96E]"
                            }`}
                          >
                            <input
                              type="radio"
                              name="step4Location"
                              checked={familyLocationType === "studio"}
                              onChange={() => setFamilyLocationType("studio")}
                              className="mt-0.5 accent-[#1A1410]"
                            />
                            <span className="text-xs text-[#1A1410] leading-snug">
                              <strong className="block">Studio Session</strong>
                              <span className="text-[11px] text-[#6E6359]">
                                {studioConfig.studioLocationNote || "Exact Abuja studio location confirmed upon booking."}
                              </span>
                            </span>
                          </label>

                          <label
                            className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                              familyLocationType === "home"
                                ? "bg-[#FDFBF8] border-[#1A1410]"
                                : "bg-[#F8F4EE]/70 border-[#E5DECF] hover:border-[#C9A96E]"
                            }`}
                          >
                            <input
                              type="radio"
                              name="step4Location"
                              checked={familyLocationType === "home"}
                              onChange={() => setFamilyLocationType("home")}
                              className="mt-0.5 accent-[#1A1410]"
                            />
                            <span className="text-xs text-[#1A1410] leading-snug">
                              <strong className="block">
                                Home / Custom Abuja Location
                                {sessionType === "family" && homeZone === "abuja"
                                  ? ` (+₦${studioConfig.family.homeAbujaLogisticsFee.toLocaleString()})`
                                  : ""}
                              </strong>
                              <span className="text-[11px] text-[#6E6359]">
                                {sessionType === "family"
                                  ? "Mobile studio setup brought to your location."
                                  : "Specify your Abuja address or outdoor spot below."}
                              </span>
                            </span>
                          </label>
                        </div>

                        {familyLocationType === "home" && (
                          <div className="space-y-2 pt-1">
                            {sessionType === "family" && (
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => setHomeZone("abuja")}
                                  className={`px-3 py-1 rounded-full text-[11px] font-semibold border ${
                                    homeZone === "abuja"
                                      ? "bg-[#1A1410] text-white border-[#1A1410]"
                                      : "bg-[#F8F4EE] text-[#1A1410] border-[#E5DECF]"
                                  }`}
                                >
                                  Within Abuja (+₦{studioConfig.family.homeAbujaLogisticsFee.toLocaleString()})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setHomeZone("outside")}
                                  className={`px-3 py-1 rounded-full text-[11px] font-semibold border ${
                                    homeZone === "outside"
                                      ? "bg-[#1A1410] text-white border-[#1A1410]"
                                      : "bg-[#F8F4EE] text-[#1A1410] border-[#E5DECF]"
                                  }`}
                                >
                                  Outside Abuja ({studioConfig.family.homeOutsideAbujaLabel})
                                </button>
                              </div>
                            )}
                            <input
                              type="text"
                              value={homeAddress}
                              onChange={(e) => setHomeAddress(e.target.value)}
                              placeholder="Enter your Abuja area / home address or outdoor spot..."
                              className="w-full px-4 py-2.5 rounded-xl border border-[#E5DECF] bg-[#F8F4EE] text-xs sm:text-sm text-[#1A1410] focus:bg-[#FDFBF8] focus:outline-none focus:border-[#C9A96E]"
                            />
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs uppercase tracking-wider font-bold text-[#1A1410] mb-1.5">
                          Shoot Details &amp; Special Requests
                        </label>
                        <textarea
                          rows={3}
                          placeholder="Location ideas, outfits, number of people or children, makeup artist, special requests..."
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          className="w-full px-4 py-3 rounded-xl border border-[#E5DECF] bg-[#F8F4EE] text-sm text-[#1A1410] focus:bg-[#FDFBF8] focus:outline-none focus:border-[#C9A96E] leading-relaxed"
                        />
                      </div>

                      {/* Image Privacy Preference (Clean inline selection, no nested container boxes) */}
                      <div className="pt-4 border-t border-[#E5DECF] space-y-2.5">
                        <span className="block text-xs font-bold uppercase tracking-wider text-[#1A1410]">
                          Image Sharing Preference
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label
                            className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                              privacyChoice === "yes"
                                ? "bg-[#FDFBF8] border-[#1A1410]"
                                : "bg-[#F8F4EE]/70 border-[#E5DECF] hover:border-[#C9A96E]"
                            }`}
                          >
                            <input
                              type="radio"
                              name="privacyChoice"
                              checked={privacyChoice === "yes"}
                              onChange={() => {
                                setPrivacyChoice("yes");
                                setPortfolioConsent(true);
                              }}
                              className="mt-0.5 accent-[#1A1410]"
                            />
                            <span className="text-xs text-[#1A1410] leading-snug">
                              <strong className="block">Sharing allowed</strong>
                              <span className="text-[11px] text-[#6E6359]">Portfolio &amp; social features (₦0)</span>
                            </span>
                          </label>

                          <label
                            className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                              privacyChoice === "no"
                                ? "bg-[#FDFBF8] border-[#1A1410]"
                                : "bg-[#F8F4EE]/70 border-[#E5DECF] hover:border-[#C9A96E]"
                            }`}
                          >
                            <input
                              type="radio"
                              name="privacyChoice"
                              checked={privacyChoice === "no"}
                              onChange={() => {
                                setPrivacyChoice("no");
                                setPortfolioConsent(false);
                              }}
                              className="mt-0.5 accent-[#1A1410]"
                            />
                            <span className="text-xs text-[#1A1410] leading-snug">
                              <strong className="block">Keep my images private</strong>
                              <span className="text-[11px] text-[#6E6359]">
                                {studioConfig.privacyFeeEnabled && studioConfig.privacyFeeAmount > 0 && (studioConfig.privacyFeeScope === "all" || sessionType === "family")
                                  ? `Private gallery fee (+₦${studioConfig.privacyFeeAmount.toLocaleString()})`
                                  : "Written notice · ₦0"}
                              </span>
                            </span>
                          </label>
                        </div>
                      </div>

                      {/* Terms & Conditions Agreement */}
                      <label className="flex items-start gap-2.5 pt-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={termsAgreed}
                          onChange={(e) => setTermsAgreed(e.target.checked)}
                          className="mt-0.5 w-4 h-4 rounded border-[#E5DECF] accent-[#1A1410]"
                        />
                        <span className="text-xs text-[#6E6359] leading-relaxed">
                          I agree to the <span className="font-semibold text-[#1A1410]">{estimate.depositPercent}% non-refundable deposit</span>,{" "}
                          <span className="font-semibold text-[#1A1410]">{100 - estimate.depositPercent}% shoot-day balance</span> (plus any day-of extras), no-raw-files policy, and{" "}
                          <Link
                            href="/terms"
                            target="_blank"
                            className="text-[#1A1410] font-semibold underline underline-offset-2 hover:text-[#C9A96E]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            LamSparks Terms &amp; Conditions
                          </Link>
                          . <span className="text-[#C9A96E]">*</span>
                        </span>
                      </label>
                    </div>

                    <div className="pt-4 border-t border-[#E5DECF] flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold text-[#1A1410] hover:text-[#C9A96E]"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Back</span>
                      </button>

                      <button
                        type="button"
                        disabled={isSubmitting || !clientName.trim() || !whatsappPhone.trim() || !termsAgreed}
                        onClick={handleCreateBooking}
                        className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-[#C9A96E] hover:bg-[#b5955a] text-[#111111] font-sans text-xs uppercase tracking-wider font-bold transition-all disabled:opacity-40 shadow-md group"
                      >
                        {isSubmitting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-[#111111]" />
                            <span>Reserving Slot...</span>
                          </>
                        ) : (
                          <>
                            <span>Book and See Deposit Details</span>
                            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Right Column: Sticky Order Summary Preview */}
                  <div className="lg:col-span-5 rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] shadow-sm overflow-hidden sticky top-24">
                    {/* Compact Editorial Header with Preview Image */}
                    <div className="relative h-36 sm:h-40 w-full bg-[#1A1410]">
                      <img
                        src={liveSessions[sessionType]?.heroImage || "/images/client/weddings_3.webp"}
                        alt={liveSessions[sessionType]?.title}
                        className="w-full h-full object-cover opacity-85"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent flex flex-col justify-end p-5 text-white">
                        <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#C9A96E] font-bold">
                          Reservation Preview
                        </span>
                        <h3 className="font-serif text-xl sm:text-2xl text-white leading-tight mt-0.5">
                          {liveSessions[sessionType]?.title}
                        </h3>
                        <p className="text-xs text-white/80">
                          {selectedPackage?.name} · {estimate.deliveryTimeline}
                        </p>
                      </div>
                    </div>

                    <div className="p-5 sm:p-6 space-y-5">
                      <dl className="divide-y divide-[#E5DECF]/70 text-xs">
                        <div className="py-2 flex items-center justify-between gap-3">
                          <dt className="text-[#6E6359]">Date &amp; Time</dt>
                          <dd className="font-semibold text-[#1A1410] text-right">
                            {selectedDate} · {timeSlot}
                          </dd>
                        </div>
                        <div className="py-2 flex items-center justify-between gap-3">
                          <dt className="text-[#6E6359]">Location</dt>
                          <dd className="font-semibold text-[#1A1410] text-right max-w-[65%]">
                            {familyLocationType === "home"
                              ? homeAddress.trim() ||
                                (sessionType === "family" && homeZone === "outside"
                                  ? "Home (Outside Abuja — Quoted on request)"
                                  : "Home / Custom Location (Abuja)")
                              : studioConfig.studioLocationNote}
                          </dd>
                        </div>
                        {sessionType === "family" && (
                          <div className="py-2 flex items-center justify-between gap-3">
                            <dt className="text-[#6E6359]">People &amp; Tier</dt>
                            <dd className="font-semibold text-[#1A1410] text-right">
                              {peopleCount} people ({familyTierInfo.label})
                            </dd>
                          </div>
                        )}
                        <div className="py-2 flex items-center justify-between gap-3">
                          <dt className="text-[#6E6359]">Outfits Planned</dt>
                          <dd className="font-semibold text-[#1A1410] text-right max-w-[65%]">
                            {outfitCount} {outfitCount === 1 ? "Outfit" : "Outfits"}
                            {outfitsText.trim() ? ` · ${outfitsText.trim()}` : ""}
                          </dd>
                        </div>
                        <div className="py-2 flex items-center justify-between gap-3">
                          <dt className="text-[#6E6359]">Privacy</dt>
                          <dd className="font-semibold text-[#1A1410]">
                            {privacyChoice === "no" ? "Private (No sharing)" : "Sharing allowed"}
                          </dd>
                        </div>
                      </dl>

                      {/* Itemised Line Items */}
                      {estimate.lineItems.length > 0 && (
                        <div className="pt-3 border-t border-[#E5DECF] space-y-1.5 text-[11px]">
                          {estimate.lineItems.map((li) => (
                            <div key={li.id} className="flex items-center justify-between gap-3 text-[#6E6359]">
                              <span className="truncate">{li.label}</span>
                              <span className="font-mono font-semibold text-[#1A1410] tabular-nums shrink-0">
                                {li.amount > 0 ? `₦${li.amount.toLocaleString()}` : estimate.quoteRequired ? "₦0" : li.detail || "₦0"}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Payment Summary Block */}
                      <div className="p-4 rounded-2xl bg-[#F8F4EE] border border-[#E5DECF] space-y-2 text-xs">
                        <div className="flex items-center justify-between text-[#6E6359]">
                          <span>Total Investment</span>
                          <span className="font-bold text-[#1A1410] text-sm tabular-nums">
                            ₦{estimate.total.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[#1A1410] font-semibold pt-2 border-t border-[#E5DECF]/80">
                          <span>Deposit Now ({estimate.depositPercent}%)</span>
                          <span className="font-mono text-sm text-[#1A1410] tabular-nums">
                            ₦{estimate.depositAmount.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[#6E6359]">
                          <span>Shoot-Day Balance ({100 - estimate.depositPercent}%)</span>
                          <span className="font-mono font-semibold text-[#1A1410] tabular-nums">
                            ₦{estimate.balanceAmount.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <p className="text-[11px] text-[#6E6359] leading-relaxed">
                        <strong className="text-[#1A1410]">Raw files notice:</strong> Raw, unedited files are not released under any package.
                      </p>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        )}
      </main>

      {/* ============================================================ */}
      {/* PORTALED MODALS: ALWAYS CENTERED, ESCAPES ALL NESTED LAYOUTS */}
      {/* ============================================================ */}

      {/* 1. Reschedule Modal (Centered, Non-cutoff, Luxury Studio Styling) */}
      {mounted && isRescheduleOpen && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[99999] overflow-y-auto bg-black/65 backdrop-blur-sm p-3 sm:p-6 text-center animate-in fade-in duration-200">
          <div className="flex min-h-full items-center justify-center">
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-lg rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] shadow-2xl text-left overflow-hidden flex flex-col max-h-[calc(100dvh-2.5rem)] animate-in zoom-in-95 duration-200"
            >
              {/* Pinned Modal Header */}
              <div className="p-5 sm:p-6 pb-4 border-b border-[#E5DECF] shrink-0 flex items-center justify-between">
                <div>
                  <h3 className="font-serif text-xl sm:text-2xl text-[#1A1410]">Move to Another Time</h3>
                  <p className="text-xs text-[#6E6359] mt-0.5">
                    Choose a new date and time slot for booking {activeBooking?.referenceCode || ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRescheduleOpen(false)}
                  className="w-8 h-8 rounded-full border border-[#E5DECF] bg-[#F8F4EE] flex items-center justify-center text-[#6E6359] hover:text-[#1A1410] shrink-0 ml-2 transition-colors"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Modal Body */}
              <div className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1">
                {/* Custom In-App Atelier Month Calendar */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-[#F8F4EE] border border-[#E5DECF] space-y-3">
                  {/* Month Navigation */}
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#C9A96E] font-bold block">
                        Atelier Availability
                      </span>
                      <h4 className="font-serif text-lg sm:text-xl text-[#1A1410] font-medium leading-tight">
                        {monthName}
                      </h4>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={prevMonth}
                        className="w-8 h-8 rounded-full border border-[#E5DECF] bg-white hover:border-[#1A1410] flex items-center justify-center text-[#1A1410] transition-colors shadow-2xs"
                        aria-label="Previous month"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={nextMonth}
                        className="w-8 h-8 rounded-full border border-[#E5DECF] bg-white hover:border-[#1A1410] flex items-center justify-center text-[#1A1410] transition-colors shadow-2xs"
                        aria-label="Next month"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Day-of-Week Headers */}
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => (
                      <span key={day} className="text-[10px] uppercase tracking-wider font-bold text-[#6E6359] py-0.5">
                        {day}
                      </span>
                    ))}
                  </div>

                  {/* Days Grid */}
                  <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                    {calendarDays.map((cd, idx) => {
                      if (!cd.isCurrentMonth) {
                        return <div key={idx} className="w-full aspect-square" />;
                      }

                      const isSelected = selectedDate === cd.dateStr;
                      const isUnavailable = cd.isPast || cd.isBlocked || cd.openCount === 0;

                      return (
                        <button
                          key={cd.dateStr}
                          type="button"
                          disabled={isUnavailable}
                          onClick={() => {
                            setSelectedDate(cd.dateStr);
                            setTimeSlot("");
                          }}
                          className={`w-full aspect-square rounded-xl flex flex-col items-center justify-center relative text-xs sm:text-sm font-semibold transition-all ${
                            isSelected
                              ? "bg-[#1A1410] text-[#FDFBF8] shadow-md ring-2 ring-[#C9A96E] scale-[1.03]"
                              : isUnavailable
                              ? "text-[#6E6359]/30 cursor-not-allowed bg-transparent"
                              : "hover:bg-white text-[#1A1410] hover:text-[#C9A96E] border border-transparent hover:border-[#E5DECF] shadow-2xs hover:scale-[1.02]"
                          }`}
                        >
                          <span className="leading-none">{cd.dayNum}</span>
                          {!isUnavailable && !isSelected && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Legend & Availability sync indicator */}
                  <div className="pt-2 border-t border-[#E5DECF]/60 flex items-center justify-between text-[11px] text-[#6E6359]">
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                        <span>Open</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#1A1410] inline-block" />
                        <span>Selected</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#E5DECF] inline-block" />
                        <span>Booked</span>
                      </span>
                    </div>
                    {isLoadingAvailability && (
                      <span className="text-[10px] font-mono text-[#C9A96E] flex items-center gap-1">
                        <Loader2 className="w-2.5 h-2.5 animate-spin" /> Syncing...
                      </span>
                    )}
                  </div>
                </div>

                {/* Time Slots Selection */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs uppercase tracking-wider font-bold text-[#1A1410]">
                      Select New Time Slot
                    </label>
                    {selectedDate && (
                      <span className="text-xs text-[#C9A96E] font-medium">
                        {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                    )}
                  </div>

                  {!selectedDate ? (
                    <div className="p-4 rounded-xl border border-dashed border-[#E5DECF] text-center text-xs text-[#6E6359]">
                      Select a date on the calendar above to view available time slots.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {TIME_SLOTS.map((slot) => {
                        const { available, badge } = getSlotStatus(selectedDate, slot.id);
                        const isSelected = timeSlot === slot.id;
                        return (
                          <button
                            key={slot.id}
                            type="button"
                            disabled={!available}
                            onClick={() => setTimeSlot(slot.id)}
                            className={`p-2.5 rounded-xl text-xs font-semibold transition-all border flex flex-col items-center justify-center ${
                              isSelected
                                ? "bg-[#1A1410] text-[#FDFBF8] border-[#1A1410] shadow-sm"
                                : !available
                                ? "bg-[#F8F4EE]/50 text-[#6E6359]/40 border-transparent cursor-not-allowed line-through"
                                : "bg-white text-[#6E6359] border-[#E5DECF] hover:border-[#C9A96E] hover:text-[#1A1410]"
                            }`}
                          >
                            <span>{slot.label}</span>
                            {!available && (
                              <span className="text-[9px] font-mono uppercase no-underline mt-0.5 text-rose-700/70">
                                {badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Pinned Modal Footer */}
              <div className="p-4 sm:p-6 pt-3 border-t border-[#E5DECF] bg-[#FDFBF8] shrink-0 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsRescheduleOpen(false)}
                  className="px-5 py-2.5 rounded-full text-xs font-semibold text-[#6E6359] hover:text-[#1A1410]"
                >
                  Keep Current Time
                </button>
                <button
                  type="button"
                  disabled={isUpdatingBooking || !selectedDate || !timeSlot}
                  onClick={handleReschedule}
                  className="px-6 py-2.5 rounded-full bg-[#C9A96E] hover:bg-[#b5955a] text-[#111111] text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50 shadow-sm"
                >
                  {isUpdatingBooking ? "Updating..." : "Confirm New Slot"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 2. Cancel Modal (Centered, Non-cutoff) */}
      {mounted && isCancelModalOpen && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[99999] overflow-y-auto bg-black/65 backdrop-blur-sm p-3 sm:p-6 text-center animate-in fade-in duration-200">
          <div className="flex min-h-full items-center justify-center">
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] shadow-2xl text-left overflow-hidden flex flex-col max-h-[calc(100dvh-2.5rem)] animate-in zoom-in-95 duration-200"
            >
              <div className="p-5 sm:p-6 pb-3 border-b border-[#E5DECF] shrink-0 space-y-1 text-center sm:text-left">
                <span className="text-[10px] uppercase tracking-[0.2em] font-mono text-[#C9A96E] font-bold block">
                  Atelier Schedule Update
                </span>
                <h3 className="font-headline uppercase tracking-tight text-2xl sm:text-3xl text-[#1A1410] font-black">
                  CANCEL THIS SESSION?
                </h3>
                <p className="text-xs sm:text-sm text-[#6E6359] leading-relaxed pt-1">
                  Your time goes back on the calendar for someone else.
                </p>
              </div>

              <div className="p-5 sm:p-6 space-y-1.5 overflow-y-auto flex-1">
                <label className="block text-xs uppercase tracking-wider font-bold text-[#1A1410]">
                  Reason (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Schedule conflict, travel dates changed..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-[#E5DECF] bg-[#F8F4EE] text-xs text-[#1A1410] focus:outline-none focus:border-[#C9A96E]"
                />
              </div>

              <div className="p-4 sm:p-6 pt-3 border-t border-[#E5DECF] bg-[#FDFBF8] shrink-0 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsCancelModalOpen(false)}
                  className="px-6 py-2.5 rounded-full text-xs font-bold uppercase tracking-wider text-[#1A1410] border border-[#E5DECF] bg-white hover:bg-[#F8F4EE] transition-colors"
                >
                  Keep it
                </button>
                <button
                  type="button"
                  disabled={isUpdatingBooking}
                  onClick={handleCancelBooking}
                  className="px-6 py-2.5 rounded-full bg-[#C9A96E] hover:bg-[#b5955a] text-[#111111] text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50 shadow-sm"
                >
                  {isUpdatingBooking ? "Updating..." : "Yes, cancel it"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 3. Studio Notice Modal (Luxury confirmation dialog replacing browser alert) */}
      {mounted && studioNotice && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[99999] overflow-y-auto bg-black/65 backdrop-blur-sm p-4 text-center animate-in fade-in duration-200">
          <div className="flex min-h-full items-center justify-center">
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md rounded-3xl bg-[#FDFBF8] border border-[#E5DECF] shadow-2xl p-6 sm:p-8 space-y-5 text-center my-auto animate-in zoom-in-95 duration-200"
            >
              <button
                type="button"
                onClick={() => {
                  if (studioNotice.onConfirm) studioNotice.onConfirm();
                  setStudioNotice(null);
                }}
                className="w-8 h-8 rounded-full border border-[#E5DECF] bg-[#F8F4EE] text-[#6E6359] hover:text-[#1A1410] flex items-center justify-center absolute top-4 right-4 transition-colors"
                aria-label="Close notification"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Luxury Status Badge */}
              <div className="flex justify-center">
                {studioNotice.type === "success" ? (
                  <div className="w-14 h-14 rounded-full bg-[#1A1410] text-[#C9A96E] flex items-center justify-center shadow-md">
                    <Check className="w-7 h-7 stroke-[2.5]" />
                  </div>
                ) : studioNotice.type === "error" ? (
                  <div className="w-14 h-14 rounded-full bg-rose-100 text-rose-800 flex items-center justify-center shadow-sm">
                    <AlertTriangle className="w-7 h-7 stroke-[2]" />
                  </div>
                ) : (
                  <div className="w-14 h-14 rounded-full bg-amber-100 text-amber-900 flex items-center justify-center shadow-sm">
                    <Sparkles className="w-7 h-7 stroke-[2]" />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <h3 className="font-serif text-2xl sm:text-3xl text-[#1A1410] font-normal leading-tight">
                  {studioNotice.title}
                </h3>
                <p className="text-xs sm:text-sm text-[#6E6359] leading-relaxed">
                  {studioNotice.message}
                </p>
              </div>

              {/* Details Box if any */}
              {studioNotice.details && studioNotice.details.length > 0 && (
                <div className="p-4 rounded-2xl bg-[#F8F4EE] border border-[#E5DECF] text-left space-y-2 text-xs">
                  {studioNotice.details.map((d, i) => (
                    <div key={i} className="flex items-center justify-between py-0.5 border-b border-[#E5DECF]/50 last:border-b-0">
                      <span className="text-[#6E6359] uppercase tracking-wider text-[10px] font-mono">{d.label}</span>
                      <span className="font-semibold text-[#1A1410] text-right">{d.value}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (studioNotice.onConfirm) studioNotice.onConfirm();
                    setStudioNotice(null);
                  }}
                  className="w-full py-3.5 rounded-xl bg-[#1A1410] hover:bg-[#2C241E] text-[#FDFBF8] font-sans text-xs uppercase tracking-wider font-bold transition-all shadow-sm"
                >
                  Continue
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

export default function BookingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8F4EE] flex items-center justify-center p-12 text-[#1A1410] font-serif">
          <Loader2 className="w-8 h-8 animate-spin text-[#C9A96E]" />
        </div>
      }
    >
      <BookingWizard />
    </Suspense>
  );
}
