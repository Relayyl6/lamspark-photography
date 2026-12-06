"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import {
  ArrowUpRight,
  CheckCircle2,
  Instagram,
  Loader2,
  Mail,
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
  studioName: string;
}

interface GalleryFrame {
  id: string;
  num: string;
  src: string;
  alt: string;
}

const FALLBACK_FRAMES: GalleryFrame[] = [
  { id: "f1", num: "01", src: "/images/client/corporate_1.webp", alt: "Executive portrait — LamSparks" },
  { id: "f2", num: "02", src: "/images/client/weddings_3.webp", alt: "Maternity portrait — LamSparks" },
  { id: "f3", num: "03", src: "/images/client/weddings_1.webp", alt: "Signature editorial portrait — LamSparks" },
  { id: "f4", num: "04", src: "/images/client/corporate_3.webp", alt: "Family heirloom portrait — LamSparks" },
  { id: "f5", num: "05", src: "/images/client/events_1.webp", alt: "Celebration story — LamSparks" },
];

export default function ContactPage() {
  const [content, setContent] = useState<ConciergeContent>({
    phone: "",
    email: "",
    whatsapp: "",
    address: "",
    hours: "",
    studioName: "LamSparks Photography",
  });
  const [frames, setFrames] = useState<GalleryFrame[]>(FALLBACK_FRAMES);

  // Form State
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Hydrate strictly from Neon DB (/api/content, /api/config & /api/portfolio)
  useEffect(() => {
    Promise.all([
      fetch(`/api/content?_t=${Date.now()}`, { cache: "no-store" })
        .then((res) => res.json())
        .catch(() => null),
      fetch(`/api/config?_t=${Date.now()}`, { cache: "no-store" })
        .then((res) => res.json())
        .catch(() => null),
    ]).then(([contentData, configData]) => {
      const c = contentData?.success && contentData?.content ? contentData.content : {};
      const cfg = configData?.success && configData?.config ? configData.config : {};
      setContent({
        phone: cfg.contactPhone || c.concierge_phone_primary || "",
        email: cfg.contactEmail || c.concierge_email || "",
        whatsapp: cfg.contactWhatsapp || c.concierge_whatsapp || cfg.contactPhone || "",
        address: cfg.studioLocationNote || c.studio_address || "",
        hours: cfg.hoursDisplay || c.studio_hours || "",
        studioName: cfg.studioName || "LamSparks Photography",
      });

      const rawPhotos = Array.isArray(c.philosophy_photos) ? c.philosophy_photos : [];
      if (rawPhotos.length >= 5) {
        setFrames(
          rawPhotos.slice(0, 5).map((p: any, i: number) => ({
            id: String(p.id || i),
            num: String(i + 1).padStart(2, "0"),
            src: String(p.src || FALLBACK_FRAMES[i].src),
            alt: String(p.alt || p.title || FALLBACK_FRAMES[i].alt),
          }))
        );
      }
    });
  }, []);

  const cleanWhatsappDigits = content.whatsapp.replace(/\D/g, "");
  const whatsappUrl = cleanWhatsappDigits
    ? `https://wa.me/${cleanWhatsappDigits}?text=${encodeURIComponent(
        "Hello LamSparks Studio, I would like to connect regarding a session."
      )}`
    : "#";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) {
      setErrorMsg("Please fill in your name, email address, and message.");
      return;
    }
    setSending(true);
    setErrorMsg(null);
    setSentMessage(null);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          message: message.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not send message.");
      }
      setSentMessage(data.message || "Your message has been delivered to Osemene.");
      setName("");
      setEmail("");
      setMessage("");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to send message.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#141414] flex flex-col selection:bg-gold/25 selection:text-deep overflow-x-clip">
      <Nav />

      <main className="flex-1 w-full pt-28 sm:pt-36 pb-20 relative">
        {/* Top Hero + Stepped 01–05 Editorial Showcase */}
        <section className="relative w-full px-4 sm:px-6 lg:px-10 max-w-7xl mx-auto">
          {/* Oversized Architectural Watermark Behind Stepped Images */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-x-0 top-14 sm:top-20 flex justify-center overflow-hidden z-0"
          >
            <span className="font-headline uppercase text-[20vw] sm:text-[15vw] lg:text-[13vw] leading-[0.82] tracking-tight text-[#1A1410]/[0.04] whitespace-nowrap">
              THE STUDIO
            </span>
          </div>

          {/* Centered Condensed Display Heading */}
          <div className="relative z-10 text-center max-w-3xl mx-auto mb-10 sm:mb-14">
            <h1 className="font-headline uppercase tracking-tight text-[#141414] text-4xl sm:text-6xl lg:text-7xl leading-[0.95]">
              CONNECT WITH
              <br />
              OUR STUDIO
            </h1>
          </div>

          {/* DESKTOP (md+): Symmetrical 5-Photo Stepped Showcase on Shared Bottom Baseline */}
          <div className="relative z-10 hidden md:flex items-end justify-center gap-3 lg:gap-5 w-full">
            {/* 01 - Outer Left (Smallest) */}
            <div className="w-[15%] shrink-0 space-y-1.5">
              <span className="block text-[10px] font-mono text-[#141414]/65 tracking-wider">
                {frames[0].num}
              </span>
              <div className="aspect-[3/3.8] w-full overflow-hidden bg-[#ECE6DC]">
                <img
                  src={frames[0].src}
                  alt={frames[0].alt}
                  className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                />
              </div>
            </div>

            {/* 02 - Inner Left (Medium) */}
            <div className="w-[19%] shrink-0 space-y-1.5">
              <span className="block text-[10px] font-mono text-[#141414]/65 tracking-wider">
                {frames[1].num}
              </span>
              <div className="aspect-[3/3.9] w-full overflow-hidden bg-[#ECE6DC]">
                <img
                  src={frames[1].src}
                  alt={frames[1].alt}
                  className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                />
              </div>
            </div>

            {/* 03 - Centerpiece (Largest) */}
            <div className="w-[29%] shrink-0 space-y-1.5">
              <span className="block text-[10px] font-mono text-[#141414]/75 tracking-wider text-center">
                {frames[2].num}
              </span>
              <div className="aspect-[4/4.3] w-full overflow-hidden bg-[#ECE6DC]">
                <img
                  src={frames[2].src}
                  alt={frames[2].alt}
                  className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                />
              </div>
            </div>

            {/* 04 - Inner Right (Medium) */}
            <div className="w-[19%] shrink-0 space-y-1.5">
              <span className="block text-[10px] font-mono text-[#141414]/65 tracking-wider text-right">
                {frames[3].num}
              </span>
              <div className="aspect-[3/3.9] w-full overflow-hidden bg-[#ECE6DC]">
                <img
                  src={frames[3].src}
                  alt={frames[3].alt}
                  className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                />
              </div>
            </div>

            {/* 05 - Outer Right (Smallest) */}
            <div className="w-[15%] shrink-0 space-y-1.5">
              <span className="block text-[10px] font-mono text-[#141414]/65 tracking-wider text-right">
                {frames[4].num}
              </span>
              <div className="aspect-[3/3.8] w-full overflow-hidden bg-[#ECE6DC]">
                <img
                  src={frames[4].src}
                  alt={frames[4].alt}
                  className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                />
              </div>
            </div>
          </div>

          {/* MOBILE (< md): Stepped Symmetrical Stack (Center Hero + Paired Tiers) */}
          <div className="relative z-10 md:hidden space-y-3">
            {/* Hero 03 */}
            <div className="space-y-1">
              <span className="block text-[10px] font-mono text-[#141414]/70 text-center tracking-wider">
                {frames[2].num}
              </span>
              <div className="aspect-[4/4.1] w-full overflow-hidden bg-[#ECE6DC]">
                <img src={frames[2].src} alt={frames[2].alt} className="w-full h-full object-cover" />
              </div>
            </div>

            {/* Stepped Tier 02 & 04 */}
            <div className="grid grid-cols-2 gap-3 items-end">
              <div className="space-y-1">
                <span className="block text-[10px] font-mono text-[#141414]/65 tracking-wider">
                  {frames[1].num}
                </span>
                <div className="aspect-[3/3.8] w-full overflow-hidden bg-[#ECE6DC]">
                  <img src={frames[1].src} alt={frames[1].alt} className="w-full h-full object-cover" />
                </div>
              </div>
              <div className="space-y-1">
                <span className="block text-[10px] font-mono text-[#141414]/65 tracking-wider text-right">
                  {frames[3].num}
                </span>
                <div className="aspect-[3/3.8] w-full overflow-hidden bg-[#ECE6DC]">
                  <img src={frames[3].src} alt={frames[3].alt} className="w-full h-full object-cover" />
                </div>
              </div>
            </div>

            {/* Outer Tier 01 & 05 */}
            <div className="grid grid-cols-2 gap-3 items-end px-5">
              <div className="space-y-1">
                <span className="block text-[10px] font-mono text-[#141414]/65 tracking-wider">
                  {frames[0].num}
                </span>
                <div className="aspect-[3/3.5] w-full overflow-hidden bg-[#ECE6DC]">
                  <img src={frames[0].src} alt={frames[0].alt} className="w-full h-full object-cover" />
                </div>
              </div>
              <div className="space-y-1">
                <span className="block text-[10px] font-mono text-[#141414]/65 tracking-wider text-right">
                  {frames[4].num}
                </span>
                <div className="aspect-[3/3.5] w-full overflow-hidden bg-[#ECE6DC]">
                  <img src={frames[4].src} alt={frames[4].alt} className="w-full h-full object-cover" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom 2-Column Editorial Info + Underline Contact Form */}
        <section className="relative w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 mt-16 sm:mt-24">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 md:gap-14 items-start">
            {/* Left Column: Concise Studio Copy & Live Direct Channels */}
            <div className="md:col-span-5 space-y-8">
              <p className="text-[11px] sm:text-xs font-sans uppercase tracking-[0.08em] leading-relaxed text-[#141414]/80 max-w-sm">
                Bespoke portrait &amp; event photography in Abuja. Share your preferred dates, home-session logistics, large family groups (16+), or custom commissions below and our concierge desk will respond directly.
              </p>

              <div className="space-y-3 pt-4 border-t border-[#141414]/15 text-xs">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#8A7A6E] block">
                    Email
                  </span>
                  <a
                    href={content.email ? `mailto:${content.email}` : undefined}
                    className="font-semibold text-[#141414] hover:text-[#C9A96E] transition-colors break-all"
                  >
                    {content.email || "Loading..."}
                  </a>
                </div>

                <div>
                  <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#8A7A6E] block">
                    Phone &amp; WhatsApp
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={content.phone ? `tel:${content.phone.replace(/\s+/g, "")}` : undefined}
                      className="font-semibold text-[#141414] hover:text-[#C9A96E] transition-colors inline-flex items-center gap-1"
                    >
                      <Phone className="w-3.5 h-3.5 text-[#C9A96E]" />
                      <span>{content.phone || "Loading..."}</span>
                    </a>
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#141414] hover:text-[#C9A96E] underline underline-offset-4"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-[#C9A96E]" />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#8A7A6E] block">
                    Location &amp; Hours
                  </span>
                  <p className="text-[#141414]/85 leading-snug">
                    {content.address || "Exact Abuja studio location will be shared upon booking confirmation."}
                  </p>
                  {content.hours && (
                    <p className="text-[11px] font-mono text-[#8A7A6E] mt-1">{content.hours}</p>
                  )}
                </div>

                <div className="flex items-center gap-4 pt-2">
                  <a
                    href="https://instagram.com/lamsparksphotography"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[#141414]/75 hover:text-[#C9A96E]"
                  >
                    <Instagram className="w-3.5 h-3.5" />
                    <span>Instagram</span>
                  </a>
                  <a
                    href="https://x.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-[#141414]/75 hover:text-[#C9A96E]"
                  >
                    <Twitter className="w-3.5 h-3.5" />
                    <span>X</span>
                  </a>
                  <Link
                    href="/book"
                    className="inline-flex items-center gap-1 text-[11px] font-mono uppercase font-bold tracking-wider text-[#141414] hover:text-[#C9A96E] ml-auto"
                  >
                    <span>Book Online</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>

            {/* Right Column: Minimalist Architectural Underline Form */}
            <div className="md:col-span-7">
              <form onSubmit={handleSubmit} className="space-y-7">
                <div>
                  <label className="sr-only" htmlFor="contact-name">
                    Your Name
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="[ YOUR NAME ]"
                    className="w-full bg-transparent border-0 border-b-[1.5px] border-[#141414] pb-3 font-headline text-xl sm:text-2xl tracking-tight text-[#141414] placeholder:text-[#141414] focus:outline-none focus:border-[#C9A96E] transition-colors"
                  />
                </div>

                <div>
                  <label className="sr-only" htmlFor="contact-email">
                    Your Email
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="[ YOUR EMAIL ]"
                    className="w-full bg-transparent border-0 border-b-[1.5px] border-[#141414] pb-3 font-headline text-xl sm:text-2xl tracking-tight text-[#141414] placeholder:text-[#141414] focus:outline-none focus:border-[#C9A96E] transition-colors"
                  />
                </div>

                <div>
                  <label className="sr-only" htmlFor="contact-message">
                    Message
                  </label>
                  <textarea
                    id="contact-message"
                    required
                    rows={5}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="[ MESSAGE ]"
                    className="w-full bg-transparent border-0 border-b-[1.5px] border-[#141414] pb-3 font-headline text-xl sm:text-2xl tracking-tight text-[#141414] placeholder:text-[#141414] focus:outline-none focus:border-[#C9A96E] transition-colors resize-none"
                  />
                </div>

                {errorMsg && (
                  <p className="text-xs font-semibold text-rose-700">{errorMsg}</p>
                )}

                {sentMessage && (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>{sentMessage}</span>
                  </div>
                )}

                <div className="pt-1 flex flex-wrap items-center gap-4">
                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex items-center justify-center gap-2 bg-[#141414] hover:bg-[#C9A96E] hover:text-[#141414] text-white px-9 py-3.5 text-xs font-mono font-bold uppercase tracking-[0.2em] transition-colors disabled:opacity-50"
                  >
                    {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{sending ? "SENDING..." : "SUBMIT"}</span>
                  </button>

                  {content.email && (
                    <a
                      href={`mailto:${content.email}`}
                      className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#141414]/65 hover:text-[#141414]"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Or open email app</span>
                    </a>
                  )}
                </div>
              </form>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
