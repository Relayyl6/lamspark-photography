"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import { PhilosophyGallery } from "@/components/PhilosophyGallery";
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Twitter,
} from "lucide-react";

interface ConciergeContent {
  phone: string;
  email: string;
  whatsapp: string;
  address: string;
  hours: string;
}

export default function ContactPage() {
  const [content, setContent] = useState<ConciergeContent>({
    phone: "",
    email: "",
    whatsapp: "",
    address: "",
    hours: "",
  });
  const [philosophyPhotos, setPhilosophyPhotos] = useState<any[]>([]);

  // Hydrate strictly from Neon DB (/api/content & /api/config)
  useEffect(() => {
    Promise.all([
      fetch(`/api/content?_t=${Date.now()}`, { cache: "no-store" }).then((res) => res.json()).catch(() => null),
      fetch(`/api/config?_t=${Date.now()}`, { cache: "no-store" }).then((res) => res.json()).catch(() => null),
    ]).then(([contentData, configData]) => {
      const c = contentData?.success && contentData?.content ? contentData.content : {};
      const cfg = configData?.success && configData?.config ? configData.config : {};
      setContent({
        phone: cfg.contactPhone || c.concierge_phone_primary || "",
        email: cfg.contactEmail || c.concierge_email || "",
        whatsapp: cfg.contactWhatsapp || c.concierge_whatsapp || cfg.contactPhone || "",
        address: cfg.studioLocationNote || c.studio_address || "",
        hours: cfg.hoursDisplay || c.studio_hours || "",
      });
      if (Array.isArray(c.philosophy_photos) && c.philosophy_photos.length > 0) {
        setPhilosophyPhotos(c.philosophy_photos);
      }
    });
  }, []);

  const cleanWhatsappDigits = content.whatsapp.replace(/\D/g, "");
  const whatsappUrl = cleanWhatsappDigits
    ? `https://wa.me/${cleanWhatsappDigits}?text=${encodeURIComponent(
        "Hello LamSparks Concierge, I would like to inquire regarding portrait reservations."
      )}`
    : "#";

  const directNoteUrl = content.email
    ? `mailto:${content.email}?subject=${encodeURIComponent(
        "Atelier Milestone Inquiry — LamSparks Concierge"
      )}&body=${encodeURIComponent(
        "Hello LamSparks Concierge,\n\nI would like to inquire about reserving a milestone portrait session.\n\nPreferred Month/Date:\nSession Type:\nGuest Count:\n\nThank you!"
      )}`
    : "#";

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-deep flex flex-col selection:bg-gold/25 selection:text-deep overflow-x-clip">
      <Nav />

      <main className="flex-1 pt-24 sm:pt-32 pb-16 sm:pb-24 max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 space-y-12 sm:space-y-16">
        <div className="max-w-3xl space-y-3 reveal-down">
          <span className="font-body text-xs uppercase tracking-[0.24em] text-gold font-semibold block">
            Abuja Concierge &amp; Direct Desk
          </span>
          <h1 className="font-display text-4xl sm:text-6xl text-deep font-normal leading-tight">
            Reach Osemene Directly
          </h1>
          <p className="font-body text-sm sm:text-base text-brown/85 max-w-xl leading-relaxed">
            Whether you are planning a multi-generation family portrait, need a quote for 16+ people, or prefer to message before booking, connect directly below.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
          <div className="p-6 sm:p-8 rounded-3xl bg-warm-white border border-line shadow-editorial space-y-5">
            <div className="space-y-1">
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-gold font-bold block">
                Direct Channels
              </span>
              <h2 className="font-display text-2xl text-deep">Studio Desk &amp; Hours</h2>
            </div>

            <div className="space-y-4 text-sm font-body text-brown">
              <div className="flex items-start gap-3">
                <Mail className="w-4 h-4 text-gold shrink-0 mt-1" />
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted block">Email</span>
                  <a href={content.email ? `mailto:${content.email}` : undefined} className="font-semibold text-deep hover:text-gold break-all">
                    {content.email || "Loading..."}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Phone className="w-4 h-4 text-gold shrink-0 mt-1" />
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted block">Phone &amp; WhatsApp</span>
                  <a href={content.phone ? `tel:${content.phone.replace(/\s+/g, "")}` : undefined} className="font-semibold text-deep hover:text-gold">
                    {content.phone || "Loading..."}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-gold shrink-0 mt-1" />
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted block">Locations</span>
                  <span className="text-deep">{content.address || "Abuja, FCT, Nigeria"}</span>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-gold shrink-0 mt-1" />
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted block">Hours</span>
                  <span className="text-deep">{content.hours || "Mon – Sat · WAT"}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-8 rounded-3xl bg-deep text-warm-white shadow-editorial flex flex-col justify-between space-y-6">
            <div className="space-y-2">
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-gold font-bold block">
                Prefer Messaging First?
              </span>
              <h2 className="font-display text-2xl sm:text-3xl text-warm-white">
                Message Instead of Booking
              </h2>
              <p className="text-xs sm:text-sm text-warm-white/80 leading-relaxed">
                Have questions on outfits, home logistics outside Abuja, large groups over 15, or dates before placing a deposit? Send a message directly.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-gold text-deep font-body text-xs uppercase tracking-wider font-bold hover:bg-warm-white transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp Osemene</span>
              </a>
              <a
                href={directNoteUrl}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full border border-warm-white/30 text-warm-white hover:bg-warm-white/10 font-body text-xs uppercase tracking-wider font-semibold transition-colors"
              >
                <Mail className="w-4 h-4" />
                <span>Email Studio</span>
              </a>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-line/60">
          <div className="flex items-center gap-3">
            <a
              href="https://instagram.com/lamsparksphotography"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-brown hover:text-gold"
            >
              <Instagram className="w-4 h-4" />
              <span>@lamsparksphotography</span>
            </a>
            <a
              href="https://x.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-brown hover:text-gold"
            >
              <Twitter className="w-4 h-4" />
              <span>X</span>
            </a>
          </div>
          <Link
            href="/book"
            className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-deep hover:text-gold"
          >
            <span>Ready to reserve a slot? Book online</span>
            <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>

        {philosophyPhotos.length > 0 && <PhilosophyGallery initialPhotos={philosophyPhotos} />}
      </main>
    </div>
  );
}
