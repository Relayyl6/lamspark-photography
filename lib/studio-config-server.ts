import { DEFAULT_STUDIO_CONFIG, resolveStudioConfig, type StudioConfig } from "./studio-config";

/**
 * Server-side loader & saver for `settings.studio_config` in Neon Postgres.
 */
export async function getServerStudioConfig(sql?: any): Promise<StudioConfig> {
  try {
    let db = sql;
    if (!db) {
      const dbUrl = process.env.DATABASE_URL;
      if (!dbUrl) return DEFAULT_STUDIO_CONFIG;
      const { neon } = await import("@neondatabase/serverless");
      db = neon(dbUrl);
    }

    const rows = await db
      .query(`SELECT value FROM settings WHERE key IN ('studio_config', 'concierge_email')`)
      .catch(() => []);

    const byKey: Record<string, any> = {};
    for (const r of rows) {
      let val = r.value;
      if (typeof val === "string" && (val.startsWith("{") || val.startsWith("[") || val.startsWith('"'))) {
        try {
          val = JSON.parse(val);
        } catch {
          // keep plain string
        }
      }
      byKey[r.key] = val;
    }

    const rawConfig = byKey.studio_config || {};
    if (!rawConfig.contactEmail && typeof byKey.concierge_email === "string" && byKey.concierge_email.includes("@")) {
      rawConfig.contactEmail = byKey.concierge_email;
    }

    return resolveStudioConfig(rawConfig);
  } catch {
    return DEFAULT_STUDIO_CONFIG;
  }
}

export async function saveServerStudioConfig(
  sql: any,
  partialConfig: Partial<StudioConfig>
): Promise<StudioConfig> {
  const existing = await getServerStudioConfig(sql);
  const merged = resolveStudioConfig({
    ...existing,
    ...partialConfig,
    family: {
      ...existing.family,
      ...(partialConfig.family || {}),
    },
    bankDetails: {
      ...(existing.bankDetails || DEFAULT_STUDIO_CONFIG.bankDetails!),
      ...(partialConfig.bankDetails || {}),
    },
  });

  await sql.query(
    `INSERT INTO settings (key, value, updated_at)
     VALUES ('studio_config', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value = EXCLUDED.value,
       updated_at = NOW()`,
    [JSON.stringify(merged)]
  );

  // Sync concierge_email cleanly
  if (merged.contactEmail) {
    await sql
      .query(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ('concierge_email', $1::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET
           value = EXCLUDED.value,
           updated_at = NOW()`,
        [JSON.stringify(merged.contactEmail)]
      )
      .catch(() => {});
  }

  return merged;
}
