"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Clock,
  BarChart3,
  CheckCircle,
  CalendarCheck,
  Tag,
  Image as ImageIcon,
  Inbox,
  Calendar,
  FileText,
  Settings,
  LogOut,
  ArrowLeft,
  Menu,
  X,
} from "lucide-react";

interface StudioLayoutProps {
  children: React.ReactNode;
}

export default function StudioLayout({ children }: StudioLayoutProps) {
  const pathname = usePathname();
  const [currentUser, setCurrentUser] = useState<{ id: string; email: string; name: string; role: string } | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [pendingDepositsCount, setPendingDepositsCount] = useState<number>(0);
  const [inboxCount, setInboxCount] = useState<number>(0);

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => { if (data.authenticated) setCurrentUser(data.user); })
      .catch(() => {});

    fetch("/api/admin/deposits")
      .then((res) => res.json())
      .then((data) => { if (data.deposits) setPendingDepositsCount(data.deposits.length); })
      .catch(() => {});

    fetch("/api/admin/inbox")
      .then((res) => res.json())
      .then((data) => { if (Array.isArray(data.conversations)) setInboxCount(data.conversations.length); })
      .catch(() => {});
  }, [pathname]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/studio/login";
  }

  if (pathname === "/studio/login") {
    return <>{children}</>;
  }

  const navItems = [
    { href: "/studio", label: "Dashboard", icon: Clock },
    { href: "/studio/pipeline", label: "Pipeline", icon: BarChart3 },
    { href: "/studio/calendar", label: "Calendar", icon: Calendar },
    {
      href: "/studio/deposits",
      label: "Deposit Queue",
      icon: CheckCircle,
      badge: pendingDepositsCount > 0 ? pendingDepositsCount : undefined,
    },
    { href: "/studio/bookings", label: "Bookings", icon: CalendarCheck },
    { href: "/studio/services", label: "Services", icon: Tag },
    { href: "/studio/gallery", label: "Gallery", icon: ImageIcon },
    {
      href: "/studio/inbox",
      label: "Human Inbox",
      icon: Inbox,
      badge: inboxCount > 0 ? inboxCount : undefined,
    },
    { href: "/studio/content", label: "Site Content", icon: FileText },
    { href: "/studio/settings", label: "Settings", icon: Settings },
  ];

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="px-5 pt-6 pb-5 border-b border-gray-100">
        <div className="flex flex-col">
          <span className="font-display text-xl font-semibold text-[#111827] tracking-tight leading-none">
            LamSparks<span className="text-[#C9A96E]">.</span>
          </span>
          <span className="font-body text-[10px] uppercase tracking-[0.2em] text-gray-400 mt-0.5">Studio OS</span>
        </div>
        {currentUser && (
          <p className="font-body text-xs text-gray-500 mt-3">
            Hi, <span className="font-semibold text-[#111827]">{currentUser.name.split(" ")[0]}</span>
          </p>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto no-scrollbar">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/studio"
              ? pathname === "/studio"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setIsMobileMenuOpen(false)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-body text-sm transition-all ${
                isActive
                  ? "bg-[#111827] text-white font-semibold"
                  : "text-gray-600 hover:bg-gray-100 hover:text-[#111827]"
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? "text-[#C9A96E]" : "text-gray-400"
                  }`}
                />
                <span>{item.label}</span>
              </div>
              {item.badge && (
                <span className="min-w-[20px] h-5 px-1 rounded-full bg-[#C9A96E]/20 text-[#C9A96E] text-[10px] font-bold flex items-center justify-center">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Bottom Actions */}
      <div className="px-3 pb-5 pt-3 border-t border-gray-100 space-y-1">
        <div className="flex items-center gap-2 px-3 py-1.5 mb-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="font-body text-[11px] text-gray-400">Abuja Studio Active</span>
        </div>
        <Link
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg font-body text-sm text-gray-500 hover:bg-gray-100 hover:text-[#111827] transition-all"
        >
          <ArrowLeft className="w-4 h-4 text-gray-400" />
          <span>Back to Website</span>
        </Link>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg font-body text-sm text-red-500 hover:bg-red-50 transition-all text-left"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="h-screen w-full bg-[#F9FAFB] text-[#111827] flex overflow-hidden">

      {/* Mobile top bar */}
      <div className="md:hidden fixed top-0 left-0 right-0 z-40 h-14 bg-white border-b border-gray-200 flex items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <span className="font-display text-lg font-semibold text-[#111827] tracking-tight">
            LamSparks<span className="text-[#C9A96E]">.</span>
          </span>
          <span className="font-body text-[10px] uppercase tracking-widest text-gray-400">Studio</span>
        </div>
        <button
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          className="p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
          aria-label="Toggle navigation"
        >
          {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white shadow-2xl z-10 animate-in slide-in-from-left duration-200">
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-60 bg-white border-r border-gray-200 shrink-0 h-full flex-col select-none z-30">
        <SidebarContent />
      </aside>

      {/* Main content area */}
      <main className="flex-1 h-full overflow-y-auto overflow-x-hidden pt-14 md:pt-0">
        <div className="max-w-7xl mx-auto w-full p-5 sm:p-8">
          {children}
        </div>
      </main>
    </div>
  );
}
