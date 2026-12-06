import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, ArrowRight, Check, Clock, Calendar, ShieldCheck, Heart, Sparkles } from "lucide-react";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { getLiveSessionTypes, getLivePackages, getLiveAddOns } from "@/lib/catalog/live";
import { getServerStudioConfig } from "@/lib/studio-config-server";
import { findFamilyPackage } from "@/lib/studio-config";
import { buildPageMetadata } from "@/lib/metadata";
import { SessionTypeSlug } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface SessionPageProps {
  params: {
    type: string;
  };
}

const KNOWN_SESSION_OG_SLUGS = new Set([
  "toddler",
  "maternity",
  "motherhood-bundle",
  "event",
  "wedding",
  "newborn",
  "family",
  "couple",
  "individual-portrait",
  "official-portrait",
  "not-sure",
]);

export async function generateMetadata({ params }: SessionPageProps): Promise<Metadata> {
  const liveSessions = await getLiveSessionTypes();
  const session = liveSessions[params.type as SessionTypeSlug];

  if (!session) {
    return buildPageMetadata({
      title: "Session Details",
      description:
        "Explore tailored portrait and event photography collections with LamSparks Photography in Abuja, Nigeria.",
      path: `/sessions/${params.type}`,
      image: "/og/sessions.jpg",
    });
  }

  const packages = await getLivePackages(session.slug);
  const packagePrices = packages
    .map((p) => (typeof p.price === "number" && p.price > 0 ? p.price : null))
    .filter((p): p is number => p !== null);
  const lowestPrice = packagePrices.length > 0 ? Math.min(...packagePrices) : session.fromPrice;
  const priceText = lowestPrice
    ? `Starting from ₦${lowestPrice.toLocaleString()}`
    : "Bespoke Quote";

  const ogImage = KNOWN_SESSION_OG_SLUGS.has(session.slug)
    ? `/og/sessions/${session.slug}.jpg`
    : "/og/sessions.jpg";

  return buildPageMetadata({
    title: `${session.title} · ${priceText}`,
    description: `${session.tagline} ${session.description} (${priceText} · Delivery: ${session.standardDeliveryDays} · Private Abuja Studio).`.slice(
      0,
      240
    ),
    path: `/sessions/${session.slug}`,
    image: ogImage,
    imageAlt: `${session.title} at LamSparks Photography Abuja`,
  });
}

export default async function SessionDetailPage({ params }: SessionPageProps) {
  const liveSessions = await getLiveSessionTypes();
  const session = liveSessions[params.type as SessionTypeSlug];
  if (!session) {
    notFound();
  }

  const [packages, allAddOns, studioConfig] = await Promise.all([
    getLivePackages(session.slug),
    getLiveAddOns(session.slug),
    getServerStudioConfig(),
  ]);
  const addOns = allAddOns.filter(
    (a) => studioConfig.expressDeliveryEnabled || !a.id.includes("express")
  );

  // Derive live starting rate dynamically from live studio packages or session override
  const packagePrices = packages
    .map((p) => (typeof p.price === "number" && p.price > 0 ? p.price : null))
    .filter((p): p is number => p !== null);
  const lowestPackagePrice = packagePrices.length > 0 ? Math.min(...packagePrices) : null;
  const startingPrice = lowestPackagePrice ?? session.fromPrice;

  const standardDelivery = session.standardDeliveryDays || "5 to 7 business days";
  const standardDepositPercent = (session as any).depositPercent ?? session.defaultDepositPercent ?? 70;

  // Map each session type to its curated portfolio gallery slug for preselected navigation
  const portfolioEventMap: Record<string, string> = {
    wedding: "weddings",
    couple: "weddings",
    event: "events-portfolio",
    "official-portrait": "woodhall-mou",
    toddler: "studio-curated-archive",
    maternity: "studio-curated-archive",
    "motherhood-bundle": "studio-curated-archive",
    newborn: "studio-curated-archive",
    family: "studio-curated-archive",
    "individual-portrait": "studio-curated-archive",
  };
  const portfolioEventSlug = portfolioEventMap[session.slug] || "studio-curated-archive";

  return (
    <>
      <Nav />
      <main className="flex-1 pb-24">
        {/* 1. Balanced Atmospheric Hero Banner with Portfolio Preselect CTA */}
        <div className="relative w-full min-h-[210px] sm:min-h-[380px] lg:min-h-[420px] flex flex-col justify-center bg-deep text-warm-white pt-24 pb-8 sm:pt-32 sm:pb-16 px-4 sm:px-6 lg:px-8 overflow-hidden">
          <div className="absolute inset-0 opacity-35">
            <img
              src={session.heroImage?.replace(/\.jpg$/, ".webp") || session.heroImage}
              alt={session.title}
              loading="eager"
              decoding="async"
              className="w-full h-full object-cover object-center filter blur-[2px] scale-105"
            />
          </div>
          <div className="absolute inset-0 bg-gradient-to-b from-deep/50 via-deep/35 to-deep/80 pointer-events-none" />

          <div className="relative z-10 max-w-4xl mx-auto text-center space-y-2.5 sm:space-y-5 reveal-down">
            <span className="font-body text-[10px] sm:text-xs uppercase tracking-[0.22em] sm:tracking-[0.26em] text-gold font-semibold block">
              {session.category === "studio" ? "Abuja Studio Session" : session.category === "events" ? "Event Coverage" : "Editorial Portraiture"}
            </span>
            <h1 className="font-display text-3xl sm:text-6xl lg:text-7xl font-normal leading-tight">
              {session.title}
            </h1>
            <p className="font-serif italic text-sm sm:text-2xl text-gold-light max-w-2xl mx-auto leading-snug">
              {session.tagline}
            </p>
            <div className="pt-1.5 sm:pt-3 flex items-center justify-center gap-2 sm:gap-3 flex-wrap">
              <Link
                href={`/portfolio?event=${encodeURIComponent(portfolioEventSlug)}`}
                className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full bg-warm-white/15 hover:bg-gold hover:text-deep border border-warm-white/30 hover:border-gold backdrop-blur-md text-warm-white px-4 py-2 sm:px-6 sm:py-3 font-body text-[11px] sm:text-xs uppercase tracking-[0.15em] sm:tracking-[0.2em] font-semibold transition-all shadow-sm"
              >
                <span>See Session Portfolio</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                href={`/book?session=${session.slug}`}
                className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full bg-gold hover:bg-warm-white text-deep px-4 py-2 sm:px-6 sm:py-3 font-body text-[11px] sm:text-xs uppercase tracking-[0.15em] sm:tracking-[0.2em] font-semibold transition-all shadow-editorial"
              >
                <span>Book Now</span>
                <ArrowUpRight className="w-3.5 h-3.5 stroke-[2.5]" />
              </Link>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-7 sm:pt-12 lg:pt-14">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-12">
            {/* Left 2 Cols: Editorial Details */}
            <div className="lg:col-span-2 space-y-10 sm:space-y-14">
              {/* 2. Packages & What is Included (from Seed, never retyped) */}
              <section className="space-y-4 sm:space-y-6">
                <div>
                  <span className="font-body text-[10px] sm:text-xs uppercase tracking-[0.2em] text-gold font-semibold block mb-1">
                    Packages & Options
                  </span>
                  <h2 className="font-display text-2xl sm:text-4xl text-deep font-normal">
                    Available Collections
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6" data-stagger="true">
                  {packages.map((pkg) => {
                    const famPkg = session.slug === "family" ? findFamilyPackage(pkg.id || pkg.name, studioConfig) : null;
                    return (
                    <div
                      key={pkg.id}
                      className="reveal-up bg-warm-white p-5 sm:pt-9 sm:px-8 sm:pb-7 rounded-2xl sm:rounded-photo border border-line shadow-editorial flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3 sm:gap-4 mb-2 sm:mb-2.5">
                          <h3 className="font-display text-xl sm:text-[1.65rem] text-deep font-medium leading-snug">
                            {pkg.name}
                          </h3>
                          {pkg.badge && (
                            <span className="shrink-0 bg-gold/15 text-deep font-body text-[10px] uppercase tracking-wider font-semibold px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full border border-gold/30 mt-0.5 sm:mt-1 whitespace-nowrap">
                              {pkg.badge}
                            </span>
                          )}
                        </div>
                        {session.slug === "family" && famPkg ? (
                          <div className="space-y-1 mb-3.5 sm:mb-5 text-xs font-body bg-cream/60 p-2.5 sm:p-3 rounded-xl border border-line">
                            <div className="flex items-center justify-between">
                              <span className="text-muted">Family of {studioConfig.family.tierAMin} to {studioConfig.family.tierAMax}:</span>
                              <strong className="font-mono text-deep text-sm">₦{famPkg.priceTierA.toLocaleString()}</strong>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-muted">Family of {studioConfig.family.tierBMin} to {studioConfig.family.tierBMax}:</span>
                              <strong className="font-mono text-deep text-sm">₦{famPkg.priceTierB.toLocaleString()}</strong>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-baseline gap-2 mb-3.5 sm:mb-5">
                            <p className="font-body text-base sm:text-lg font-semibold text-deep">
                              {pkg.price ? `₦${pkg.price.toLocaleString()}` : "Bespoke Quote"}
                            </p>
                            {(pkg as any).originalPrice && (
                              <span className="font-body text-xs text-muted line-through">
                                ₦{(pkg as any).originalPrice.toLocaleString()}
                              </span>
                            )}
                          </div>
                        )}
                        <ul className="space-y-2 sm:space-y-2.5 font-body text-xs text-brown/90 mb-4 sm:mb-6">
                          {(pkg.inclusions || []).map((inc: string, i: number) => (
                            <li key={i} className="flex items-start gap-2 sm:gap-2.5">
                              <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gold shrink-0 mt-0.5" />
                              <span>{inc}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="pt-3.5 sm:pt-4 border-t border-line/60 flex items-center justify-between">
                        <span className="font-body text-[11px] text-muted">
                          Turnaround: {pkg.deliveryDaysText}
                        </span>
                        <Link
                          href={`/book?session=${session.slug}&pkg=${pkg.id}`}
                          className="font-body text-xs uppercase tracking-wider font-semibold text-deep hover:text-gold transition-colors"
                        >
                          Select →
                        </Link>
                      </div>
                    </div>
                    );
                  })}
                </div>

                {session.slug === "family" && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-cream/70 border border-line text-xs text-brown/90 space-y-1.5">
                    <p>
                      <strong className="text-deep">Group Size &amp; Add-ons:</strong> Families of more than{" "}
                      {studioConfig.family.tierBMax} are quoted separately. Extra edited pictures are{" "}
                      ₦{studioConfig.family.extraPictureTierAFee.toLocaleString()} (2–7) or{" "}
                      ₦{studioConfig.family.extraPictureTierBFee.toLocaleString()} (8–15). Home sessions within Abuja are{" "}
                      +₦{studioConfig.family.homeAbujaLogisticsFee.toLocaleString()} (outside Abuja quoted on request).
                    </p>
                    <p>
                      <strong className="text-deep">Raw Files Policy:</strong> {studioConfig.rawFilesRule}
                    </p>
                  </div>
                )}
              </section>

              {/* 3. How the Session Works (Compact) */}
              <section className="space-y-3 sm:space-y-4">
                <div>
                  <span className="font-body text-[10px] sm:text-xs uppercase tracking-[0.2em] text-gold font-semibold block mb-0.5">
                    Step by Step
                  </span>
                  <h2 className="font-display text-xl sm:text-3xl text-deep font-normal">
                    How Your Session Unfolds
                  </h2>
                </div>
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-line/60 rounded-2xl border border-line overflow-hidden"
                  data-stagger="true"
                >
                  {[
                    {
                      title: "Consultation & Date",
                      desc: "Submit your estimate request to lock availability and shoot location.",
                    },
                    {
                      title: "Prep & Styling",
                      desc: "Receive wardrobe palettes and tailored styling notes before shoot day.",
                    },
                    {
                      title: "Session Day",
                      desc: "Unhurried, guided portraiture in Abuja tailored to your comfort.",
                    },
                    {
                      title: "Retouching & Delivery",
                      desc: `Colour-graded gallery delivered online within ${standardDelivery}.`,
                    },
                  ].map((step, idx) => (
                    <div key={idx} className="reveal-up bg-warm-white p-3.5 sm:p-4 flex items-start gap-2.5 sm:gap-3">
                      <div className="w-6 h-6 rounded-full bg-gold/20 text-deep flex items-center justify-center font-display text-xs font-semibold shrink-0 mt-0.5">
                        {idx + 1}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-display text-sm sm:text-base text-deep font-medium leading-snug">
                          {step.title}
                        </h4>
                        <p className="font-body text-[11px] sm:text-xs text-brown/75 leading-snug mt-0.5">
                          {step.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Right Col: Sticky Booking Card & Two-Step Pricing Info */}
            <div className="space-y-8">
              <div className="sticky top-28 bg-warm-white p-5 sm:p-8 rounded-2xl sm:rounded-photo border border-line shadow-floating">
                <span className="font-body text-[10px] uppercase tracking-[0.24em] text-gold font-semibold block mb-2">
                  Investment Summary
                </span>
                <h3 className="font-display text-3xl text-deep font-normal mb-2">
                  {session.promoPrice && session.promoPrice < (startingPrice || Infinity) ? (
                    <div className="flex items-baseline gap-2">
                      <span className="text-muted text-sm uppercase">from</span>
                      <span className="text-deep font-semibold">₦{session.promoPrice.toLocaleString()}</span>
                      {startingPrice && (
                        <span className="text-muted text-base line-through font-normal">
                          ₦{startingPrice.toLocaleString()}
                        </span>
                      )}
                    </div>
                  ) : startingPrice ? (
                    <>
                      <span className="text-muted text-sm uppercase mr-1">from</span>
                      <span className="text-deep font-semibold">₦{startingPrice.toLocaleString()}</span>
                    </>
                  ) : (
                    "Bespoke Consultation"
                  )}
                </h3>
                <p className="font-body text-xs text-muted mb-6">
                  Turnaround: {standardDelivery} · Deposit: {standardDepositPercent}%
                </p>

                <div className="space-y-3 pt-4 border-t border-line/60 mb-6">
                  <div className="flex items-center gap-2 text-xs text-brown/90">
                    <Clock className="w-4 h-4 text-gold shrink-0" />
                    <span>Standard delivery {standardDelivery}</span>
                  </div>
                  {session.expressDeliveryDays && (
                    <div className="flex items-center gap-2 text-xs text-brown/90">
                      <Sparkles className="w-4 h-4 text-gold shrink-0" />
                      <span>Express delivery available ({session.expressDeliveryDays})</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-xs text-brown/90">
                    <ShieldCheck className="w-4 h-4 text-gold shrink-0" />
                    <span>Non-refundable deposit locks your date</span>
                  </div>
                </div>

                <Link
                  href={`/book?session=${session.slug}`}
                  className="w-full flex items-center justify-center gap-2 bg-deep hover:bg-brown text-warm-white font-body text-xs uppercase tracking-wider font-semibold py-4 rounded-full transition-all shadow-editorial mb-3"
                >
                  <span>Build Itemised Estimate</span>
                  <ArrowUpRight className="w-4 h-4 stroke-[2.5]" />
                </Link>

                <a
                  href={`https://wa.me/2348130847299?text=Hello%20LamSparks,%20I%20am%20interested%20in%20a%20${encodeURIComponent(session.title)}%20session`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 border border-line hover:border-gold text-deep font-body text-xs uppercase tracking-wider font-medium py-3 rounded-full transition-colors"
                >
                  <span>Talk with Osemene First</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* 9. Mobile Sticky Bottom Bar (Total / CTA) */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-warm-white/95 backdrop-blur-md border-t border-line px-4 py-2.5 sm:px-5 sm:py-3.5 flex items-center justify-between shadow-floating">
          <div>
            <span className="font-body text-[10px] uppercase tracking-wider text-muted block">
              Investment
            </span>
            <span className="font-display text-base sm:text-lg font-semibold text-deep">
              {session.promoPrice && session.promoPrice < (startingPrice || Infinity)
                ? `from ₦${session.promoPrice.toLocaleString()}`
                : startingPrice
                ? `from ₦${startingPrice.toLocaleString()}`
                : "Bespoke Quote"}
            </span>
          </div>
          <Link
            href={`/book?session=${session.slug}`}
            className="inline-flex items-center gap-1.5 sm:gap-2 bg-deep text-warm-white font-body text-[11px] sm:text-xs uppercase tracking-wider font-semibold px-4 py-2 sm:px-5 sm:py-2.5 rounded-full shadow-editorial"
          >
            <span>Start Booking</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </main>
      <Footer />
    </>
  );
}
