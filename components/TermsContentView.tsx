"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { ShieldCheck, ArrowRight } from "lucide-react";
import type { StudioConfig } from "@/lib/studio-config";
import type { PackageItem, SessionTypeMeta } from "@/lib/types";

interface TermsContentViewProps {
  config: StudioConfig;
  sessions: SessionTypeMeta[];
  packages: PackageItem[];
  initialSessionSlug?: string;
  initialLocation?: string;
}

export function TermsContentView({
  config,
  sessions,
  packages,
  initialSessionSlug = "family",
  initialLocation = "studio",
}: TermsContentViewProps) {
  const [selectedSlug, setSelectedSlug] = useState<string>(initialSessionSlug || "family");
  const [sessionLocation, setSessionLocation] = useState<"studio" | "home">(
    initialLocation === "home" ? "home" : "studio"
  );

  const isFamily = selectedSlug === "family";
  const selectedSession = sessions.find((s) => s.slug === selectedSlug);
  const servicePackages = useMemo(
    () => packages.filter((p) => p.sessionType === selectedSlug),
    [packages, selectedSlug]
  );

  // Extract outfit limits cleanly from each service's live packages stored in Neon DB
  const dynamicOutfitLimitsText = useMemo(() => {
    if (isFamily) {
      return config.family.packages.map((p) => `${p.name} allows ${p.outfitsText}`).join(", ");
    }
    if (servicePackages.length === 0) {
      return "Each collection specifies its permitted outfits at booking";
    }
    const parts = servicePackages.map((pkg) => {
      const incMatch = pkg.inclusions
        .map((i) => i.match(/(\d+(?:\s*to\s*\d+)?|multiple)\s*(?:studio\s+)?(?:outfits?|looks?|wardrobe|setups?)/i))
        .find(Boolean);
      const limitStr = incMatch ? incMatch[0] : "its included outfits";
      return `${pkg.name} includes ${limitStr}`;
    });
    return parts.join("; ");
  }, [isFamily, config.family.packages, servicePackages]);

  const nonFamilyExtraPicFee = useMemo(() => {
    const addOns = config.addOns || [];
    const match =
      addOns.find((a) => a.kind === "per_image" && a.sessionType === selectedSlug && Number(a.price) > 0) ||
      addOns.find((a) => a.kind === "per_image" && a.sessionType === "all" && Number(a.price) > 0) ||
      addOns.find((a) => a.kind === "per_image" && Number(a.price) > 0);
    return match ? Number(match.price) : null;
  }, [config.addOns, selectedSlug]);

  const showPrivacyFeeClause = Boolean(config.privacyFeeEnabled && config.privacyFeeAmount > 0);
  const showApplicablePrivacyFeeClause =
    showPrivacyFeeClause && (config.privacyFeeScope === "all" || isFamily);

  return (
    <div className="space-y-8">
      {/* Contextual Switcher */}
      <div className="p-5 rounded-3xl bg-warm-white border border-line shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-gold font-bold block">
              Terms Context Preview · Version {config.termsVersion}
            </span>
            <h2 className="font-display text-lg text-deep font-semibold">
              {isFamily
                ? `Family Portrait Sessions (${sessionLocation === "home" ? "Home Session" : "Studio Session"})`
                : `${selectedSession?.title || "General"} Sessions`}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedSlug}
              onChange={(e) => setSelectedSlug(e.target.value)}
              className="px-3.5 py-2 rounded-xl border border-line bg-cream/60 text-xs font-semibold text-deep outline-none focus:border-gold"
              aria-label="Choose session type to view applicable terms"
            >
              <option value="family">Family Portrait Sessions</option>
              {sessions
                .filter((s) => s.slug !== "family")
                .map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.title}
                  </option>
                ))}
            </select>

            {isFamily && (
              <div className="inline-flex rounded-xl border border-line bg-cream/60 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSessionLocation("studio")}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                    sessionLocation === "studio" ? "bg-deep text-warm-white" : "text-brown"
                  }`}
                >
                  Studio
                </button>
                <button
                  type="button"
                  onClick={() => setSessionLocation("home")}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                    sessionLocation === "home" ? "bg-deep text-warm-white" : "text-brown"
                  }`}
                >
                  Home Session
                </button>
              </div>
            )}
          </div>
        </div>
        <p className="text-xs text-muted">
          Thank you for choosing LamSparks Photography. By paying your deposit, you confirm that you have read and agreed to the terms below.
        </p>
      </div>

      {/* Main Terms Clauses */}
      <div className="space-y-8 font-body text-sm sm:text-base text-brown/90 leading-relaxed bg-warm-white p-6 sm:p-10 rounded-photo border border-line shadow-editorial">
        {/* 1. Family Size & Pricing (Family Portrait only) */}
        {isFamily && (
          <section className="space-y-2.5">
            <h2 className="font-display text-2xl text-deep font-medium">
              1. Family Size &amp; Pricing
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-[15px]">
              <li>
                Our prices are in two tiers: families of{" "}
                <strong>
                  {config.family.tierAMin} to {config.family.tierAMax}
                </strong>{" "}
                people, and families of{" "}
                <strong>
                  {config.family.tierBMin} to {config.family.tierBMax}
                </strong>{" "}
                people. Everyone in the pictures counts, including children and babies.
              </li>
              <li>
                Please confirm the exact number of people when you book. Your package price is based on this number.
              </li>
              <li>
                If more people come on the day than you booked, each additional person within the same tier is charged{" "}
                <strong>₦{config.family.additionalPersonSameTierFee.toLocaleString()}</strong>, payable on the day of the session.
              </li>
              <li>
                If the additional people move your family into the next tier, you pay the price difference between the tiers for your package instead of the per person charge.
              </li>
              <li>
                Families of more than <strong>{config.family.tierBMax}</strong> are quoted separately.
              </li>
            </ul>
          </section>
        )}

        {/* 2. Booking & Payment */}
        <section className="space-y-2.5">
          <h2 className="font-display text-2xl text-deep font-medium">
            {isFamily ? "2." : "1."} Booking &amp; Payment
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-[15px]">
            <li>
              <strong>{config.depositPercent}%</strong> deposit is paid before your session to secure your date and time. Your date is only confirmed once the deposit is received.
            </li>
            <li>
              <strong>{config.balancePercent}%</strong> balance is paid on the day of the session or immediately after the session is done, along with any extra charges from the session.
            </li>
            <li>
              Your edited softcopies and any enlargement are released only after full payment has been received.
            </li>
            <li>
              The deposit is non-refundable, but it can be moved to a new date as stated in the rescheduling section.
            </li>
            <li>
              For studio sessions, <strong>{config.studioLocationNote}</strong>
            </li>
          </ul>
        </section>

        {/* 3. Home Session Logistics (home sessions only) */}
        {isFamily && sessionLocation === "home" && (
          <section className="space-y-2.5 p-4 rounded-2xl bg-cream/60 border border-line">
            <h2 className="font-display text-2xl text-deep font-medium">
              3. Home Session Logistics
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-[15px]">
              <li>
                Home sessions carry a flat logistics fee of{" "}
                <strong>₦{config.family.homeAbujaLogisticsFee.toLocaleString()}</strong>, added to your chosen package price. This covers transport and set up of our equipment within Abuja.
              </li>
              <li>Homes outside Abuja: <strong>{config.family.homeOutsideAbujaLabel}</strong>.</li>
              <li>
                Please prepare a clean, well lit space with enough room for our backdrop and lighting. We will advise you on the best spot when you book.
              </li>
              <li>
                The logistics fee is included in the total used to calculate your {config.depositPercent}% deposit.
              </li>
            </ul>
          </section>
        )}

        {/* 4. Rescheduling & Cancellation */}
        <section className="space-y-2.5">
          <h2 className="font-display text-2xl text-deep font-medium">
            {isFamily ? (sessionLocation === "home" ? "4." : "3.") : "2."} Rescheduling &amp; Cancellation
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-[15px]">
            <li>
              You may reschedule once, provided we are notified at least{" "}
              <strong>{config.rescheduleNoticeHours} hours</strong> before your session, subject to our availability.
            </li>
            <li>Cancellations or no shows forfeit the deposit.</li>
            <li>
              In case of bad weather, illness, or any situation beyond our control, we will happily agree a new date with you.
            </li>
          </ul>
        </section>

        {/* 5. Punctuality */}
        <section className="space-y-2.5">
          <h2 className="font-display text-2xl text-deep font-medium">
            {isFamily ? (sessionLocation === "home" ? "5." : "4.") : "3."} Punctuality
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-[15px]">
            <li>
              Please arrive on time. A <strong>{config.gracePeriodMinutes} minute</strong> grace period is allowed, after which a lateness fee of{" "}
              <strong>
                ₦{config.latenessFeeAmount.toLocaleString()}
                {config.latenessFeePerHour ? " per hour" : ""}
              </strong>{" "}
              applies.
            </li>
            <li>
              Late arrival shortens your shooting time, as we have other sessions booked after yours.
            </li>
          </ul>
        </section>

        {/* 6. Outfits & Session Details */}
        <section className="space-y-2.5">
          <h2 className="font-display text-2xl text-deep font-medium">
            {isFamily ? (sessionLocation === "home" ? "6." : "5.") : "4."} Outfits &amp; Session Details
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-[15px]">
            <li>
              The number of outfits stated in each package is the maximum for that package.{" "}
              {dynamicOutfitLimitsText}.
              {config.extraOutfitPriceText
                ? ` Additional outfits: ${config.extraOutfitPriceText}.`
                : " If you pay for one outfit, you cannot add a second without studio arrangement."}
            </li>
            <li>
              Please bring all outfits, shoes, and accessories ready and pressed. White and denim, or coordinated colours, photograph beautifully for families.
            </li>
            <li>
              Parents or guardians are responsible for the comfort, supervision, and safety of their children during the session. We will work patiently with little ones, so feel free to bring snacks and a spare outfit.
            </li>
          </ul>
        </section>

        {/* 7. Image Selection, Extra Pictures & Delivery */}
        <section className="space-y-2.5">
          <h2 className="font-display text-2xl text-deep font-medium">
            {isFamily ? (sessionLocation === "home" ? "7." : "6.") : "5."} Image Selection, Extra Pictures &amp; Delivery
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-[15px]">
            <li>
              Selection is client led. You will receive a gallery link to choose your pictures, up to the number of edited softcopies in your package.
            </li>
            {isFamily ? (
              <li>
                Extra edited pictures are available at{" "}
                <strong>₦{config.family.extraPictureTierAFee.toLocaleString()}</strong> per picture for {config.family.tierALabel.toLowerCase()}, and{" "}
                <strong>₦{config.family.extraPictureTierBFee.toLocaleString()}</strong> per picture for {config.family.tierBLabel.toLowerCase()}.
              </li>
            ) : (
              <li>
                Extra edited pictures are available at{" "}
                {nonFamilyExtraPicFee ? (
                  <strong>₦{nonFamilyExtraPicFee.toLocaleString()} per picture</strong>
                ) : (
                  "your session tier rate"
                )}{" "}
                and billed with your shoot-day balance.
              </li>
            )}
            <li>
              Please make your selection promptly. Unpaid slot holds expire automatically after{" "}
              <strong>{config.holdHours} hours</strong> if deposit proof is not submitted. Delivery timelines are confirmed with you at booking.
            </li>
            {config.expressDeliveryEnabled && (
              <li>
                Express delivery is available at an extra fee of{" "}
                <strong>₦{config.expressDeliveryFee.toLocaleString()}</strong> when enabled by the studio.
              </li>
            )}
            <li>
              <strong>{config.rawFilesRule}</strong>
            </li>
            {isFamily && (
              <li>
                Top Notch: the 18 by 24 frameless enlargement is produced after your selection and may take additional time. We will confirm the date with you.
              </li>
            )}
          </ul>
        </section>

        {/* 8. Editing & Retouching */}
        <section className="space-y-2.5">
          <h2 className="font-display text-2xl text-deep font-medium">
            {isFamily ? (sessionLocation === "home" ? "8." : "7.") : "6."} Editing &amp; Retouching
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-[15px]">
            <li>All delivered pictures are professionally colour graded and retouched in our signature style.</li>
            <li>
              Extra retouching on pictures outside your selected set, or major changes after final delivery, are charged separately.
            </li>
          </ul>
        </section>

        {/* 9. Copyright, Image Usage & Privacy */}
        <section className="space-y-2.5">
          <h2 className="font-display text-2xl text-deep font-medium">
            {isFamily ? (sessionLocation === "home" ? "9." : "8.") : "7."} Copyright, Image Usage &amp; Privacy
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-[15px]">
            <li>
              Lamsparks Photography retains the copyright to all images. You receive a personal use licence to print and share your pictures.
            </li>
            <li>Commercial use of the images requires written permission from us.</li>
            <li>
              By default, we may use selected images for our portfolio, website, and social media.
            </li>
            <li>
              {showApplicablePrivacyFeeClause ? (
                <>
                  If you prefer that your pictures are not shared anywhere, an image privacy fee of{" "}
                  <strong>₦{config.privacyFeeAmount.toLocaleString()}</strong> applies. Select this during booking, which counts as notice in writing, and we will keep your images private.
                </>
              ) : (
                <>
                  If you prefer that your pictures are not shared anywhere, select <strong>&ldquo;No&rdquo;</strong> on the image privacy question during booking, which counts as notice in writing, and we will keep your images private.
                </>
              )}
            </li>
          </ul>
        </section>

        {/* 10. Liability */}
        <section className="space-y-2.5">
          <h2 className="font-display text-2xl text-deep font-medium">
            {isFamily ? (sessionLocation === "home" ? "10." : "9.") : "8."} Liability
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm sm:text-[15px]">
            <li>
              Lamsparks Photography is not liable for loss or damage to personal items, or injury to guests, during a session.
            </li>
            <li>
              We take every care to protect your files. In the very unlikely event that images cannot be delivered due to circumstances beyond our control, our liability is limited to a refund of the amount paid for the session.
            </li>
          </ul>
        </section>

        {/* 11. Agreement */}
        <section className="space-y-2.5 pt-4 border-t border-line">
          <h2 className="font-display text-2xl text-deep font-medium">
            {isFamily ? (sessionLocation === "home" ? "11." : "10.") : "9."} Agreement
          </h2>
          <p className="text-sm sm:text-[15px]">
            Payment of the deposit confirms your acceptance of these terms and conditions.
          </p>
          <p className="text-xs font-mono text-muted pt-2">
            Lamsparks Photography | {config.contactPhone} | {config.contactEmail} · Terms Version {config.termsVersion}
          </p>
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href={`/book?session=${encodeURIComponent(selectedSlug)}`}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-deep text-warm-white hover:bg-gold hover:text-deep text-xs uppercase tracking-wider font-bold transition-colors"
        >
          <span>Proceed to Book {selectedSession?.title || "Session"}</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
        <div className="inline-flex items-center gap-2 text-xs text-muted">
          <ShieldCheck className="w-4 h-4 text-gold" />
          <span>Every booking records the exact terms version agreed at checkout.</span>
        </div>
      </div>
    </div>
  );
}
