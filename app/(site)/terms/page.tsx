import React from "react";
import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { buildPageMetadata } from "@/lib/metadata";
import { getServerStudioConfig } from "@/lib/studio-config-server";
import { getLivePackages, getLiveSessionTypes } from "@/lib/catalog/live";
import { TermsContentView } from "@/components/TermsContentView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Terms & Conditions",
  description:
    "Full booking policy, 70% deposit schedule, family size tiers, punctuality, raw-files policy, and privacy terms for LamSparks Photography in Abuja.",
  path: "/terms",
});

export default async function TermsPage({
  searchParams,
}: {
  searchParams?: Promise<{ session?: string; location?: string }>;
}) {
  const sp = (await searchParams) || {};
  const [config, sessionsMap, packages] = await Promise.all([
    getServerStudioConfig(),
    getLiveSessionTypes(),
    getLivePackages(),
  ]);

  return (
    <>
      <Nav />
      <main className="flex-1 pt-24 sm:pt-28 pb-16 sm:pb-24 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-10">
          <span className="font-body text-xs uppercase tracking-[0.24em] text-gold font-bold block mb-2">
            LamSparks Photography · Policies &amp; Agreement
          </span>
          <h1 className="font-display text-4xl sm:text-5xl text-deep font-normal">
            Terms &amp; Conditions
          </h1>
          <p className="font-body text-xs text-muted mt-2">
            Version {config.termsVersion} · {config.contactPhone} · {config.contactEmail}
          </p>
        </div>

        <TermsContentView
          config={config}
          sessions={Object.values(sessionsMap)}
          packages={packages}
          initialSessionSlug={sp.session || "family"}
          initialLocation={sp.location || "studio"}
        />
      </main>
      <Footer />
    </>
  );
}
