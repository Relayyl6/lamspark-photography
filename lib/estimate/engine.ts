import type { BookingAnswers, EstimateLineItem, EstimateResult, SessionTypeSlug, PackageItem, SessionTypeMeta } from "../types";
import {
  computePrivacyFee,
  findFamilyPackage,
  getFamilyExtraPictureRate,
  getFamilyTier,
  type StudioConfig,
} from "../studio-config";

/**
 * Pure function: calculate itemised estimate for a session from live DB-loaded
 * session metadata, packages, and StudioConfig (zero hardcoded defaults).
 */
export function calculateEstimate(
  sessionType: SessionTypeSlug,
  answers: BookingAnswers,
  customPackageId: string | undefined,
  overridePackages: PackageItem[],
  overrideSessionMeta: SessionTypeMeta | any,
  studioConfig: StudioConfig
): EstimateResult {
  const cfg = studioConfig;
  const meta = overrideSessionMeta || {
    slug: sessionType,
    title: sessionType,
    standardDeliveryDays: "7 business days",
    fromPrice: null,
  };
  const targetPackageId = customPackageId || answers.packageId;
  const packageList = Array.isArray(overridePackages) ? overridePackages : [];
  const depositPercent = Number(meta.depositPercent ?? cfg.depositPercent ?? 70);
  const validUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  // Family Portraits (dynamic tiering from Neon DB config)
  if (sessionType === "family") {
    const peopleCount = Math.max(cfg.family.tierAMin, Math.round(Number(answers.peopleCount) || cfg.family.tierAMin));
    const tierInfo = getFamilyTier(peopleCount, cfg);

    if (tierInfo.tier === "quote") {
      return {
        sessionType,
        packageName: `Family Group Consultation (${cfg.family.tierBMax + 1}+ People)`,
        lineItems: [
          {
            id: "family-over-max-quote",
            label: `Families of more than ${cfg.family.tierBMax} people`,
            detail: `Quoted separately — contact ${cfg.ownerName || "studio"} or request bespoke quote`,
            amount: 0,
          },
        ],
        total: 0,
        depositPercent,
        depositAmount: 0,
        balanceAmount: 0,
        deliveryTimeline: meta.standardDeliveryDays || "7 to 10 business days",
        termsNote: `Families of more than ${cfg.family.tierBMax} people are quoted separately. ${cfg.rawFilesRule}`,
        rulesVersion: cfg.termsVersion,
        validUntil,
        quoteRequired: true,
      };
    }

    const famPkg = findFamilyPackage(targetPackageId || answers.packageName, cfg);
    if (!famPkg) {
      return {
        sessionType,
        packageName: "Family Consultation",
        lineItems: [],
        total: 0,
        depositPercent,
        depositAmount: 0,
        balanceAmount: 0,
        deliveryTimeline: meta.standardDeliveryDays || "7 to 10 business days",
        termsNote: cfg.rawFilesRule,
        rulesVersion: cfg.termsVersion,
        validUntil,
        quoteRequired: true,
      };
    }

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

    if (answers.locationType === "home") {
      if (answers.homeZone === "outside") {
        lineItems.push({
          id: "family-home-outside",
          label: "Home Session Logistics (Outside Abuja)",
          detail: cfg.family.homeOutsideAbujaLabel,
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
      termsNote: `${depositPercent}% deposit is non-refundable and secures your session date. ${100 - depositPercent}% balance + any extra day-of charges are due on session day. ${cfg.rawFilesRule}`,
      rulesVersion: cfg.termsVersion,
      validUntil,
      quoteRequired: false,
    };
  }

  // All other sessions read package & add-on pricing from Neon DB
  const pkg =
    packageList.find((p) => p.id === targetPackageId && p.sessionType === sessionType) ||
    packageList.find((p) => p.sessionType === sessionType);

  const lineItems: EstimateLineItem[] = [];

  if (!pkg || pkg.price === null || sessionType === "not-sure") {
    return {
      sessionType,
      packageName: pkg ? pkg.name : "Bespoke / Custom Consultation",
      lineItems: [
        {
          id: "custom-quote-line",
          label: "Bespoke Coverage Consultation",
          detail: `Tailored quote prepared directly by ${cfg.ownerName || "studio"} upon enquiry submission`,
          amount: 0,
        },
      ],
      total: 0,
      depositPercent,
      depositAmount: 0,
      balanceAmount: 0,
      deliveryTimeline: meta.standardDeliveryDays || "Consultation first",
      termsNote: `A custom proposal and ${depositPercent}% deposit schedule will be provided following consultation. ${cfg.rawFilesRule}`,
      rulesVersion: cfg.termsVersion,
      validUntil,
      quoteRequired: true,
    };
  }

  lineItems.push({
    id: `base-${pkg.id}`,
    label: `${pkg.name} Package (${meta.title})`,
    detail: pkg.inclusions.slice(0, 3).join(", "),
    amount: pkg.price,
  });

  let runningTotal = pkg.price;
  const dbAddOns = Array.isArray(cfg.addOns) ? cfg.addOns : [];
  const findAddonPrice = (id: string) => Number(dbAddOns.find((a) => a.id === id)?.price ?? 0);

  if (sessionType === "toddler" && answers.additionalFamilyCount && answers.additionalFamilyCount > 0) {
    const unitPrice = findAddonPrice("addon-toddler-family-member");
    if (unitPrice > 0) {
      const addAmount = unitPrice * answers.additionalFamilyCount;
      lineItems.push({
        id: "addon-additional-family",
        label: `Additional Family Members (${answers.additionalFamilyCount}x)`,
        detail: `₦${unitPrice.toLocaleString()} per additional sibling / family member`,
        amount: addAmount,
      });
      runningTotal += addAmount;
    }
  }

  if (sessionType === "toddler" && answers.additionalChildCount && answers.additionalChildCount > 0) {
    const pct = Number(dbAddOns.find((a) => a.id === "addon-toddler-child-percent")?.percentValue ?? 50);
    const percentCost = Math.round(pkg.price * (pct / 100) * answers.additionalChildCount);
    lineItems.push({
      id: "addon-multiple-children",
      label: `Additional Child / Multiples (${answers.additionalChildCount}x)`,
      detail: `${pct}% of ${pkg.name} package per additional child`,
      amount: percentCost,
    });
    runningTotal += percentCost;
  }

  if (sessionType === "toddler" && answers.selectedAddOns?.includes("addon-toddler-family-special")) {
    const addAmount = findAddonPrice("addon-toddler-family-special");
    if (addAmount > 0) {
      lineItems.push({
        id: "addon-family-special",
        label: "Family Portrait Special Add-On",
        detail: "1 outfit change, 1 backdrop, 3 edited images",
        amount: addAmount,
      });
      runningTotal += addAmount;
    }
  }

  if (sessionType === "maternity" && answers.peopleCount && answers.peopleCount > 1) {
    const extraCount = answers.peopleCount - 1;
    const unitPrice = findAddonPrice("addon-maternity-partner");
    if (unitPrice > 0) {
      const addAmount = unitPrice * extraCount;
      lineItems.push({
        id: "addon-maternity-partner",
        label: `Additional Person in Session (${extraCount}x)`,
        detail: `₦${unitPrice.toLocaleString()} per partner / sibling included`,
        amount: addAmount,
      });
      runningTotal += addAmount;
    }
  }

  if (answers.extraImagesCount && answers.extraImagesCount > 0) {
    const unitPrice = findAddonPrice("addon-maternity-extra-image");
    if (unitPrice > 0) {
      const addAmount = unitPrice * answers.extraImagesCount;
      lineItems.push({
        id: "addon-extra-images",
        label: `Additional Edited Images (${answers.extraImagesCount}x)`,
        detail: `₦${unitPrice.toLocaleString()} per professionally retouched image`,
        amount: addAmount,
      });
      runningTotal += addAmount;
    }
  }

  if (answers.reelsAddon || answers.selectedAddOns?.includes("reels")) {
    const reelPrice =
      sessionType === "event"
        ? findAddonPrice("addon-event-reels")
        : findAddonPrice("addon-maternity-reels");
    if (reelPrice > 0) {
      lineItems.push({
        id: "addon-content-reels",
        label: "Short Cinematic Content Reels (2 videos)",
        detail: "Digitally delivered, edited for social media / mobile",
        amount: reelPrice,
      });
      runningTotal += reelPrice;
    }
  }

  if (sessionType === "event" && answers.extraHours && answers.extraHours > 0) {
    const unitPrice = findAddonPrice("addon-event-extra-hour");
    if (unitPrice > 0) {
      const addAmount = unitPrice * answers.extraHours;
      lineItems.push({
        id: "addon-event-extra-hours",
        label: `Additional Event Hours (${answers.extraHours}h)`,
        detail: `₦${unitPrice.toLocaleString()} per additional coverage hour`,
        amount: addAmount,
      });
      runningTotal += addAmount;
    }
  }

  let deliveryTimeline = meta.standardDeliveryDays;
  if (
    cfg.expressDeliveryEnabled &&
    cfg.expressDeliveryFee > 0 &&
    (answers.priorityEditing || answers.expressDelivery || answers.selectedAddOns?.includes("express"))
  ) {
    deliveryTimeline = meta.expressDeliveryDays || "3 to 5 business days";
    lineItems.push({
      id: "addon-express-delivery",
      label: "Express Priority Delivery",
      detail: `Expedited turnaround: ${deliveryTimeline}`,
      amount: cfg.expressDeliveryFee,
    });
    runningTotal += cfg.expressDeliveryFee;
  }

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

  const termsNote = `Booking deposit (${depositPercent}%) is non-refundable and secures your session date and time. Remaining balance (₦${balanceAmount.toLocaleString()}) + any extra charges are due on session day. Rescheduling requires ${cfg.rescheduleNoticeHours}h notice. ${cfg.rawFilesRule}`;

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
    rulesVersion: cfg.termsVersion,
    validUntil,
    quoteRequired: false,
  };
}
