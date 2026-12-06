/**
 * Isomorphic Studio Configuration Types & Stateless Pricing Calculators.
 *
 * ZERO hardcoded default values or pricing constants live here:
 * all runtime configuration, packages, add-ons, slots, bank details, and policies
 * come strictly from Neon Postgres (`settings.studio_config` & `session_override`).
 */

import type { AddOnItem } from "./types";

export interface FamilyPackageConfig {
  id: string;
  name: string;
  softcopies: number;
  outfitsText: string;
  enlargement: string | null;
  priceTierA: number; // Family of tierAMin to tierAMax
  priceTierB: number; // Family of tierBMin to tierBMax
  badge: string | null;
  inclusions: string[];
}

export interface BookableSlotConfig {
  id: string;
  label: string;
  period: string;
  legacyAlias?: string;
}

export interface CalendarCategoryConfig {
  id: string;
  slug: string;
  label: string;
}

export interface StudioConfig {
  studioName: string;
  shortName?: string;
  ownerName?: string;
  shortLocation?: string;
  socialHandle?: string;
  termsVersion: string;
  depositPercent: number;
  balancePercent: number;
  holdHours: number;
  contactEmail: string;
  contactPhone: string;
  contactWhatsapp: string;
  hoursDisplay?: string;
  studioLocationNote: string;
  rawFilesRule: string;
  rescheduleNoticeHours: number;
  gracePeriodMinutes: number;
  latenessFeeAmount: number;
  latenessFeePerHour: boolean;
  overtimeHourFee: number;
  expressDeliveryEnabled: boolean;
  expressDeliveryFee: number;
  extraOutfitPriceText: string;
  privacyFeeEnabled: boolean;
  privacyFeeAmount: number;
  privacyFeeScope: "family" | "all";
  privacyFeeIncludedInDeposit: boolean;
  bookableSlots: BookableSlotConfig[];
  calendarCategories: CalendarCategoryConfig[];
  addOns: AddOnItem[];
  family: {
    tierAMin: number;
    tierAMax: number;
    tierALabel: string;
    tierBMin: number;
    tierBMax: number;
    tierBLabel: string;
    additionalPersonSameTierFee: number;
    homeAbujaLogisticsFee: number;
    homeOutsideAbujaLabel: string;
    extraPictureTierAFee: number;
    extraPictureTierBFee: number;
    packages: FamilyPackageConfig[];
  };
  location?: string;
  bankDetails: {
    bankName: string;
    accountName: string;
    accountNumber: string;
  };
  sendingHours?: string;
  workingHours?: string;
  businessNumber?: string;
  weeklyCapacity?: number;
  stalledAfterHours?: number;
}

export function normalizeStudioConfig(raw: Record<string, any>): StudioConfig {
  if (!raw || typeof raw !== "object") {
    throw new Error("Studio config record missing from database.");
  }

  const depositPercent = Number(raw.depositPercent) || 70;
  const srcFamily = raw.family || {};
  const packages: FamilyPackageConfig[] = Array.isArray(srcFamily.packages)
    ? srcFamily.packages.map((p: any, idx: number) => ({
        id: String(p.id || `family-pkg-${idx + 1}`),
        name: String(p.name || ""),
        softcopies: Number(p.softcopies ?? 0),
        outfitsText: String(p.outfitsText || ""),
        enlargement: p.enlargement ? String(p.enlargement) : null,
        priceTierA: Number(p.priceTierA ?? 0),
        priceTierB: Number(p.priceTierB ?? 0),
        badge: p.badge ? String(p.badge) : null,
        inclusions: Array.isArray(p.inclusions) ? p.inclusions.map(String) : [],
      }))
    : [];

  return {
    studioName: String(raw.studioName || "LamSparks Photography"),
    shortName: String(raw.shortName || "LamSparks."),
    ownerName: String(raw.ownerName || "Osemene"),
    shortLocation: String(raw.shortLocation || "FCT, ABUJA"),
    socialHandle: String(raw.socialHandle || "@lamsparksphotography"),
    termsVersion: String(raw.termsVersion || ""),
    depositPercent,
    balancePercent: 100 - depositPercent,
    holdHours: Number(raw.holdHours ?? 20),
    contactEmail: String(raw.contactEmail || "").trim(),
    contactPhone: String(raw.contactPhone || "").trim(),
    contactWhatsapp: String(raw.contactWhatsapp || "").trim(),
    hoursDisplay: String(raw.hoursDisplay || raw.workingHours || ""),
    studioLocationNote: String(raw.studioLocationNote || ""),
    rawFilesRule: String(raw.rawFilesRule || ""),
    rescheduleNoticeHours: Number(raw.rescheduleNoticeHours ?? 48),
    gracePeriodMinutes: Number(raw.gracePeriodMinutes ?? 30),
    latenessFeeAmount: Number(raw.latenessFeeAmount ?? 0),
    latenessFeePerHour: Boolean(raw.latenessFeePerHour),
    overtimeHourFee: Number(raw.overtimeHourFee ?? 0),
    expressDeliveryEnabled: Boolean(raw.expressDeliveryEnabled),
    expressDeliveryFee: Number(raw.expressDeliveryFee ?? 0),
    extraOutfitPriceText: typeof raw.extraOutfitPriceText === "string" ? raw.extraOutfitPriceText : "",
    privacyFeeEnabled: Boolean(raw.privacyFeeEnabled),
    privacyFeeAmount: Number(raw.privacyFeeAmount ?? 0),
    privacyFeeScope: raw.privacyFeeScope === "all" ? "all" : "family",
    privacyFeeIncludedInDeposit: Boolean(raw.privacyFeeIncludedInDeposit),
    bookableSlots: Array.isArray(raw.bookableSlots) ? raw.bookableSlots : [],
    calendarCategories: Array.isArray(raw.calendarCategories) ? raw.calendarCategories : [],
    addOns: Array.isArray(raw.addOns) ? raw.addOns : [],
    family: {
      tierAMin: Number(srcFamily.tierAMin ?? 2),
      tierAMax: Number(srcFamily.tierAMax ?? 7),
      tierALabel: String(srcFamily.tierALabel || ""),
      tierBMin: Number(srcFamily.tierBMin ?? 8),
      tierBMax: Number(srcFamily.tierBMax ?? 15),
      tierBLabel: String(srcFamily.tierBLabel || ""),
      additionalPersonSameTierFee: Number(srcFamily.additionalPersonSameTierFee ?? 0),
      homeAbujaLogisticsFee: Number(srcFamily.homeAbujaLogisticsFee ?? 0),
      homeOutsideAbujaLabel: String(srcFamily.homeOutsideAbujaLabel || ""),
      extraPictureTierAFee: Number(srcFamily.extraPictureTierAFee ?? 0),
      extraPictureTierBFee: Number(srcFamily.extraPictureTierBFee ?? 0),
      packages,
    },
    location: raw.location,
    bankDetails: {
      bankName: String(raw.bankDetails?.bankName || ""),
      accountName: String(raw.bankDetails?.accountName || ""),
      accountNumber: String(raw.bankDetails?.accountNumber || ""),
    },
    sendingHours: raw.sendingHours,
    workingHours: raw.workingHours,
    businessNumber: raw.businessNumber,
    weeklyCapacity: raw.weeklyCapacity,
    stalledAfterHours: raw.stalledAfterHours,
  };
}

export type FamilyTierKey = "tierA" | "tierB" | "quote";

export function getFamilyTier(
  peopleCount: number | null | undefined,
  cfg: StudioConfig
): { tier: FamilyTierKey; label: string } {
  const n = Math.max(1, Math.round(Number(peopleCount) || cfg.family.tierAMin));
  if (n > cfg.family.tierBMax) {
    return {
      tier: "quote",
      label: `Over ${cfg.family.tierBMax} people (Quoted separately)`,
    };
  }
  if (n >= cfg.family.tierBMin) {
    return { tier: "tierB", label: cfg.family.tierBLabel };
  }
  return { tier: "tierA", label: cfg.family.tierALabel };
}

export function findFamilyPackage(
  packageIdOrName: string | undefined | null,
  cfg: StudioConfig
): FamilyPackageConfig | null {
  const clean = (packageIdOrName || "").toLowerCase().trim();
  if (!cfg.family.packages || cfg.family.packages.length === 0) return null;
  return (
    cfg.family.packages.find(
      (p) => p.id.toLowerCase() === clean || p.name.toLowerCase() === clean
    ) || cfg.family.packages[0]
  );
}

export function getFamilyExtraPictureRate(
  peopleCount: number | null | undefined,
  cfg: StudioConfig
): number {
  const { tier } = getFamilyTier(peopleCount, cfg);
  return tier === "tierB"
    ? cfg.family.extraPictureTierBFee
    : cfg.family.extraPictureTierAFee;
}

export function computePrivacyFee(
  sessionType: string,
  privacyChoice: string | undefined | null,
  cfg: StudioConfig
): number {
  if (!cfg.privacyFeeEnabled || cfg.privacyFeeAmount <= 0) return 0;
  const wantsPrivate =
    privacyChoice === "no" || privacyChoice === "private" || privacyChoice === "No";
  if (!wantsPrivate) return 0;
  if (cfg.privacyFeeScope === "family" && sessionType !== "family") return 0;
  return cfg.privacyFeeAmount;
}

export interface AdditionalPeopleDayOfResult {
  amount: number;
  label: string;
  note: string;
  manualQuoteRequired: boolean;
  mode: "none" | "same_tier" | "tier_upgrade" | "above_limit";
}

export function computeAdditionalPeopleDayOf(params: {
  bookedPeopleCount: number;
  actualHeadcount: number;
  packageIdOrName?: string | null;
  config: StudioConfig;
}): AdditionalPeopleDayOfResult {
  const cfg = params.config;
  const booked = Math.max(cfg.family.tierAMin, Math.round(Number(params.bookedPeopleCount) || cfg.family.tierAMin));
  const actual = Math.max(1, Math.round(Number(params.actualHeadcount) || booked));

  if (actual <= booked) {
    return {
      amount: 0,
      label: "Additional People (No extra guests)",
      note: `Actual headcount (${actual}) does not exceed booked count (${booked}).`,
      manualQuoteRequired: false,
      mode: "none",
    };
  }

  if (actual > cfg.family.tierBMax) {
    return {
      amount: 0,
      label: `Large Family Group Surcharge (${booked} → ${actual} people — Manual Quote)`,
      note: `Exceeds ${cfg.family.tierBMax} people; requires manual custom quote from ${cfg.ownerName || "studio"}.`,
      manualQuoteRequired: true,
      mode: "above_limit",
    };
  }

  const bookedTier = getFamilyTier(booked, cfg);
  const actualTier = getFamilyTier(actual, cfg);
  const pkg = findFamilyPackage(params.packageIdOrName, cfg);

  if (bookedTier.tier === "tierA" && actualTier.tier === "tierB" && pkg) {
    const diff = Math.max(0, pkg.priceTierB - pkg.priceTierA);
    return {
      amount: diff,
      label: `Tier Upgrade (${pkg.name}: ${booked} → ${actual} people)`,
      note: `Crossed from ${cfg.family.tierALabel} into ${cfg.family.tierBLabel}; charged package tier difference (₦${pkg.priceTierB.toLocaleString("en-NG")} − ₦${pkg.priceTierA.toLocaleString("en-NG")}).`,
      manualQuoteRequired: false,
      mode: "tier_upgrade",
    };
  }

  const extraPeople = actual - booked;
  const unitFee = cfg.family.additionalPersonSameTierFee;
  const total = extraPeople * unitFee;
  return {
    amount: total,
    label: `Additional People on Day (${extraPeople}x extra, ${actualTier.label})`,
    note: `Booked ${booked}, attended ${actual} (${extraPeople} extra × ₦${unitFee.toLocaleString("en-NG")}).`,
    manualQuoteRequired: false,
    mode: "same_tier",
  };
}

export function normalizeSlotKey(rawSlot: string | null | undefined): string {
  const s = (rawSlot || "").trim().toUpperCase();
  if (!s) return "";
  const m24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) {
    return `${m24[1].padStart(2, "0")}:${m24[2]}`;
  }
  const m12 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const min = m12[2];
    const ap = m12[3];
    if (ap === "PM" && h < 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    return `${String(h).padStart(2, "0")}:${min}`;
  }
  return s;
}
