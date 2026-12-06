/**
 * Shared 20-hour temporary hold lifecycle and West Africa Time (Africa/Lagos, UTC+1)
 * scheduling utilities used across booking, availability, and studio admin APIs.
 */

export {
  HOLD_DURATION_HOURS,
  HOLD_DURATION_MS,
  ABUJA_TIMEZONE,
  parseSlotToTimestampsWAT,
  extractDateAndSlotWAT,
} from "./booking-time";

/**
 * Releases and deletes any unpaid temporary holds whose reservation window (default 20h, read from studio_config)
 * has elapsed without a reported/confirmed deposit:
 *  1) Atomically claims 'held' -> 'expiring' so concurrent callers cannot double-notify.
 *  2) Dispatches the "hold_ended" email notification to the client (and studio copy).
 *  3) Deletes the stale unpaid booking & enquiry rows so the slot immediately returns as bookable
 *     and no ghost unpaid rows remain.
 */
export async function expireStaleHeldBookings(
  sql: any,
  opts?: {
    dispatchFn?: (sql: any, event: "hold_ended", lookup: { enquiryId: string }) => Promise<any>;
  }
): Promise<{ expiredCount: number; references: string[] }> {
  try {
    const cfgRows = await sql
      .query(`SELECT (value->>'holdHours')::int AS hold_hours FROM settings WHERE key = 'studio_config' LIMIT 1`)
      .catch(() => []);
    const holdHours = Math.max(1, Number(cfgRows[0]?.hold_hours) || 20);

    const expiredRows = await sql.query(
      `UPDATE booking b
       SET status = 'expiring',
           updated_at = NOW()
       FROM enquiry e
       WHERE b.enquiry_id = e.id
         AND b.status = 'held'
         AND b.updated_at < NOW() - make_interval(hours => $1)
         AND COALESCE(e.stage, 'enquiry') NOT IN (
           'deposit_reported',
           'deposit_paid',
           'deposit_confirmed',
           'preparation',
           'confirmed',
           'shot',
           'editing',
           'client_review',
           'delivered',
           'closed'
         )
         AND NOT EXISTS (
           SELECT 1
           FROM payment p
           WHERE p.enquiry_id = e.id
             AND p.kind = 'deposit'
             AND p.status IN ('reported', 'confirmed', 'recorded')
         )
       RETURNING b.id as booking_id, e.id as enquiry_id, e.reference_code`,
      [holdHours]
    );

    if (!Array.isArray(expiredRows) || expiredRows.length === 0) {
      return { expiredCount: 0, references: [] };
    }

    const sendEmail =
      opts?.dispatchFn ||
      (await import("@/lib/email/mailer")).dispatchBookingEmail;

    const references: string[] = [];
    for (const row of expiredRows) {
      if (row.reference_code) references.push(String(row.reference_code));
      await sendEmail(sql, "hold_ended", { enquiryId: row.enquiry_id }).catch((e) =>
        console.warn("[expireStaleHeldBookings email notice]", e)
      );

      // Delete unpaid hold & enquiry records so the time slot is cleanly reopened
      await sql.query(`DELETE FROM payment WHERE enquiry_id = $1`, [row.enquiry_id]).catch(() => {});
      await sql.query(`DELETE FROM estimate_snapshot WHERE enquiry_id = $1`, [row.enquiry_id]).catch(() => {});
      await sql.query(`DELETE FROM email_resend_log WHERE enquiry_id = $1`, [row.enquiry_id]).catch(() => {});
      await sql.query(`DELETE FROM email_log WHERE enquiry_id = $1`, [row.enquiry_id]).catch(() => {});
      await sql.query(`DELETE FROM conversation WHERE enquiry_id = $1`, [row.enquiry_id]).catch(() => {});
      await sql.query(`DELETE FROM booking WHERE id = $1`, [row.booking_id]).catch(() => {});
      await sql.query(`DELETE FROM enquiry WHERE id = $1`, [row.enquiry_id]).catch(() => {});
    }

    return { expiredCount: expiredRows.length, references };
  } catch (err) {
    console.error("[expireStaleHeldBookings error]", err);
    return { expiredCount: 0, references: [] };
  }
}
