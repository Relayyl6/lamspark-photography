/**
 * Pure West Africa Time (Africa/Lagos, UTC+1) scheduling helpers safe for both
 * client components and server routes.
 */

export const HOLD_DURATION_HOURS = 20;
export const HOLD_DURATION_MS = HOLD_DURATION_HOURS * 60 * 60 * 1000;
export const ABUJA_TIMEZONE = "Africa/Lagos";

/**
 * Normalizes a YYYY-MM-DD calendar date and slot string (e.g. "10:00", "14:00", or "02:00 PM")
 * into UTC ISO timestamps treated as West Africa Time (Africa/Lagos, UTC+1).
 */
export function parseSlotToTimestampsWAT(
  dateStr: string,
  timeSlot: string,
  durationMinutes: number = 90
): { start: string; end: string } {
  try {
    const cleanSlot = timeSlot.trim();
    const match12 = cleanSlot.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    const match24 = cleanSlot.match(/^(\d{1,2}):(\d{2})$/);
    if ((!match12 && !match24) || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
      const fallbackStart = new Date(dateStr);
      if (!isNaN(fallbackStart.getTime())) {
        const fallbackEnd = new Date(fallbackStart.getTime() + durationMinutes * 60000);
        return { start: fallbackStart.toISOString(), end: fallbackEnd.toISOString() };
      }
      throw new Error("Invalid date/slot input");
    }

    let hours: number;
    let mins: number;
    if (match12) {
      hours = parseInt(match12[1], 10);
      mins = parseInt(match12[2], 10);
      const ampm = match12[3].toUpperCase();
      if (ampm === "PM" && hours < 12) hours += 12;
      if (ampm === "AM" && hours === 12) hours = 0;
    } else {
      hours = parseInt(match24![1], 10);
      mins = parseInt(match24![2], 10);
    }

    const isoWithOffset = `${dateStr.trim()}T${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:00+01:00`;
    const start = new Date(isoWithOffset);
    const end = new Date(start.getTime() + durationMinutes * 60000);

    return { start: start.toISOString(), end: end.toISOString() };
  } catch {
    const now = new Date();
    return {
      start: now.toISOString(),
      end: new Date(now.getTime() + durationMinutes * 60000).toISOString(),
    };
  }
}

/**
 * Formats a database timestamp (or stored slot) into YYYY-MM-DD and 24-hour "HH:MM"
 * in Abuja Time (Africa/Lagos).
 */
export function extractDateAndSlotWAT(
  shootStart: string | Date,
  answers?: Record<string, any> | null
): { date: string; timeSlot: string } {
  const start = new Date(shootStart);
  if (isNaN(start.getTime())) {
    return {
      date: (answers?.selectedDate as string) || "",
      timeSlot: (answers?.timeSlot as string) || "",
    };
  }

  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ABUJA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(start);
  const y = dateParts.find((p) => p.type === "year")?.value || "2026";
  const m = dateParts.find((p) => p.type === "month")?.value || "01";
  const d = dateParts.find((p) => p.type === "day")?.value || "01";
  const dateStr = `${y}-${m}-${d}`;

  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: ABUJA_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(start);
  const hr = (timeParts.find((p) => p.type === "hour")?.value || "10").padStart(2, "0");
  const min = (timeParts.find((p) => p.type === "minute")?.value || "00").padStart(2, "0");
  const formattedTime = `${hr === "24" ? "00" : hr}:${min}`;

  return {
    date: dateStr,
    timeSlot: formattedTime || (answers?.timeSlot as string) || "",
  };
}
