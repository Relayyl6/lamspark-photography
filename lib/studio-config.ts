/**
 * Isomorphic Studio Configuration, Family Tier Pricing Rules,
 * Day-of Surcharge Calculators, and Standard Time Slots.
 *
 * All OPEN/changeable figures live cleanly in config defaults and are
 * merged with live Neon `settings.studio_config` overrides at runtime.
 */

export interface FamilyPackageConfig {
  id: string;
  name: string;
  softcopies: number;
  outfitsText: string;
  enlargement: string | null;
  priceTierA: number; // Family of 2 to 7
  priceTierB: number; // Family of 8 to 15
  badge: string | null;
  inclusions: string[];
}

export interface StudioConfig {
  studioName: string;
  termsVersion: string;
  depositPercent: number;
  balancePercent: number;
  holdHours: number;
  contactEmail: string;
  contactPhone: string;
  contactWhatsapp: string;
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
  // Preserved operational keys already stored in settings.studio_config
  location?: string;
  bankDetails?: {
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

export const DEFAULT_FAMILY_PACKAGES: FamilyPackageConfig[] = [
  {
    id: "family-cluster-of-cool",
    name: "Cluster of Cool",
    softcopies: 4,
    outfitsText: "1 outfit",
    enlargement: null,
    priceTierA: 125000,
    priceTierB: 160000,
    badge: null,
    inclusions: [
      "4 edited softcopies",
      "1 outfit",
      "Studio session (rented Abuja space confirmed after booking)",
      "We do not release our raw files",
    ],
  },
  {
    id: "family-dynasty",
    name: "Dynasty",
    softcopies: 8,
    outfitsText: "2 outfits",
    enlargement: null,
    priceTierA: 250000,
    priceTierB: 320000,
    badge: "Popular Choice",
    inclusions: [
      "8 edited softcopies",
      "2 outfits",
      "Studio session (rented Abuja space confirmed after booking)",
      "We do not release our raw files",
    ],
  },
  {
    id: "family-top-notch",
    name: "Top Notch",
    softcopies: 15,
    outfitsText: "3 to 4 outfits",
    enlargement: "18x24 frameless enlargement",
    priceTierA: 430000,
    priceTierB: 540000,
    badge: "Heirloom",
    inclusions: [
      "15 edited softcopies",
      "3 to 4 outfits",
      "18x24 frameless enlargement",
      "Studio session (rented Abuja space confirmed after booking)",
      "We do not release our raw files",
    ],
  },
];

export const DEFAULT_STUDIO_CONFIG: StudioConfig = {
  studioName: "LamSparks Photography",
  termsVersion: "2026.12.v2",
  depositPercent: 70,
  balancePercent: 30,
  holdHours: 20,
  contactEmail: "Lamsparksphotography@gmail.com",
  contactPhone: "08130847299",
  contactWhatsapp: "+2348130847299",
  studioLocationNote:
    "We rent a studio space for your session; exact Abuja studio location is confirmed after booking.",
  rawFilesRule:
    "We do not release our raw files. Raw, unedited files are not provided under any package.",
  rescheduleNoticeHours: 48,
  gracePeriodMinutes: 30,
  latenessFeeAmount: 10000,
  latenessFeePerHour: false,
  overtimeHourFee: 15000,
  expressDeliveryEnabled: false,
  expressDeliveryFee: 30000,
  extraOutfitPriceText: "",
  privacyFeeEnabled: false,
  privacyFeeAmount: 0,
  privacyFeeScope: "family",
  privacyFeeIncludedInDeposit: false,
  family: {
    tierAMin: 2,
    tierAMax: 7,
    tierALabel: "Family of 2 to 7",
    tierBMin: 8,
    tierBMax: 15,
    tierBLabel: "Family of 8 to 15",
    additionalPersonSameTierFee: 5000,
    homeAbujaLogisticsFee: 50000,
    homeOutsideAbujaLabel: "Quoted on request",
    extraPictureTierAFee: 15000,
    extraPictureTierBFee: 20000,
    packages: DEFAULT_FAMILY_PACKAGES,
  },
  location: "Abuja, Nigeria",
  bankDetails: {
    bankName: "Fidelity Bank",
    accountName: "Lamsparks Photography",
    accountNumber: "5601662438",
  },
  sendingHours: "09:00 - 19:00 (Africa/Lagos)",
  workingHours: "09:00 - 18:00 (Africa/Lagos)",
  businessNumber: "+2348130847299",
  weeklyCapacity: 12,
  stalledAfterHours: 48,
};

export function resolveStudioConfig(raw?: Partial<StudioConfig> | null): StudioConfig {
  const src = raw && typeof raw === "object" ? raw : {};
  const srcFamily = src.family && typeof src.family === "object" ? src.family : ({} as any);
  const packages =
    Array.isArray(srcFamily.packages) && srcFamily.packages.length > 0
      ? srcFamily.packages.map((p: any, idx: number) => ({
          id: String(p.id || DEFAULT_FAMILY_PACKAGES[idx]?.id || `family-pkg-${idx}`),
          name: String(p.name || DEFAULT_FAMILY_PACKAGES[idx]?.name || "Family Package"),
          softcopies: Number(p.softcopies ?? DEFAULT_FAMILY_PACKAGES[idx]?.softcopies ?? 4),
          outfitsText: String(p.outfitsText || DEFAULT_FAMILY_PACKAGES[idx]?.outfitsText || "1 outfit"),
          enlargement: p.enlargement ? String(p.enlargement) : null,
          priceTierA: Number(p.priceTierA ?? DEFAULT_FAMILY_PACKAGES[idx]?.priceTierA ?? 125000),
          priceTierB: Number(p.priceTierB ?? DEFAULT_FAMILY_PACKAGES[idx]?.priceTierB ?? 160000),
          badge: p.badge ? String(p.badge) : null,
          inclusions: Array.isArray(p.inclusions)
            ? p.inclusions.map(String)
            : DEFAULT_FAMILY_PACKAGES[idx]?.inclusions || [],
        }))
      : DEFAULT_FAMILY_PACKAGES;

  return {
    ...DEFAULT_STUDIO_CONFIG,
    ...src,
    depositPercent: Number(src.depositPercent ?? 70) || 70,
    balancePercent: 100 - (Number(src.depositPercent ?? 70) || 70),
    holdHours: Number(src.holdHours ?? 20) || 20,
    contactEmail:
      typeof src.contactEmail === "string" && src.contactEmail.trim()
        ? src.contactEmail.trim()
        : DEFAULT_STUDIO_CONFIG.contactEmail,
    latenessFeeAmount: Number(src.latenessFeeAmount ?? 10000),
    latenessFeePerHour: Boolean(src.latenessFeePerHour ?? false),
    overtimeHourFee: Number(src.overtimeHourFee ?? 15000),
    expressDeliveryEnabled: Boolean(src.expressDeliveryEnabled ?? false),
    expressDeliveryFee: Number(src.expressDeliveryFee ?? 30000),
    extraOutfitPriceText: typeof src.extraOutfitPriceText === "string" ? src.extraOutfitPriceText : "",
    privacyFeeEnabled: Boolean(src.privacyFeeEnabled ?? false),
    privacyFeeAmount: Number(src.privacyFeeAmount ?? 0),
    privacyFeeScope: src.privacyFeeScope === "all" ? "all" : "family",
    privacyFeeIncludedInDeposit: Boolean(src.privacyFeeIncludedInDeposit ?? false),
    family: {
      ...DEFAULT_STUDIO_CONFIG.family,
      ...srcFamily,
      tierAMin: Number(srcFamily.tierAMin ?? 2),
      tierAMax: Number(srcFamily.tierAMax ?? 7),
      tierBMin: Number(srcFamily.tierBMin ?? 8),
      tierBMax: Number(srcFamily.tierBMax ?? 15),
      additionalPersonSameTierFee: Number(srcFamily.additionalPersonSameTierFee ?? 5000),
      homeAbujaLogisticsFee: Number(srcFamily.homeAbujaLogisticsFee ?? 50000),
      extraPictureTierAFee: Number(srcFamily.extraPictureTierAFee ?? 15000),
      extraPictureTierBFee: Number(srcFamily.extraPictureTierBFee ?? 20000),
      packages,
    },
    bankDetails: {
      ...DEFAULT_STUDIO_CONFIG.bankDetails!,
      ...(src.bankDetails || {}),
    },
  };
}

export type FamilyTierKey = "tierA" | "tierB" | "quote";

export function getFamilyTier(
  peopleCount: number | null | undefined,
  cfg: StudioConfig = DEFAULT_STUDIO_CONFIG
): { tier: FamilyTierKey; label: string } {
  const n = Math.max(1, Math.round(Number(peopleCount) || cfg.family.tierAMin));
  if (n > cfg.family.tierBMax) {
    return {
      tier: "quote",
      label: `Over ${cfg.family.tierBMax} people (Quoted separately)`,
    };
  }
  if (n >= cfg.family.tierBMin) {
    return {
      tier: "tierB",
      label: cfg.family.tierBLabel,
    };
  }
  return {
    tier: "tierA",
    label: cfg.family.tierALabel,
  };
}

export function findFamilyPackage(
  packageIdOrName: string | undefined | null,
  cfg: StudioConfig = DEFAULT_STUDIO_CONFIG
): FamilyPackageConfig {
  const clean = (packageIdOrName || "").toLowerCase().trim();
  return (
    cfg.family.packages.find(
      (p) => p.id.toLowerCase() === clean || p.name.toLowerCase() === clean
    ) || cfg.family.packages[0]
  );
}

export function getFamilyExtraPictureRate(
  peopleCount: number | null | undefined,
  cfg: StudioConfig = DEFAULT_STUDIO_CONFIG
): number {
  const { tier } = getFamilyTier(peopleCount, cfg);
  return tier === "tierB"
    ? cfg.family.extraPictureTierBFee
    : cfg.family.extraPictureTierAFee;
}

export function computePrivacyFee(
  sessionType: string,
  privacyChoice: string | undefined | null,
  cfg: StudioConfig = DEFAULT_STUDIO_CONFIG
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

/**
 * Day-of headcount reconciliation for Family sessions:
 * - Same tier as booked: ₦5,000 × extra people
 * - Crosses from Tier A (2-7) into Tier B (8-15): package Tier B − Tier A price difference INSTEAD of per-person charge
 * - Above max (15): flagged for manual quote
 */
export function computeAdditionalPeopleDayOf(params: {
  bookedPeopleCount: number;
  actualHeadcount: number;
  packageIdOrName?: string | null;
  config?: StudioConfig;
}): AdditionalPeopleDayOfResult {
  const cfg = params.config || DEFAULT_STUDIO_CONFIG;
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
      note: `Exceeds ${cfg.family.tierBMax} people; requires manual custom quote from Osemene.`,
      manualQuoteRequired: true,
      mode: "above_limit",
    };
  }

  const bookedTier = getFamilyTier(booked, cfg);
  const actualTier = getFamilyTier(actual, cfg);
  const pkg = findFamilyPackage(params.packageIdOrName, cfg);

  if (bookedTier.tier === "tierA" && actualTier.tier === "tierB") {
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

/**
 * Only bookable slots per client brief (v2):
 * 10:00, 12:00, 14:00, 16:00 (Africa/Lagos WAT)
 */
export const STANDARD_BOOKING_SLOTS = [
  { id: "10:00", label: "10:00", period: "Morning", legacyAlias: "10:00 AM" },
  { id: "12:00", label: "12:00", period: "Midday", legacyAlias: "12:00 PM" },
  { id: "14:00", label: "14:00", period: "Afternoon", legacyAlias: "02:00 PM" },
  { id: "16:00", label: "16:00", period: "Afternoon", legacyAlias: "04:00 PM" },
] as const;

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
