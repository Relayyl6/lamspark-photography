import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Atelier Concierge & Abuja Booking Enquiries",
  description:
    "Reach Osemene and the LamSparks Concierge desk directly on WhatsApp (+234 813 084 7299) across Abuja for bespoke portrait, event, and on-location session enquiries.",
  path: "/contact",
  image: "/og/contact.jpg",
  imageAlt: "LamSparks Photography Concierge · Abuja, Nigeria",
});

export default function ContactLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
