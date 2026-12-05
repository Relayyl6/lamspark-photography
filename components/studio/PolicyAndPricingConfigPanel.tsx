"use client";

import React, { useState, useEffect } from "react";
import { Save, Check, Loader2, Sliders, Users, ShieldCheck } from "lucide-react";
import { DEFAULT_STUDIO_CONFIG, type StudioConfig } from "@/lib/studio-config";

export function PolicyAndPricingConfigPanel() {
  const [config, setConfig] = useState<StudioConfig>(DEFAULT_STUDIO_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/config")
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.config) setConfig(d.config);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    setSaving(true);
    setSavedBanner(null);
    try {
      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save studio config");
      if (data.config) setConfig(data.config);
      setSavedBanner("Saved to Neon! Live booking flow, Terms page & invoices updated immediately.");
      setTimeout(() => setSavedBanner(null), 5000);
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="bg-warm-white p-6 rounded-2xl border border-line flex items-center gap-2 text-xs text-muted">
        <Loader2 className="w-4 h-4 animate-spin text-gold" />
        <span>Loading studio pricing &amp; policy config...</span>
      </div>
    );
  }

  return (
    <div className="bg-warm-white p-6 rounded-2xl border border-line shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-gold/20 text-gold flex items-center justify-center">
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-lg text-deep font-semibold">
              Family Tiers, Booking Policies &amp; Terms Config
            </h3>
            <p className="font-body text-xs text-muted">
              Values edited here automatically update /book, /sessions, invoices, and the dynamic /terms page.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-deep text-warm-white hover:bg-gold hover:text-deep text-xs font-semibold transition-all disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>{saving ? "Saving..." : "Save Policy & Pricing Config"}</span>
        </button>
      </div>

      {savedBanner && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {/* Family Packages Matrix */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-deep">
          <Users className="w-4 h-4 text-gold" />
          <span>Family Portrait Tiered Pricing (₦)</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {config.family.packages.map((pkg, idx) => (
            <div key={pkg.id} className="p-4 rounded-xl bg-cream/40 border border-line space-y-2.5">
              <div className="font-display text-base font-semibold text-deep">{pkg.name}</div>
              <div className="text-[11px] text-muted">
                {pkg.softcopies} softcopies · {pkg.outfitsText}
                {pkg.enlargement ? ` · ${pkg.enlargement}` : ""}
              </div>
              <div>
                <label className="text-[10px] uppercase font-mono text-muted block mb-1">
                  Family of 2–7 (₦)
                </label>
                <input
                  type="number"
                  value={pkg.priceTierA}
                  onChange={(e) => {
                    const next = [...config.family.packages];
                    next[idx] = { ...next[idx], priceTierA: Number(e.target.value) || 0 };
                    setConfig({ ...config, family: { ...config.family, packages: next } });
                  }}
                  className="w-full px-3 py-1.5 rounded-lg border border-line bg-white font-mono text-deep"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase font-mono text-muted block mb-1">
                  Family of 8–15 (₦)
                </label>
                <input
                  type="number"
                  value={pkg.priceTierB}
                  onChange={(e) => {
                    const next = [...config.family.packages];
                    next[idx] = { ...next[idx], priceTierB: Number(e.target.value) || 0 };
                    setConfig({ ...config, family: { ...config.family, packages: next } });
                  }}
                  className="w-full px-3 py-1.5 rounded-lg border border-line bg-white font-mono text-deep"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add-ons & Operational Rules */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-2 border-t border-line">
        <div>
          <label className="text-[10px] uppercase font-mono text-muted block mb-1">
            Home Abuja Logistics (₦)
          </label>
          <input
            type="number"
            value={config.family.homeAbujaLogisticsFee}
            onChange={(e) =>
              setConfig({
                ...config,
                family: { ...config.family, homeAbujaLogisticsFee: Number(e.target.value) || 0 },
              })
            }
            className="w-full px-3 py-2 rounded-lg border border-line bg-white font-mono text-deep"
          />
        </div>
        <div>
          <label className="text-[10px] uppercase font-mono text-muted block mb-1">
            Extra Pic 2–7 Tier (₦)
          </label>
          <input
            type="number"
            value={config.family.extraPictureTierAFee}
            onChange={(e) =>
              setConfig({
                ...config,
                family: { ...config.family, extraPictureTierAFee: Number(e.target.value) || 0 },
              })
            }
            className="w-full px-3 py-2 rounded-lg border border-line bg-white font-mono text-deep"
          />
        </div>
        <div>
          <label className="text-[10px] uppercase font-mono text-muted block mb-1">
            Extra Pic 8–15 Tier (₦)
          </label>
          <input
            type="number"
            value={config.family.extraPictureTierBFee}
            onChange={(e) =>
              setConfig({
                ...config,
                family: { ...config.family, extraPictureTierBFee: Number(e.target.value) || 0 },
              })
            }
            className="w-full px-3 py-2 rounded-lg border border-line bg-white font-mono text-deep"
          />
        </div>
        <div>
          <label className="text-[10px] uppercase font-mono text-muted block mb-1">
            Extra Person Same Tier (₦)
          </label>
          <input
            type="number"
            value={config.family.additionalPersonSameTierFee}
            onChange={(e) =>
              setConfig({
                ...config,
                family: { ...config.family, additionalPersonSameTierFee: Number(e.target.value) || 0 },
              })
            }
            className="w-full px-3 py-2 rounded-lg border border-line bg-white font-mono text-deep"
          />
        </div>
      </div>

      {/* Policy & Contact Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-2 border-t border-line">
        <div className="sm:col-span-2">
          <label className="text-[10px] uppercase font-mono text-muted block mb-1">
            Contact Email (/contact &amp; Reply-To)
          </label>
          <input
            type="email"
            value={config.contactEmail}
            onChange={(e) => setConfig({ ...config, contactEmail: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-line bg-white text-deep"
          />
        </div>
        <div>
          <label className="text-[10px] uppercase font-mono text-muted block mb-1">
            Lateness Fee (₦)
          </label>
          <input
            type="number"
            value={config.latenessFeeAmount}
            onChange={(e) => setConfig({ ...config, latenessFeeAmount: Number(e.target.value) || 0 })}
            className="w-full px-3 py-2 rounded-lg border border-line bg-white font-mono text-deep"
          />
        </div>
        <div>
          <label className="text-[10px] uppercase font-mono text-muted block mb-1">
            Terms Version
          </label>
          <input
            type="text"
            value={config.termsVersion}
            onChange={(e) => setConfig({ ...config, termsVersion: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-line bg-white font-mono text-deep"
          />
        </div>
      </div>

      {/* Feature Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-line">
        <label className="flex items-center gap-2.5 p-3 rounded-xl bg-cream/40 border border-line cursor-pointer">
          <input
            type="checkbox"
            checked={config.latenessFeePerHour}
            onChange={(e) => setConfig({ ...config, latenessFeePerHour: e.target.checked })}
          />
          <span>Lateness fee billed per hour (default: flat)</span>
        </label>

        <label className="flex items-center gap-2.5 p-3 rounded-xl bg-cream/40 border border-line cursor-pointer">
          <input
            type="checkbox"
            checked={config.expressDeliveryEnabled}
            onChange={(e) => setConfig({ ...config, expressDeliveryEnabled: e.target.checked })}
          />
          <span>Enable Express / Rush Delivery (off by default)</span>
        </label>

        <label className="flex items-center gap-2.5 p-3 rounded-xl bg-cream/40 border border-line cursor-pointer">
          <input
            type="checkbox"
            checked={config.privacyFeeEnabled}
            onChange={(e) => setConfig({ ...config, privacyFeeEnabled: e.target.checked })}
          />
          <span>Enable Image Privacy Fee (off / ₦0 by default)</span>
        </label>
      </div>
    </div>
  );
}
