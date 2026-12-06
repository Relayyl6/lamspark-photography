import { normalizeStudioConfig, type StudioConfig } from "./studio-config";

/**
 * Strict Database Loader & Saver for `settings.studio_config` in Neon Postgres.
 * Zero hardcoded pricing or default fallbacks.
 */
export async function getServerStudioConfig(sql?: any): Promise<StudioConfig> {
  let db = sql;
  if (!db) {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      throw new Error("DATABASE_URL is not configured.");
    }
    const { neon } = await import("@neondatabase/serverless");
    db = neon(dbUrl, { fetchOptions: { cache: "no-store" } });
  }

  const rows = await db.query(
    `SELECT key, value FROM settings WHERE key IN ('studio_config', 'concierge_email', 'studio_hours')`
  );

  const byKey: Record<string, any> = {};
  for (const r of rows) {
    let val = r.value;
    if (typeof val === "string" && (val.startsWith("{") || val.startsWith("[") || val.startsWith('"'))) {
      try {
        val = JSON.parse(val);
      } catch {
        // leave plain string
      }
    }
    byKey[r.key] = val;
  }

  if (!byKey.studio_config || typeof byKey.studio_config !== "object") {
    throw new Error("Studio configuration is not seeded in Neon DB (`settings.studio_config`).");
  }

  const rawConfig = { ...byKey.studio_config };
  if (!rawConfig.contactEmail && typeof byKey.concierge_email === "string" && byKey.concierge_email.includes("@")) {
    rawConfig.contactEmail = byKey.concierge_email;
  }
  if (!rawConfig.hoursDisplay && typeof byKey.studio_hours === "string") {
    rawConfig.hoursDisplay = byKey.studio_hours;
  }

  return normalizeStudioConfig(rawConfig);
}

export async function saveServerStudioConfig(
  sql: any,
  partialConfig: Partial<StudioConfig>
): Promise<StudioConfig> {
  const existing = await getServerStudioConfig(sql);
  const merged = normalizeStudioConfig({
    ...existing,
    ...partialConfig,
    family: {
      ...existing.family,
      ...(partialConfig.family || {}),
    },
    bankDetails: {
      ...existing.bankDetails,
      ...(partialConfig.bankDetails || {}),
    },
    bookableSlots: Array.isArray(partialConfig.bookableSlots)
      ? partialConfig.bookableSlots
      : existing.bookableSlots,
    calendarCategories: Array.isArray(partialConfig.calendarCategories)
      ? partialConfig.calendarCategories
      : existing.calendarCategories,
    addOns: Array.isArray(partialConfig.addOns)
      ? partialConfig.addOns
      : existing.addOns,
  });

  await sql.query(
    `INSERT INTO settings (key, value, updated_at)
     VALUES ('studio_config', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value = EXCLUDED.value,
       updated_at = NOW()`,
    [JSON.stringify(merged)]
  );

  if (merged.contactEmail) {
    await sql.query(
      `INSERT INTO settings (key, value, updated_at)
       VALUES ('concierge_email', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET
         value = EXCLUDED.value,
         updated_at = NOW()`,
      [JSON.stringify(merged.contactEmail)]
    );
  }

  return merged;
}
