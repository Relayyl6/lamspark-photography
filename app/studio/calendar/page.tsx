"use client";

import React, { useState } from "react";
import { StudioCalendarManager } from "@/components/studio/StudioCalendarManager";
import { ContentCalendar } from "@/components/studio/ContentCalendar";
import { Calendar, Sparkles } from "lucide-react";

export default function CalendarPage() {
  const [activeTab, setActiveTab] = useState<"studio" | "social">("studio");

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Mode Switcher Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#111827] tracking-tight">
            {activeTab === "studio" ? "Calendar & Schedule" : "Social Content Planner"}
          </h1>
          <p className="font-body text-xs sm:text-sm text-gray-500 mt-1">
            {activeTab === "studio"
              ? "Lock slots for off-site or walk-in clients, manage appointments, or block studio unavailable hours."
              : "Schedule social campaigns and studio editorial releases across platforms."}
          </p>
        </div>

        <div className="flex items-center p-1 bg-white rounded-xl border border-gray-200 text-xs font-body font-medium self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("studio")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all ${
              activeTab === "studio"
                ? "bg-[#111827] text-white font-semibold"
                : "text-gray-500 hover:text-[#111827]"
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Studio Schedule</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("social")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all ${
              activeTab === "social"
                ? "bg-[#111827] text-white font-semibold"
                : "text-gray-500 hover:text-[#111827]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Social Planner</span>
          </button>
        </div>
      </div>

      {activeTab === "studio" ? <StudioCalendarManager /> : <ContentCalendar />}
    </div>
  );
}
