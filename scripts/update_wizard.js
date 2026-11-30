
const fs = require("fs");
let code = fs.readFileSync("app/book/page.tsx", "utf8");

// 1. Initial Step & handleSelectSession
code = code.replace(
  "  // Step state: 1: Package, 2: Date & Time, 3: Your Details & Shoot Operability, 4: Deposit & Time Held\n  const [step, setStep] = useState(1);",
  "  const hasInitialSession = Boolean(searchParams.get(\"session\"));\n  // Step state: 1: Session, 2: Package, 3: Date & Time, 4: Your Details, 5: Deposit\n  const [step, setStep] = useState(hasInitialSession ? 2 : 1);"
);

code = code.replace(
  "  const monthName = useMemo(() => {\n    return currentCalendarDate.toLocaleString(\"en-US\", { month: \"long\", year: \"numeric\" });\n  }, [currentCalendarDate]);\n\n  // Create booking in database",
  "  const monthName = useMemo(() => {\n    return currentCalendarDate.toLocaleString(\"en-US\", { month: \"long\", year: \"numeric\" });\n  }, [currentCalendarDate]);\n\n  function handleSelectSession(slug: SessionTypeSlug) {\n    setSessionType(slug);\n    const pkgs = livePackages.filter((p) => p.sessionType === slug);\n    if (pkgs.length > 0) {\n      setPackageId(pkgs[0].id);\n    }\n    setStep(2);\n    if (typeof window !== \"undefined\") {\n      window.scrollTo({ top: 0, behavior: \"smooth\" });\n    }\n  }\n\n  // Create booking in database"
);

// 2. Calm Cancel Modal (Image 5 style)
const cancelTarget = `            {/* Cancel Modal */}
            {isCancelModalOpen && (
              <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
                <div className="bg-[#FDFBF8] max-w-md w-full rounded-3xl p-6 sm:p-8 border border-[#E5DECF] shadow-2xl space-y-5">
                  <div className="flex items-center gap-3 text-rose-700">
                    <AlertCircle className="w-6 h-6 shrink-0" />
                    <h3 className="font-serif text-2xl text-[#1A1410]">Cancel This Session?</h3>
                  </div>

                  <p className="text-xs sm:text-sm text-[#6E6359] leading-relaxed">
                    Are you sure you want to cancel your session with LamSparks? Releasing this slot will make it available for another client.
                  </p>

                  <div className="space-y-1.5">
                    <label className="block text-xs uppercase tracking-wider font-bold text-[#6E6359]">
                      Reason (Optional)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="e.g. Schedule conflict, travel dates changed..."
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      className="w-full p-3 rounded-xl border border-[#E5DECF] bg-[#F8F4EE] text-xs text-[#1A1410] focus:outline-none focus:border-[#C9A96E]"
                    />
                  </div>

                  <div className="pt-3 border-t border-[#E5DECF] flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setIsCancelModalOpen(false)}
                      className="px-5 py-2.5 rounded-full text-xs font-semibold text-[#1A1410] bg-[#F8F4EE] hover:bg-[#E5DECF] transition-colors"
                    >
                      Keep It (Safe)
                    </button>
                    <button
                      type="button"
                      disabled={isUpdatingBooking}
                      onClick={handleCancelBooking}
                      className="px-5 py-2.5 rounded-full bg-rose-700 hover:bg-rose-800 text-[#FDFBF8] text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
                    >
                      {isUpdatingBooking ? "Cancelling..." : "Yes, Cancel It"}
                    </button>
                  </div>
                </div>
              </div>
            )}`;

const cancelReplacement = `            {/* Cancel Modal (Calm, Bespoke Atelier Flow Inspired by Reference Image 5) */}
            {isCancelModalOpen && (
              <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
                <div className="bg-[#FDFBF8] max-w-lg w-full rounded-3xl p-7 sm:p-9 border border-[#E5DECF] shadow-2xl space-y-5">
                  <div>
                    <h3 className="font-serif text-2xl sm:text-3xl text-[#1A1410] font-normal tracking-tight uppercase">
                      Cancel This Session?
                    </h3>
                    <p className="text-xs sm:text-sm text-[#6E6359] mt-1.5 leading-relaxed">
                      Your time goes back on the calendar for someone else.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <input
                      type="text"
                      placeholder="Reason (optional)"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-[#E5DECF] bg-[#F8F4EE] text-xs sm:text-sm text-[#1A1410] placeholder:text-[#6E6359]/60 focus:bg-[#FDFBF8] focus:outline-none focus:border-[#C9A96E]"
                    />
                  </div>

                  <div className="pt-2 flex items-center gap-3">
                    <button
                      type="button"
                      disabled={isUpdatingBooking}
                      onClick={handleCancelBooking}
                      className="px-6 py-3 rounded-xl bg-[#C9A96E] hover:bg-[#b5955a] text-[#1A1410] text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50 shadow-sm"
                    >
                      {isUpdatingBooking ? "Cancelling..." : "Yes, cancel it"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCancelModalOpen(false)}
                      className="px-6 py-3 rounded-xl text-xs font-semibold text-[#1A1410] border border-[#E5DECF] bg-white hover:bg-[#F8F4EE] transition-colors"
                    >
                      Keep it
                    </button>
                  </div>
                </div>
              </div>
            )}`;

if (code.includes(cancelTarget)) {
  code = code.replace(cancelTarget, cancelReplacement);
  console.log("Replaced cancel modal!");
} else {
  console.log("Could not find exact cancelTarget");
}

fs.writeFileSync("app/book/page.tsx", code, "utf8");
