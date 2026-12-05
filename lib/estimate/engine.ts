import type { BookingAnswers, EstimateLineItem, EstimateResult, SessionTypeSlug, PackageItem } from "../types";
import { PACKAGES, ADD_ONS, SESSION_TYPES, SessionTypeMeta } from "../catalog/seed";
import {
  DEFAULT_STUDIO_CONFIG,
  computePrivacyFee,
  findFamilyPackage,
  getFamilyExtraPictureRate,
  getFamilyTier,
  type StudioConfig,
} from "../studio-config";

export const RULES_VERSION = "2026.12.v2";

/**
 * Pure function: calculate itemised estimate for a session based on answers, catalog, and StudioConfig.
 * Supports live DB overrides from Neon / Studio. Rounds to whole naira.
 */
export function calculateEstimate(
  sessionType: SessionTypeSlug,
  answers: BookingAnswers,
  customPackageId?: string,
  overridePackages?: PackageItem[],
  overrideSessionMeta?: SessionTypeMeta | any,
  studioConfig?: StudioConfig | null
): EstimateResult {
  const cfg = studioConfig || DEFAULT_STUDIO_CONFIG;
  const meta = overrideSessionMeta || SESSION_TYPES[sessionType] || SESSION_TYPES["toddler"];
  const targetPackageId = customPackageId || answers.packageId;
  const packageList = overridePackages && overridePackages.length > 0 ? overridePackages : PACKAGES;
  const depositPercent = cfg.depositPercent || 70;
  const validUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  // Special handling: Family Portraits (tiered by group size 2-7 vs 8-15 vs >15 quote)
  if (sessionType === "family") {
    const peopleCount = Math.max(2, Math.round(Number(answers.peopleCount) || cfg.family.tierAMin));
    const tierInfo = getFamilyTier(peopleCount, cfg);

    if (tierInfo.tier === "quote") {
      return {
        sessionType,
        packageName: "Family Group Consultation (16+ People)",
        lineItems: [
          {
            id: "family-over-15-quote",
            label: `Families of more than ${cfg.family.tierBMax} people`,
            detail: "Quoted separately — please contact Osemene or request a bespoke quote",
            amount: 0,
          },
        ],
        total: 0,
        depositPercent,
        depositAmount: 0,
        balanceAmount: 0,
        deliveryTimeline: meta.standardDeliveryDays || "7 to 10 business days",
        termsNote: `Families of more than ${cfg.family.tierBMax} people are quoted separately. We do not release our raw files.`,
        rulesVersion: cfg.termsVersion || RULES_VERSION,
        validUntil,
        quoteRequired: true,
      };
    }

    const famPkg = findFamilyPackage(targetPackageId || answers.packageName, cfg);
    const tierPrice = tierInfo.tier === "tierB" ? famPkg.priceTierB : famPkg.priceTierA;
    const lineItems: EstimateLineItem[] = [
      {
        id: `base-${famPkg.id}`,
        label: `${famPkg.name} (${tierInfo.label})`,
        detail: `${famPkg.softcopies} edited softcopies · ${famPkg.outfitsText}${famPkg.enlargement ? ` · ${famPkg.enlargement}` : ""}`,
        amount: tierPrice,
      },
    ];

    let runningTotal = tierPrice;

    // Home Session Abuja Logistics (+₦50,000, counts toward total used for 70% deposit)
    if (answers.locationType === "home") {
      if (answers.homeZone === "outside") {
        lineItems.push({
          id: "family-home-outside",
          label: "Home Session Logistics (Outside Abuja)",
          detail: cfg.family.homeOutsideAbujaLabel || "Quoted on request",
          amount: 0,
        });
      } else {
        const logisticsFee = cfg.family.homeAbujaLogisticsFee;
        lineItems.push({
          id: "family-home-abuja",
          label: "Home Session Logistics (Within Abuja)",
          detail: answers.locationDetail
            ? `Equipment transport & setup at ${answers.locationDetail}`
            : "Transport and setup of equipment within Abuja",
          amount: logisticsFee,
        });
        runningTotal += logisticsFee;
      }
    }

    // Optional extra edited pictures (by booked tier rate)
    if (answers.extraImagesCount && answers.extraImagesCount > 0) {
      const picRate = getFamilyExtraPictureRate(peopleCount, cfg);
      const picTotal = picRate * answers.extraImagesCount;
      lineItems.push({
        id: "addon-extra-images",
        label: `Extra Edited Pictures (${answers.extraImagesCount}x, ${tierInfo.label})`,
        detail: `₦${picRate.toLocaleString("en-NG")} per extra edited picture`,
        amount: picTotal,
      });
      runningTotal += picTotal;
    }

    // Privacy fee (0 by default unless enabled in admin config)
    const privacyFee = computePrivacyFee(sessionType, answers.privacyChoice, cfg);
    if (privacyFee > 0) {
      lineItems.push({
        id: "addon-image-privacy",
        label: "Image Privacy Fee (Private Archive)",
        detail: "Notice in writing: images will not be shared on portfolio or social media",
        amount: privacyFee,
      });
      runningTotal += privacyFee;
    }

    const finalTotal = Math.round(runningTotal);
    const depositBase =
      privacyFee > 0 && !cfg.privacyFeeIncludedInDeposit
        ? Math.max(0, finalTotal - privacyFee)
        : finalTotal;
    const depositAmount = Math.round((depositBase * depositPercent) / 100);
    const balanceAmount = Math.max(0, finalTotal - depositAmount);

    return {
      sessionType,
      packageName: famPkg.name,
      lineItems,
      total: finalTotal,
      depositPercent,
      depositAmount,
      balanceAmount,
      deliveryTimeline: meta.standardDeliveryDays || "7 to 10 business days",
      termsNote: `${depositPercent}% deposit is non-refundable and secures your session date. ${cfg.balancePercent}% balance + any extra day-of charges are due on session day. We do not release our raw files.`,
      rulesVersion: cfg.termsVersion || RULES_VERSION,
      validUntil,
      quoteRequired: false,
    };
  }

  // Find selected package for all other session types
  const pkg =
    packageList.find((p) => p.id === targetPackageId && p.sessionType === sessionType) ||
    packageList.find((p) => p.sessionType === sessionType);

  const lineItems: EstimateLineItem[] = [];

  // Bespoke / Quote-required sessions (e.g. wedding, not-sure) show ₦0
  if (
    !pkg ||
    pkg.price === null ||
    sessionType === "not-sure" ||
    (meta.fromPrice === null && (!overridePackages || overridePackages.length === 0))
  ) {
    return {
      sessionType,
      packageName: pkg ? pkg.name : "Bespoke / Custom Consultation",
      lineItems: [
        {
          id: "custom-quote-line",
          label: "Bespoke Coverage Consultation",
          detail: "Tailored quote prepared directly by Osemene upon enquiry submission",
          amount: 0,
        },
      ],
      total: 0,
      depositPercent,
      depositAmount: 0,
      balanceAmount: 0,
      deliveryTimeline: meta.standardDeliveryDays || "Consultation first",
      termsNote: "A custom proposal and 70% deposit schedule will be provided following consultation. We do not release our raw files.",
      rulesVersion: cfg.termsVersion || RULES_VERSION,
      validUntil,
      quoteRequired: true,
    };
  }

  // 1. Base package line item
  lineItems.push({
    id: `base-${pkg.id}`,
    label: `${pkg.name} Package (${meta.title})`,
    detail: pkg.inclusions.slice(0, 3).join(", "),
    amount: pkg.price,
  });

  let runningTotal = pkg.price;

  // 2. Extra Family Members (Toddler / Child)
  if (sessionType === "toddler" && answers.additionalFamilyCount && answers.additionalFamilyCount > 0) {
    const addon = ADD_ONS.find((a) => a.id === "addon-toddler-family-member");
    const unitPrice = addon?.price || 30000;
    const addAmount = unitPrice * answers.additionalFamilyCount;
    lineItems.push({
      id: "addon-additional-family",
      label: `Additional Family Members (${answers.additionalFamilyCount}x)`,
      detail: `₦${unitPrice.toLocaleString()} per additional sibling / family member`,
      amount: addAmount,
    });
    runningTotal += addAmount;
  }

  // 3. Additional Child (Twins / Multiples at 50% of package)
  if (sessionType === "toddler" && answers.additionalChildCount && answers.additionalChildCount > 0) {
    const percentCost = Math.round(pkg.price * 0.5 * answers.additionalChildCount);
    lineItems.push({
      id: "addon-multiple-children",
      label: `Additional Child / Multiples (${answers.additionalChildCount}x)`,
      detail: `50% of ${pkg.name} package per additional child`,
      amount: percentCost,
    });
    runningTotal += percentCost;
  }

  // 4. Family Portrait Special Add-On (for Toddler)
  if (sessionType === "toddler" && answers.selectedAddOns?.includes("addon-toddler-family-special")) {
    const addon = ADD_ONS.find((a) => a.id === "addon-toddler-family-special");
    const addAmount = addon?.price || 100000;
    lineItems.push({
      id: "addon-family-special",
      label: "Family Portrait Special Add-On",
      detail: "1 outfit change, 1 backdrop, 3 edited images",
      amount: addAmount,
    });
    runningTotal += addAmount;
  }

  // 5. Maternity Extra Person (Partner / Sibling)
  if (sessionType === "maternity" && answers.peopleCount && answers.peopleCount > 1) {
    const extraCount = answers.peopleCount - 1;
    const unitPrice = 20000;
    const addAmount = unitPrice * extraCount;
    lineItems.push({
      id: "addon-maternity-partner",
      label: `Additional Person in Session (${extraCount}x)`,
      detail: `₦${unitPrice.toLocaleString()} per partner / sibling included`,
      amount: addAmount,
    });
    runningTotal += addAmount;
  }

  // 6. Extra Images (Maternity / Studio)
  if (answers.extraImagesCount && answers.extraImagesCount > 0) {
    const unitPrice = 10000;
    const addAmount = unitPrice * answers.extraImagesCount;
    lineItems.push({
      id: "addon-extra-images",
      label: `Additional Edited Images (${answers.extraImagesCount}x)`,
      detail: `₦${unitPrice.toLocaleString()} per professionally retouched image`,
      amount: addAmount,
    });
    runningTotal += addAmount;
  }

  // 7. Content Reels (Maternity: 150k, Event: 200k)
  if (answers.reelsAddon || answers.selectedAddOns?.includes("reels")) {
    const reelPrice = sessionType === "event" ? 200000 : 150000;
    lineItems.push({
      id: "addon-content-reels",
      label: "Short Cinematic Content Reels (2 videos)",
      detail: "Digitally delivered, edited for social media / mobile",
      amount: reelPrice,
    });
    runningTotal += reelPrice;
  }

  // 8. Event Extra Hours
  if (sessionType === "event" && answers.extraHours && answers.extraHours > 0) {
    const unitPrice = 35000;
    const addAmount = unitPrice * answers.extraHours;
    lineItems.push({
      id: "addon-event-extra-hours",
      label: `Additional Event Hours (${answers.extraHours}h)`,
      detail: `₦${unitPrice.toLocaleString()} per additional coverage hour`,
      amount: addAmount,
    });
    runningTotal += addAmount;
  }

  // 9. Priority / Express Delivery (GATED by studioConfig.expressDeliveryEnabled; OFF by default)
  let deliveryTimeline = meta.standardDeliveryDays;
  if (
    cfg.expressDeliveryEnabled &&
    (answers.priorityEditing || answers.expressDelivery || answers.selectedAddOns?.includes("express"))
  ) {
    const expressPrice = cfg.expressDeliveryFee || 30000;
    deliveryTimeline = meta.expressDeliveryDays || "3 to 5 business days";
    lineItems.push({
      id: "addon-express-delivery",
      label: "Express Priority Delivery",
      detail: `Expedited turnaround: ${deliveryTimeline}`,
      amount: expressPrice,
    });
    runningTotal += expressPrice;
  }

  // 10. Optional Privacy Fee if enabled in config for all services
  const privacyFee = computePrivacyFee(sessionType, answers.privacyChoice, cfg);
  if (privacyFee > 0) {
    lineItems.push({
      id: "addon-image-privacy",
      label: "Image Privacy Fee (Private Archive)",
      detail: "Notice in writing: images will not be shared on portfolio or social media",
      amount: privacyFee,
    });
    runningTotal += privacyFee;
  }

  const finalTotal = Math.round(runningTotal);
  const depositBase =
    privacyFee > 0 && !cfg.privacyFeeIncludedInDeposit
      ? Math.max(0, finalTotal - privacyFee)
      : finalTotal;
  const depositAmount = Math.round((depositBase * depositPercent) / 100);
  const balanceAmount = Math.max(0, finalTotal - depositAmount);

  const termsNote = `Booking deposit (${depositPercent}%) is non-refundable and secures your session date and time. Remaining balance (₦${balanceAmount.toLocaleString()}) + any extra charges are due on session day. Rescheduling requires ${cfg.rescheduleNoticeHours}h notice. We do not release our raw files.`;

  return {
    sessionType,
    packageName: pkg.name,
    lineItems,
    total: finalTotal,
    depositPercent,
    depositAmount,
    balanceAmount,
    deliveryTimeline,
    termsNote,
    rulesVersion: cfg.termsVersion || RULES_VERSION,
    validUntil,
    quoteRequired: false,
  };
}
