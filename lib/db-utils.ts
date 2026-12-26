/**
 * Shared database helpers for Neon Postgres route handlers.
 * Ensures only genuinely missing optional tables (SQLSTATE 42P01) fall back to [],
 * while quota (HTTP 402), connection, or SQL errors propagate accurately.
 */
export async function queryIgnoreMissingTable(
  sql: any,
  query: string,
  params: any[] = []
): Promise<any[]> {
  try {
    return await sql.query(query, params);
  } catch (err: any) {
    if (err?.code === "42P01") return [];
    throw err;
  }
}

export function httpStatusForDbError(err: any): number {
  const msg = String(err?.message || "");
  if (
    err?.status === 402 ||
    msg.includes("HTTP status 402") ||
    msg.includes("exceeded the quota")
  ) {
    return 402;
  }
  return 500;
}
