"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Save, Check, Loader2, Sliders, Users, Plus, Trash2, Clock, Sparkles, Building2 } from "lucide-react";
import type { StudioConfig, FamilyPackageConfig, BookableSlotConfig } from "@/lib/studio-config";
import type { AddOnItem } from "@/lib/types";

export function PolicyAndPricingConfigPanel() {
  const [config, setConfig] = useState<StudioConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/config?_t=${Date.now()}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      const d = await res.json();
      if (!res.ok || !d.config) {
        throw new Error(d.error || "Failed to load studio configuration from Neon DB");
      }
      setConfig(d.config);
    } catch (e: any) {
      setErrorMsg(e.message || "Error loading config");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  async function handleSave() {
    if (!config) return;
    setSaving(true);
    setErrorMsg(null);
    setSavedBanner(null);
    try {
      const res = await fetch(`/api/admin/config?_t=${Date.now()}`, {
        method: "PUT",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save studio config");
      if (data.config) setConfig(data.config);
      setSavedBanner("Saved directly to Neon DB! Live site, /book, /terms, /contact & invoices now use these values.");
      setTimeout(() => setSavedBanner(null), 5000);
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setSaving(false);
    }
  }

  function addFamilyPackage() {
    if (!config) return;
    const nextPkg: FamilyPackageConfig = {
      id: `family-pkg-${Date.now()}`,
      name: "New Family Collection",
      softcopies: 6,
      outfitsText: "2 outfits",
      enlargement: null,
      priceTierA: 200000,
      priceTierB: 260000,
      badge: null,
      inclusions: ["6 edited softcopies", "2 outfits", config.rawFilesRule],
    };
    setConfig({
      ...config,
      family: { ...config.family, packages: [...config.family.packages, nextPkg] },
    });
  }

  function deleteFamilyPackage(idx: number) {
    if (!config) return;
    setConfig({
      ...config,
      family: {
        ...config.family,
        packages: config.family.packages.filter((_, i) => i !== idx),
      },
    });
  }

  function addSlot() {
    if (!config) return;
    const nextSlot: BookableSlotConfig = {
      id: "11:00",
      label: "11:00",
      period: "Morning",
    };
    setConfig({ ...config, bookableSlots: [...(config.bookableSlots || []), nextSlot] });
  }

  function addAddOn() {
    if (!config) return;
    const nextAddon: AddOnItem = {
      id: `addon-${Date.now()}`,
      sessionType: "all",
      name: "New Studio Add-On",
      price: 25000,
      kind: "flat",
      description: "",
    };
    setConfig({ ...config, addOns: [...(config.addOns || []), nextAddon] });
  }

  if (loading || !config) {
    return (
      <div className="bg-warm-white p-6 rounded-2xl border border-line flex items-center gap-2 text-xs text-muted">
        {loading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin text-gold" />
            <span>Loading primary Neon DB config...</span>
          </>
        ) : (
          <div className="text-rose-700">{errorMsg || "Unable to load studio config."}</div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-warm-white p-6 rounded-2xl border border-line shadow-sm space-y-8">
      {/* Header & Save */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-gold/20 text-gold flex items-center justify-center">
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-lg text-deep font-semibold">
              Primary Studio Config, Family Tiers &amp; Terms Source of Truth
            </h3>
            <p className="font-body text-xs text-muted">
              Full CRUD backed strictly by Neon DB. Changes immediately drive /book, /terms, /contact, /sessions, invoices &amp; emails.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-deep text-warm-white hover:bg-gold hover:text-deep text-xs font-semibold transition-all disabled:opacity-50 shrink-0"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>{saving ? "Saving to DB..." : "Save All Config to DB"}</span>
        </button>
      </div>

      {savedBanner && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* 1. FAMILY PACKAGES FULL CRUD */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-deep">
            <Users className="w-4 h-4 text-gold" />
            <span>Family Portrait Packages (Full CRUD)</span>
          </div>
          <button
            type="button"
            onClick={addFamilyPackage}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cream border border-line text-xs font-semibold text-deep hover:border-gold"
          >
            <Plus className="w-3.5 h-3.5 text-gold" />
            <span>Add Family Package</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {config.family.packages.map((pkg, idx) => (
            <div key={pkg.id} className="p-4 rounded-xl bg-cream/40 border border-line space-y-2.5 relative">
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={pkg.name}
                  onChange={(e) => {
                    const next = [...config.family.packages];
                    next[idx] = { ...next[idx], name: e.target.value };
                    setConfig({ ...config, family: { ...config.family, packages: next } });
                  }}
                  placeholder="Package Name"
                  className="font-display text-base font-semibold text-deep bg-transparent border-b border-transparent focus:border-gold outline-none flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => deleteFamilyPackage(idx)}
                  className="p-1 text-rose-600 hover:bg-rose-50 rounded-md"
                  title="Delete Family Package"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] uppercase font-mono text-muted block mb-0.5">Softcopies</label>
                  <input
                    type="number"
                    value={pkg.softcopies}
                    onChange={(e) => {
                      const next = [...config.family.packages];
                      next[idx] = { ...next[idx], softcopies: Number(e.target.value) || 0 };
                      setConfig({ ...config, family: { ...config.family, packages: next } });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-mono text-muted block mb-0.5">Outfits Text</label>
                  <input
                    type="text"
                    value={pkg.outfitsText}
                    onChange={(e) => {
                      const next = [...config.family.packages];
                      next[idx] = { ...next[idx], outfitsText: e.target.value };
                      setConfig({ ...config, family: { ...config.family, packages: next } });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] uppercase font-mono text-muted block mb-0.5">
                    {config.family.tierALabel || "Tier A"} (₦)
                  </label>
                  <input
                    type="number"
                    value={pkg.priceTierA}
                    onChange={(e) => {
                      const next = [...config.family.packages];
                      next[idx] = { ...next[idx], priceTierA: Number(e.target.value) || 0 };
                      setConfig({ ...config, family: { ...config.family, packages: next } });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono text-deep"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-mono text-muted block mb-0.5">
                    {config.family.tierBLabel || "Tier B"} (₦)
                  </label>
                  <input
                    type="number"
                    value={pkg.priceTierB}
                    onChange={(e) => {
                      const next = [...config.family.packages];
                      next[idx] = { ...next[idx], priceTierB: Number(e.target.value) || 0 };
                      setConfig({ ...config, family: { ...config.family, packages: next } });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono text-deep"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] uppercase font-mono text-muted block mb-0.5">Enlargement (Optional)</label>
                <input
                  type="text"
                  value={pkg.enlargement || ""}
                  onChange={(e) => {
                    const next = [...config.family.packages];
                    next[idx] = { ...next[idx], enlargement: e.target.value.trim() || null };
                    setConfig({ ...config, family: { ...config.family, packages: next } });
                  }}
                  placeholder="e.g. 18x24 frameless enlargement"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white"
                />
              </div>

              <div>
                <label className="text-[10px] uppercase font-mono text-muted block mb-0.5">Inclusions (one per line)</label>
                <textarea
                  rows={3}
                  value={(pkg.inclusions || []).join("\n")}
                  onChange={(e) => {
                    const next = [...config.family.packages];
                    next[idx] = {
                      ...next[idx],
                      inclusions: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean),
                    };
                    setConfig({ ...config, family: { ...config.family, packages: next } });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white text-[11px]"
                />
              </div>
            </div>
          ))}
        </div>

        {/* Tier Boundaries & Family Fees */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs pt-2">
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Tier A Min–Max</label>
            <div className="flex gap-1">
              <input
                type="number"
                value={config.family.tierAMin}
                onChange={(e) =>
                  setConfig({ ...config, family: { ...config.family, tierAMin: Number(e.target.value) || 2 } })
                }
                className="w-1/2 px-2 py-1.5 rounded-lg border border-line bg-white font-mono"
              />
              <input
                type="number"
                value={config.family.tierAMax}
                onChange={(e) =>
                  setConfig({ ...config, family: { ...config.family, tierAMax: Number(e.target.value) || 7 } })
                }
                className="w-1/2 px-2 py-1.5 rounded-lg border border-line bg-white font-mono"
              />
            </div>
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Tier B Min–Max</label>
            <div className="flex gap-1">
              <input
                type="number"
                value={config.family.tierBMin}
                onChange={(e) =>
                  setConfig({ ...config, family: { ...config.family, tierBMin: Number(e.target.value) || 8 } })
                }
                className="w-1/2 px-2 py-1.5 rounded-lg border border-line bg-white font-mono"
              />
              <input
                type="number"
                value={config.family.tierBMax}
                onChange={(e) =>
                  setConfig({ ...config, family: { ...config.family, tierBMax: Number(e.target.value) || 15 } })
                }
                className="w-1/2 px-2 py-1.5 rounded-lg border border-line bg-white font-mono"
              />
            </div>
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Home Abuja (₦)</label>
            <input
              type="number"
              value={config.family.homeAbujaLogisticsFee}
              onChange={(e) =>
                setConfig({
                  ...config,
                  family: { ...config.family, homeAbujaLogisticsFee: Number(e.target.value) || 0 },
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Extra Pic 2–7 (₦)</label>
            <input
              type="number"
              value={config.family.extraPictureTierAFee}
              onChange={(e) =>
                setConfig({
                  ...config,
                  family: { ...config.family, extraPictureTierAFee: Number(e.target.value) || 0 },
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Extra Pic 8–15 (₦)</label>
            <input
              type="number"
              value={config.family.extraPictureTierBFee}
              onChange={(e) =>
                setConfig({
                  ...config,
                  family: { ...config.family, extraPictureTierBFee: Number(e.target.value) || 0 },
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Same-Tier Extra Person (₦)</label>
            <input
              type="number"
              value={config.family.additionalPersonSameTierFee}
              onChange={(e) =>
                setConfig({
                  ...config,
                  family: { ...config.family, additionalPersonSameTierFee: Number(e.target.value) || 0 },
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono"
            />
          </div>
        </div>
      </div>

      {/* 2. TERMS, DEPOSIT, TIMING & POLICY RULES */}
      <div className="space-y-3 pt-4 border-t border-line text-xs">
        <span className="text-[11px] font-bold uppercase tracking-wider text-deep block">
          Booking Rules, Punctuality &amp; Terms Clause Controls
        </span>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Deposit (%)</label>
            <input
              type="number"
              min={1}
              max={100}
              value={config.depositPercent}
              onChange={(e) => {
                const dep = Math.min(100, Math.max(1, Number(e.target.value) || 70));
                setConfig({ ...config, depositPercent: dep, balancePercent: 100 - dep });
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Hold Window (hrs)</label>
            <input
              type="number"
              value={config.holdHours}
              onChange={(e) => setConfig({ ...config, holdHours: Number(e.target.value) || 20 })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Reschedule Notice (hrs)</label>
            <input
              type="number"
              value={config.rescheduleNoticeHours}
              onChange={(e) => setConfig({ ...config, rescheduleNoticeHours: Number(e.target.value) || 48 })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Grace Period (mins)</label>
            <input
              type="number"
              value={config.gracePeriodMinutes}
              onChange={(e) => setConfig({ ...config, gracePeriodMinutes: Number(e.target.value) || 30 })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Lateness Fee (₦)</label>
            <input
              type="number"
              value={config.latenessFeeAmount}
              onChange={(e) => setConfig({ ...config, latenessFeeAmount: Number(e.target.value) || 0 })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Terms Version</label>
            <input
              type="text"
              value={config.termsVersion}
              onChange={(e) => setConfig({ ...config, termsVersion: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-line bg-white font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Studio Location Notice (Booked &amp; Terms)</label>
            <input
              type="text"
              value={config.studioLocationNote}
              onChange={(e) => setConfig({ ...config, studioLocationNote: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Raw Files Clause (Summary &amp; Terms)</label>
            <input
              type="text"
              value={config.rawFilesRule}
              onChange={(e) => setConfig({ ...config, rawFilesRule: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <label className="flex items-center gap-2 p-3 rounded-xl bg-cream/40 border border-line cursor-pointer">
            <input
              type="checkbox"
              checked={config.latenessFeePerHour}
              onChange={(e) => setConfig({ ...config, latenessFeePerHour: e.target.checked })}
            />
            <span>Lateness fee billed per hour</span>
          </label>

          <div className="p-3 rounded-xl bg-cream/40 border border-line space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.expressDeliveryEnabled}
                onChange={(e) => setConfig({ ...config, expressDeliveryEnabled: e.target.checked })}
              />
              <span>Enable Express Delivery</span>
            </label>
            {config.expressDeliveryEnabled && (
              <input
                type="number"
                value={config.expressDeliveryFee}
                onChange={(e) => setConfig({ ...config, expressDeliveryFee: Number(e.target.value) || 0 })}
                placeholder="Express Fee (₦)"
                className="w-full px-2.5 py-1 rounded-lg border border-line bg-white font-mono"
              />
            )}
          </div>

          <div className="p-3 rounded-xl bg-cream/40 border border-line space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.privacyFeeEnabled}
                onChange={(e) => setConfig({ ...config, privacyFeeEnabled: e.target.checked })}
              />
              <span>Enable Image Privacy Fee</span>
            </label>
            {config.privacyFeeEnabled && (
              <input
                type="number"
                value={config.privacyFeeAmount}
                onChange={(e) => setConfig({ ...config, privacyFeeAmount: Number(e.target.value) || 0 })}
                placeholder="Privacy Fee (₦)"
                className="w-full px-2.5 py-1 rounded-lg border border-line bg-white font-mono"
              />
            )}
          </div>
        </div>
      </div>

      {/* 3. CONTACT & BANK DETAILS */}
      <div className="space-y-3 pt-4 border-t border-line text-xs">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-deep">
          <Building2 className="w-4 h-4 text-gold" />
          <span>Contact &amp; Settlement Bank Details</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Contact Email</label>
            <input
              type="email"
              value={config.contactEmail}
              onChange={(e) => setConfig({ ...config, contactEmail: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Contact Phone</label>
            <input
              type="text"
              value={config.contactPhone}
              onChange={(e) => setConfig({ ...config, contactPhone: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">WhatsApp Number</label>
            <input
              type="text"
              value={config.contactWhatsapp}
              onChange={(e) => setConfig({ ...config, contactWhatsapp: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-line bg-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Bank Name</label>
            <input
              type="text"
              value={config.bankDetails.bankName}
              onChange={(e) =>
                setConfig({ ...config, bankDetails: { ...config.bankDetails, bankName: e.target.value } })
              }
              className="w-full px-3 py-2 rounded-lg border border-line bg-white"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Account Number</label>
            <input
              type="text"
              value={config.bankDetails.accountNumber}
              onChange={(e) =>
                setConfig({ ...config, bankDetails: { ...config.bankDetails, accountNumber: e.target.value } })
              }
              className="w-full px-3 py-2 rounded-lg border border-line bg-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-mono text-muted block mb-1">Account Name</label>
            <input
              type="text"
              value={config.bankDetails.accountName}
              onChange={(e) =>
                setConfig({ ...config, bankDetails: { ...config.bankDetails, accountName: e.target.value } })
              }
              className="w-full px-3 py-2 rounded-lg border border-line bg-white"
            />
          </div>
        </div>
      </div>

      {/* 4. BOOKABLE TIME SLOTS (FULL CRUD) */}
      <div className="space-y-3 pt-4 border-t border-line text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-deep">
            <Clock className="w-4 h-4 text-gold" />
            <span>Bookable Time Slots ({config.bookableSlots.length})</span>
          </div>
          <button
            type="button"
            onClick={addSlot}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-cream border border-line font-semibold hover:border-gold"
          >
            <Plus className="w-3.5 h-3.5 text-gold" />
            <span>Add Slot</span>
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {config.bookableSlots.map((slot, sIdx) => (
            <div key={`${slot.id}-${sIdx}`} className="p-2.5 rounded-xl bg-cream/40 border border-line space-y-1.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={slot.label}
                  onChange={(e) => {
                    const next = [...config.bookableSlots];
                    next[sIdx] = { ...next[sIdx], id: e.target.value, label: e.target.value };
                    setConfig({ ...config, bookableSlots: next });
                  }}
                  placeholder="e.g. 10:00"
                  className="w-full px-2 py-1 rounded border border-line bg-white font-mono font-bold"
                />
                <button
                  type="button"
                  onClick={() =>
                    setConfig({
                      ...config,
                      bookableSlots: config.bookableSlots.filter((_, i) => i !== sIdx),
                    })
                  }
                  className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                  title="Delete Slot"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="text"
                value={slot.period}
                onChange={(e) => {
                  const next = [...config.bookableSlots];
                  next[sIdx] = { ...next[sIdx], period: e.target.value };
                  setConfig({ ...config, bookableSlots: next });
                }}
                placeholder="Morning / Midday / Afternoon"
                className="w-full px-2 py-1 rounded border border-line bg-white text-[11px]"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 5. SESSION ADD-ONS (FULL CRUD) */}
      <div className="space-y-3 pt-4 border-t border-line text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-deep">
            <Sparkles className="w-4 h-4 text-gold" />
            <span>Session Add-Ons ({(config.addOns || []).length})</span>
          </div>
          <button
            type="button"
            onClick={addAddOn}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-cream border border-line font-semibold hover:border-gold"
          >
            <Plus className="w-3.5 h-3.5 text-gold" />
            <span>Add Add-On</span>
          </button>
        </div>

        <div className="space-y-2">
          {(config.addOns || []).map((addon, aIdx) => (
            <div key={addon.id || aIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl bg-cream/30 border border-line items-center">
              <input
                type="text"
                value={addon.sessionType}
                onChange={(e) => {
                  const next = [...config.addOns];
                  next[aIdx] = { ...next[aIdx], sessionType: e.target.value };
                  setConfig({ ...config, addOns: next });
                }}
                placeholder="session slug"
                className="sm:col-span-2 px-2 py-1 rounded border border-line bg-white font-mono text-[11px]"
              />
              <input
                type="text"
                value={addon.name}
                onChange={(e) => {
                  const next = [...config.addOns];
                  next[aIdx] = { ...next[aIdx], name: e.target.value };
                  setConfig({ ...config, addOns: next });
                }}
                placeholder="Add-on Name"
                className="sm:col-span-4 px-2 py-1 rounded border border-line bg-white font-semibold"
              />
              <input
                type="number"
                value={addon.price}
                onChange={(e) => {
                  const next = [...config.addOns];
                  next[aIdx] = { ...next[aIdx], price: Number(e.target.value) || 0 };
                  setConfig({ ...config, addOns: next });
                }}
                placeholder="Price (₦)"
                className="sm:col-span-2 px-2 py-1 rounded border border-line bg-white font-mono"
              />
              <input
                type="text"
                value={addon.kind}
                onChange={(e) => {
                  const next = [...config.addOns];
                  next[aIdx] = { ...next[aIdx], kind: e.target.value as any };
                  setConfig({ ...config, addOns: next });
                }}
                placeholder="flat | per_image"
                className="sm:col-span-3 px-2 py-1 rounded border border-line bg-white font-mono text-[11px]"
              />
              <div className="sm:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    setConfig({
                      ...config,
                      addOns: config.addOns.filter((_, i) => i !== aIdx),
                    })
                  }
                  className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                  title="Delete Add-On"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
