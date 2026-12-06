/**
 * Idempotent Database Seeder for LamSparks Studio OS (v2)
 * Populates Neon Postgres (`session_override` and `settings.studio_config`)
 * so zero hardcoded pricing, packages, add-ons, slots, or contact defaults
 * need to exist in application source code.
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
const { neon } = await import("@neondatabase/serverless");

const sql = neon(process.env.DATABASE_URL);

const SEED_SESSIONS = [
  {
    slug: "toddler",
    title: "Toddler & Children",
    tagline: "Unhurried, joyful studio sessions for ages 1 to 10 in Abuja.",
    description: "Designed around your child's pace, personality, and natural wonder. We play, we pause, and we capture genuine sparkle without stiff posing.",
    fromPrice: 95000,
    heroImage: "/images/client/curated_master/curated_master_6.webp",
    depositPercent: 70,
    standardDeliveryDays: "7 to 14 working days",
    expressDeliveryDays: "3 to 5 business days",
    category: "studio",
    sortOrder: 1,
    packages: [
      { id: "toddler-luxury", name: "Luxury", price: 650000, badge: "Most Complete", sort: 1, deliveryDaysText: "7 to 14 working days", inclusions: ["3 studio setups", "3 to 4 outfit changes", "20 professionally edited images", "1 medium frame", "1 premium photo album", "Covers all siblings", "Complimentary family session with 4 edited images", "Complimentary studio gift"] },
      { id: "toddler-premium", name: "The Premium", price: 350000, badge: "Best Seller", sort: 2, deliveryDaysText: "7 to 14 working days", inclusions: ["2 studio setups", "2 to 3 outfit changes", "10 professionally edited images", "1 small frame", "Complimentary studio gift"] },
      { id: "toddler-basic", name: "The Basic", price: 180000, sort: 3, deliveryDaysText: "7 to 14 working days", inclusions: ["1 studio setup", "1 outfit", "5 professionally edited images", "Complimentary studio gift"] },
      { id: "toddler-essence", name: "The Essence", price: 95000, sort: 4, deliveryDaysText: "7 to 14 working days", inclusions: ["Plain backdrop only", "Minimal props (numbers, chairs)", "1 outfit", "3 professionally edited images", "Short studio session"] },
    ],
  },
  {
    slug: "maternity",
    title: "Maternity & Motherhood",
    tagline: "Celebrating the quiet strength and beauty of carrying new life.",
    description: "Gentle, flattering lighting and intentional styling at our Abuja studio location. A calm space where expectant mothers feel thoroughly cared for.",
    fromPrice: 140000,
    heroImage: "/images/client/weddings_3.webp",
    depositPercent: 70,
    standardDeliveryDays: "10 business days",
    expressDeliveryDays: "3 to 5 business days",
    category: "studio",
    sortOrder: 2,
    packages: [
      { id: "maternity-mini-glow", name: "Mini Glow", price: 140000, sort: 1, deliveryDaysText: "10 business days", inclusions: ["1 studio outfit", "5 professionally edited images", "Private soft-copy online delivery gallery"] },
      { id: "maternity-classic-bloom", name: "Classic Bloom", price: 185000, sort: 2, deliveryDaysText: "10 business days", inclusions: ["2 outfit changes", "8 professionally edited images", "Private soft-copy online delivery gallery"] },
      { id: "maternity-signature-grace", name: "Signature Grace", price: 255000, badge: "Popular Choice", sort: 3, deliveryDaysText: "10 business days", inclusions: ["2 to 3 outfit changes", "12 professionally edited images", "Private soft-copy online delivery gallery"] },
      { id: "maternity-luxury-motherhood", name: "Luxury Motherhood", price: 520000, badge: "Heirloom", sort: 4, deliveryDaysText: "10 business days", inclusions: ["Multiple outfit changes", "18 professionally edited images", "Cinematic Instagram reels video", "16x20 frameless print", "Private soft-copy online delivery gallery"] },
    ],
  },
  {
    slug: "motherhood-bundle",
    title: "Motherhood Bundle (Maternity + Newborn)",
    tagline: "One continuous story: carrying life, then holding life in your arms.",
    description: "Combine your maternity session with newborn portraits and enjoy a 15% bundled saving, seamless planning, and coordinated styling across both chapters.",
    fromPrice: 255000,
    heroImage: "/images/client/events_9.webp",
    depositPercent: 70,
    standardDeliveryDays: "10 business days per session",
    category: "studio",
    sortOrder: 3,
    packages: [
      { id: "bundle-bloom", name: "Bloom Collection (Maternity + Newborn)", price: 255000, badge: "15% Saving", sort: 1, deliveryDaysText: "10 business days per session", inclusions: ["Maternity session: 6 edited images, 1-2 outfits", "Newborn session: 6 edited images, 1-2 setups", "15% bundled savings applied", "Coordinated styling across both chapters"] },
      { id: "bundle-grace", name: "Grace Collection (Maternity + Newborn)", price: 357000, badge: "Popular Bundle", sort: 2, deliveryDaysText: "10 business days per session", inclusions: ["Maternity session: 6 edited images, 1-2 outfits", "Newborn session: 8 edited images, 1-2 setups", "15% bundled savings applied", "Coordinated styling across both chapters"] },
      { id: "bundle-legacy", name: "Legacy Collection (Maternity + Newborn)", price: 510000, badge: "Heirloom Bundle", sort: 3, deliveryDaysText: "10 business days per session", inclusions: ["Maternity session: 12 edited images, multiple outfits", "Newborn session: 12 edited images, multiple setups", "15% bundled savings applied", "Private soft-copy online delivery gallery for both sessions"] },
    ],
  },
  {
    slug: "family",
    title: "Family Portraits",
    tagline: "Timeless generations together in genuine connection.",
    description: "Portraits that celebrate how your family actually loves. Exact Abuja studio location is shared upon booking confirmation, or we bring our setup to your Abuja home. We do not release our raw files.",
    fromPrice: 125000,
    heroImage: "/images/client/corporate_3.webp",
    depositPercent: 70,
    standardDeliveryDays: "7 to 10 business days",
    category: "studio",
    sortOrder: 4,
    packages: [
      { id: "family-cluster-of-cool", name: "Cluster of Cool", price: 125000, sort: 1, deliveryDaysText: "7 to 10 business days", inclusions: ["4 edited softcopies", "1 outfit", "Studio session (Abuja location confirmed upon booking)", "We do not release our raw files"] },
      { id: "family-dynasty", name: "Dynasty", price: 250000, badge: "Popular Choice", sort: 2, deliveryDaysText: "7 to 10 business days", inclusions: ["8 edited softcopies", "2 outfits", "Studio session (Abuja location confirmed upon booking)", "We do not release our raw files"] },
      { id: "family-top-notch", name: "Top Notch", price: 430000, badge: "Heirloom", sort: 3, deliveryDaysText: "7 to 10 business days", inclusions: ["15 edited softcopies", "3 to 4 outfits", "18x24 frameless enlargement", "Studio session (Abuja location confirmed upon booking)", "We do not release our raw files"] },
    ],
  },
  {
    slug: "event",
    title: "Event Coverage",
    tagline: "Discreet, narrative documentation of milestone celebrations in Abuja.",
    description: "From intimate birthday gatherings and anniversaries to cultural galas. We capture the unscripted warmth, heartfelt laughter, and key moments without interrupting the joy.",
    fromPrice: 120000,
    heroImage: "/images/client/events_1.webp",
    depositPercent: 70,
    standardDeliveryDays: "5 to 7 business days",
    expressDeliveryDays: "24 to 48 hours",
    category: "events",
    sortOrder: 5,
    packages: [
      { id: "event-2h", name: "2 Hours Coverage", price: 120000, sort: 1, deliveryDaysText: "5 to 7 business days", inclusions: ["Up to 2 consecutive hours of event photography", "All high-resolution edited images", "Private online delivery gallery"] },
      { id: "event-4h", name: "4 Hours Coverage", price: 200000, badge: "Most Popular", sort: 2, deliveryDaysText: "5 to 7 business days", inclusions: ["Up to 4 consecutive hours of event photography", "All high-resolution edited images", "Private online delivery gallery"] },
      { id: "event-6h", name: "6 Hours Coverage", price: 300000, sort: 3, deliveryDaysText: "5 to 7 business days", inclusions: ["Up to 6 consecutive hours of event photography", "All high-resolution edited images", "Private online delivery gallery"] },
    ],
  },
  {
    slug: "wedding",
    title: "Weddings & Ceremonies",
    tagline: "Heirloom wedding coverage crafted with soul, elegance, and truth.",
    description: "Every wedding is unique. We provide comprehensive, bespoke consultation and tailored coverage for traditional ceremonies and white weddings.",
    fromPrice: null,
    heroImage: "/images/client/weddings_1.webp",
    depositPercent: 70,
    standardDeliveryDays: "3 to 4 weeks",
    category: "events",
    sortOrder: 6,
    packages: [],
  },
  {
    slug: "newborn",
    title: "Newborn Portraits",
    tagline: "Tender, safe, temperature-controlled studio sessions for newborns.",
    description: "Patience above all. We schedule ample time for nursing, settling, and resting to ensure your newborn is relaxed, secure, and gently photographed.",
    fromPrice: 150000,
    heroImage: "/images/client/events_10.webp",
    depositPercent: 70,
    standardDeliveryDays: "7 to 10 business days",
    category: "studio",
    sortOrder: 7,
    packages: [
      { id: "newborn-classic", name: "Newborn Classic", price: 150000, sort: 1, deliveryDaysText: "7 to 10 business days", inclusions: ["Baby-led pacing with calm settling breaks", "2 curated setups", "6 professionally edited images", "We do not release our raw files"] },
      { id: "newborn-heirloom", name: "Newborn Heirloom", price: 260000, badge: "Popular Choice", sort: 2, deliveryDaysText: "7 to 10 business days", inclusions: ["Baby-led pacing with parents included", "3 curated setups", "12 professionally edited images", "We do not release our raw files"] },
    ],
  },
  {
    slug: "couple",
    title: "Couple & Engagement",
    tagline: "Intimate, unscripted portraits celebrating your bond.",
    description: "Quiet chemistry captured in natural light. Perfect for anniversaries, milestone dates, or honouring your shared journey.",
    fromPrice: 120000,
    heroImage: "/images/client/weddings_2.webp",
    depositPercent: 70,
    standardDeliveryDays: "7 business days",
    category: "portraits",
    sortOrder: 8,
    packages: [
      { id: "couple-signature", name: "Couple Signature", price: 120000, sort: 1, deliveryDaysText: "7 business days", inclusions: ["1 to 2 outfits", "6 professionally edited images", "We do not release our raw files"] },
      { id: "couple-editorial", name: "Couple Editorial", price: 210000, badge: "Popular Choice", sort: 2, deliveryDaysText: "7 business days", inclusions: ["2 to 3 outfits", "12 professionally edited images", "We do not release our raw files"] },
    ],
  },
  {
    slug: "individual-portrait",
    title: "Individual Portraits",
    tagline: "Thoughtful personal portraits that capture your authentic presence.",
    description: "A bespoke portrait experience tailored to your milestone, birthday, or creative expression. Guided posing that feels effortless.",
    fromPrice: 85000,
    heroImage: "/images/client/corporate_2.webp",
    depositPercent: 70,
    standardDeliveryDays: "5 to 7 business days",
    category: "portraits",
    sortOrder: 9,
    packages: [
      { id: "individual-essential", name: "Essential Portrait", price: 85000, sort: 1, deliveryDaysText: "5 to 7 business days", inclusions: ["1 outfit", "4 professionally edited images", "We do not release our raw files"] },
      { id: "individual-signature", name: "Signature Portrait", price: 155000, badge: "Popular Choice", sort: 2, deliveryDaysText: "5 to 7 business days", inclusions: ["2 to 3 outfits", "8 professionally edited images", "We do not release our raw files"] },
    ],
  },
  {
    slug: "official-portrait",
    title: "Executive & Official Portraits",
    tagline: "Commanding, professional headshots for leaders, executives, and teams.",
    description: "High-impact visual presence for LinkedIn, annual reports, speaking engagements, and company websites in Abuja.",
    fromPrice: 95000,
    heroImage: "/images/client/corporate_1.webp",
    depositPercent: 70,
    standardDeliveryDays: "5 business days",
    category: "portraits",
    sortOrder: 10,
    packages: [
      { id: "official-executive", name: "Executive Headshot", price: 95000, sort: 1, deliveryDaysText: "5 business days", inclusions: ["Up to 2 formal outfits", "5 retouched executive portraits", "We do not release our raw files"] },
      { id: "official-boardroom", name: "Boardroom Collection", price: 185000, badge: "Most Complete", sort: 2, deliveryDaysText: "5 business days", inclusions: ["Up to 3 looks & backgrounds", "10 retouched executive portraits", "We do not release our raw files"] },
    ],
  },
  {
    slug: "not-sure",
    title: "Bespoke Consultation",
    tagline: "Not sure which session fits? Let's design something special.",
    description: "Share what you have in mind with Osemene, and we'll recommend the ideal setup, time, and custom arrangement.",
    fromPrice: null,
    heroImage: "/images/client/events_5.webp",
    depositPercent: 70,
    standardDeliveryDays: "Consultation first",
    category: "portraits",
    sortOrder: 11,
    packages: [],
  },
];

const SEED_ADDONS = [
  { id: "addon-toddler-family-member", sessionType: "toddler", name: "Additional Family Member", price: 30000, kind: "per_person", description: "Include an additional older or younger sibling or relative in setups" },
  { id: "addon-toddler-child-percent", sessionType: "toddler", name: "Additional Child (Twins / Multiples)", price: 0, kind: "percent_of_package", percentValue: 50, description: "50% of the selected package price for twins or triplets" },
  { id: "addon-toddler-family-special", sessionType: "toddler", name: "Family Portrait Special Add-On", price: 100000, kind: "flat", description: "1 outfit change, 1 backdrop, 3 edited images for the parents & child together" },
  { id: "addon-maternity-extra-image", sessionType: "maternity", name: "Extra Edited Image", price: 10000, kind: "per_image", description: "₦10,000 per additional professionally retouched image" },
  { id: "addon-maternity-reels", sessionType: "maternity", name: "Content Reel (2 short videos)", price: 150000, kind: "flat", description: "2 edited cinematic video reels formatted for Instagram / TikTok" },
  { id: "addon-maternity-partner", sessionType: "maternity", name: "Additional Person (Partner or Sibling)", price: 20000, kind: "per_person", description: "Include partner or sibling in selected setups" },
  { id: "addon-event-reels", sessionType: "event", name: "2 Short Highlight Reels", price: 200000, kind: "flat", description: "Edited cinematic short-form highlight videos" },
  { id: "addon-event-extra-hour", sessionType: "event", name: "Additional Hour of Coverage", price: 35000, kind: "per_hour", description: "₦35,000 per additional hour beyond package coverage" },
];

(async () => {
  await sql.query(`
    ALTER TABLE session_override
      ADD COLUMN IF NOT EXISTS title TEXT,
      ADD COLUMN IF NOT EXISTS tagline TEXT,
      ADD COLUMN IF NOT EXISTS from_price INT,
      ADD COLUMN IF NOT EXISTS standard_delivery_days TEXT,
      ADD COLUMN IF NOT EXISTS express_delivery_days TEXT,
      ADD COLUMN IF NOT EXISTS category TEXT,
      ADD COLUMN IF NOT EXISTS sort_order INT DEFAULT 0,
      ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT true
  `);

  for (const s of SEED_SESSIONS) {
    await sql.query(
      `INSERT INTO session_override (
         slug, title, tagline, description_override, from_price, price_override,
         cover_image_url, deposit_percent, delivery_days, standard_delivery_days,
         express_delivery_days, category, package_tiers, sort_order, active, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, true, NOW())
       ON CONFLICT (slug) DO UPDATE SET
         title = COALESCE(session_override.title, EXCLUDED.title),
         tagline = COALESCE(session_override.tagline, EXCLUDED.tagline),
         description_override = COALESCE(session_override.description_override, EXCLUDED.description_override),
         from_price = COALESCE(session_override.from_price, EXCLUDED.from_price),
         cover_image_url = COALESCE(session_override.cover_image_url, EXCLUDED.cover_image_url),
         deposit_percent = COALESCE(session_override.deposit_percent, EXCLUDED.deposit_percent),
         standard_delivery_days = COALESCE(session_override.standard_delivery_days, EXCLUDED.standard_delivery_days),
         express_delivery_days = COALESCE(session_override.express_delivery_days, EXCLUDED.express_delivery_days),
         category = COALESCE(session_override.category, EXCLUDED.category),
         package_tiers = CASE
           WHEN session_override.package_tiers IS NULL OR jsonb_array_length(session_override.package_tiers) = 0
           THEN EXCLUDED.package_tiers
           ELSE session_override.package_tiers
         END,
         sort_order = COALESCE(NULLIF(session_override.sort_order, 0), EXCLUDED.sort_order),
         updated_at = NOW()`,
      [
        s.slug,
        s.title,
        s.tagline,
        s.description,
        s.fromPrice,
        s.fromPrice,
        s.heroImage,
        s.depositPercent,
        s.standardDeliveryDays,
        s.standardDeliveryDays,
        s.expressDeliveryDays || null,
        s.category,
        JSON.stringify(s.packages),
        s.sortOrder,
      ]
    );
  }

  // Enrich settings.studio_config in Neon so 100% of config, slots, bankDetails, and addOns live in DB
  const cfgRows = await sql.query(`SELECT value FROM settings WHERE key = 'studio_config' LIMIT 1`);
  const existingCfg = cfgRows[0]?.value || {};
  const enrichedCfg = {
    ...existingCfg,
    shortName: existingCfg.shortName || "LamSparks.",
    ownerName: existingCfg.ownerName || "Osemene",
    shortLocation: existingCfg.shortLocation || "FCT, ABUJA",
    socialHandle: existingCfg.socialHandle || "@lamsparksphotography",
    contactEmail: existingCfg.contactEmail || "Lamsparksphotography@gmail.com",
    contactPhone: existingCfg.contactPhone || "08130847299",
    contactWhatsapp: existingCfg.contactWhatsapp || "+2348130847299",
    studioLocationNote:
      existingCfg.studioLocationNote && !/rent\s+(a\s+)?studio\s+space/i.test(existingCfg.studioLocationNote)
        ? existingCfg.studioLocationNote
        : "Exact Abuja studio location will be shared upon booking confirmation.",
    hoursDisplay: existingCfg.hoursDisplay || "Mon – Sat: 9:00 AM – 6:00 PM (WAT)",
    bookableSlots: [
      { id: "10:00", label: "10:00", period: "Morning", legacyAlias: "10:00 AM" },
      { id: "12:00", label: "12:00", period: "Midday", legacyAlias: "12:00 PM" },
      { id: "14:00", label: "14:00", period: "Afternoon", legacyAlias: "02:00 PM" },
      { id: "16:00", label: "16:00", period: "Afternoon", legacyAlias: "04:00 PM" },
    ],
    calendarCategories: [
      { id: "portrait", slug: "official-portrait", label: "Portraits" },
      { id: "toddler", slug: "toddler", label: "Toddler" },
      { id: "family", slug: "family", label: "Family" },
      { id: "maternity", slug: "maternity", label: "Maternity" },
      { id: "newborn", slug: "newborn", label: "Newborn" },
      { id: "event", slug: "event", label: "Event" },
      { id: "wedding", slug: "wedding", label: "Wedding" },
    ],
    addOns: Array.isArray(existingCfg.addOns) && existingCfg.addOns.length > 0 ? existingCfg.addOns : SEED_ADDONS,
  };

  await sql.query(
    `INSERT INTO settings (key, value, updated_at) VALUES ('studio_config', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [JSON.stringify(enrichedCfg)]
  );

  const count = await sql.query(`SELECT slug, title, jsonb_array_length(COALESCE(package_tiers, '[]'::jsonb)) as pkg_count FROM session_override ORDER BY sort_order`);
  console.log("NEON FULL DB CATALOG SEEDED:", JSON.stringify(count));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
