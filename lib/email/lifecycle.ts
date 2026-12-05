import type { EmailPipelineEvent } from "./types";

async function defaultDispatchBookingEmail(
  sql: EmailSqlAdapter,
  event: EmailPipelineEvent,
  lookup: { enquiryId: string }
) {
  const { dispatchBookingEmail } = await import("./mailer");
  return dispatchBookingEmail(sql, event, lookup);
}

export const ORDERED_PIPELINE_STAGES = [
  "enquiry",
  "agreed_to_price",
  "deposit_reported",
  "deposit_paid",
  "preparation",
  "confirmed",
  "shot",
  "editing",
  "client_review",
  "delivered",
  "closed",
] as const;

export type LifecycleEmailType = "deposit_confirmed" | "session_complete";

export interface LifecycleRule {
  emailType: LifecycleEmailType;
  label: string;
  minStage: string;
  minStageIndex: number;
  dispatchEvent: EmailPipelineEvent;
}

export const LIFECYCLE_EMAIL_RULES: LifecycleRule[] = [
  {
    emailType: "deposit_confirmed",
    label: "Deposit Confirmed & Invoice",
    minStage: "deposit_paid",
    minStageIndex: ORDERED_PIPELINE_STAGES.indexOf("deposit_paid"),
    dispatchEvent: "deposit_confirmed",
  },
  {
    emailType: "session_complete",
    label: "Session Complete & Official Receipt",
    minStage: "delivered",
    minStageIndex: ORDERED_PIPELINE_STAGES.indexOf("delivered"),
    dispatchEvent: "session_complete",
  },
];

export function getStageIndex(stage: string | null | undefined): number {
  if (!stage) return -1;
  return ORDERED_PIPELINE_STAGES.indexOf(stage as any);
}

/**
 * Computes every lifecycle email due for a target Kanban stage, ordered by stage progression.
 * Non-linear stages such as "lost" return [] so cancellations never fire forward lifecycle emails.
 */
export function getDueLifecycleEmailTypes(stage: string | null | undefined): LifecycleRule[] {
  const idx = getStageIndex(stage);
  if (idx < 0) return [];
  return LIFECYCLE_EMAIL_RULES.filter((rule) => idx >= rule.minStageIndex);
}

export interface EmailSqlAdapter {
  query: (text: string, params?: any[]) => Promise<any[]>;
}

export type LifecycleDispatchFn = (
  sql: EmailSqlAdapter,
  event: EmailPipelineEvent,
  lookup: { enquiryId: string }
) => Promise<{ ok: boolean; error?: string }>;

let tablesReadyPromise: Promise<void> | null = null;

export async function ensureEmailLogTables(sql: EmailSqlAdapter): Promise<void> {
  if (!tablesReadyPromise) {
    tablesReadyPromise = (async () => {
      await sql.query(`
        CREATE TABLE IF NOT EXISTS email_log (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          enquiry_id UUID NOT NULL REFERENCES enquiry(id) ON DELETE CASCADE,
          booking_id UUID,
          email_type TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('pending', 'sent', 'failed')),
          attempt_count INT NOT NULL DEFAULT 1,
          resend_count INT NOT NULL DEFAULT 0,
          last_error TEXT,
          sent_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (enquiry_id, email_type)
        )
      `);
      await sql.query(`
        CREATE TABLE IF NOT EXISTS email_resend_log (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          enquiry_id UUID NOT NULL REFERENCES enquiry(id) ON DELETE CASCADE,
          email_type TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('pending', 'sent', 'failed')),
          triggered_by TEXT,
          error_message TEXT,
          sent_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
    })().catch((err) => {
      tablesReadyPromise = null;
      throw err;
    });
  }
  return tablesReadyPromise;
}

export interface LifecycleSyncItemResult {
  emailType: LifecycleEmailType;
  action: "sent" | "failed" | "skipped_already_sent_or_pending";
  error?: string;
}

/**
 * State-based, atomic-claim lifecycle email sync.
 * Safe against skipped stages (catches up in order), backward moves (sends nothing),
 * double-clicks, parallel requests, and failed retries.
 */
export async function syncLifecycleEmailsForEnquiry(
  sql: EmailSqlAdapter,
  params: {
    enquiryId: string;
    stage: string;
    bookingId?: string | null;
    dispatchFn?: LifecycleDispatchFn;
    ensureSchema?: boolean;
  }
): Promise<LifecycleSyncItemResult[]> {
  if (params.ensureSchema !== false) {
    await ensureEmailLogTables(sql);
  }

  const dueRules = getDueLifecycleEmailTypes(params.stage);
  if (dueRules.length === 0) return [];

  const dispatch = params.dispatchFn || defaultDispatchBookingEmail;
  const results: LifecycleSyncItemResult[] = [];

  for (const rule of dueRules) {
    // 1. Atomic claim before sending:
    //    Only succeeds if no row exists yet, OR existing row is in 'failed' state.
    const claimed = await sql.query(
      `INSERT INTO email_log (
         enquiry_id, booking_id, email_type, status, attempt_count, last_error, created_at, updated_at
       )
       VALUES ($1, $2, $3, 'pending', 1, NULL, NOW(), NOW())
       ON CONFLICT (enquiry_id, email_type) DO UPDATE SET
         status = 'pending',
         booking_id = COALESCE(EXCLUDED.booking_id, email_log.booking_id),
         attempt_count = email_log.attempt_count + 1,
         last_error = NULL,
         updated_at = NOW()
       WHERE email_log.status = 'failed'
       RETURNING id, status, attempt_count`,
      [params.enquiryId, params.bookingId || null, rule.emailType]
    );

    if (!claimed || claimed.length === 0) {
      results.push({
        emailType: rule.emailType,
        action: "skipped_already_sent_or_pending",
      });
      continue;
    }

    // 2. Dispatch email outside lock (we hold the exclusive 'pending' claim)
    try {
      const sendRes = await dispatch(sql, rule.dispatchEvent, {
        enquiryId: params.enquiryId,
      });

      if (sendRes?.ok) {
        await sql.query(
          `UPDATE email_log
           SET status = 'sent', sent_at = NOW(), last_error = NULL, updated_at = NOW()
           WHERE enquiry_id = $1 AND email_type = $2`,
          [params.enquiryId, rule.emailType]
        );
        results.push({ emailType: rule.emailType, action: "sent" });
      } else {
        const errMsg = sendRes?.error || "Provider failed to deliver email";
        await sql.query(
          `UPDATE email_log
           SET status = 'failed', last_error = $3, updated_at = NOW()
           WHERE enquiry_id = $1 AND email_type = $2`,
          [params.enquiryId, rule.emailType, errMsg]
        );
        results.push({ emailType: rule.emailType, action: "failed", error: errMsg });
      }
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      await sql.query(
        `UPDATE email_log
         SET status = 'failed', last_error = $3, updated_at = NOW()
         WHERE enquiry_id = $1 AND email_type = $2`,
        [params.enquiryId, rule.emailType, errMsg]
      );
      results.push({ emailType: rule.emailType, action: "failed", error: errMsg });
    }
  }

  return results;
}

/**
 * Deliberate manual resend by studio admin.
 * Writes its own entry in email_resend_log and never breaks the once-only lifecycle log rule.
 */
export async function resendLifecycleEmail(
  sql: EmailSqlAdapter,
  params: {
    enquiryId: string;
    emailType: LifecycleEmailType;
    triggeredBy?: string;
    dispatchFn?: LifecycleDispatchFn;
  }
): Promise<{ ok: boolean; resendLogId?: string; error?: string }> {
  await ensureEmailLogTables(sql);
  const rule = LIFECYCLE_EMAIL_RULES.find((r) => r.emailType === params.emailType);
  if (!rule) {
    return { ok: false, error: `Unknown lifecycle email type: ${params.emailType}` };
  }

  const inserted = await sql.query(
    `INSERT INTO email_resend_log (enquiry_id, email_type, status, triggered_by, created_at)
     VALUES ($1, $2, 'pending', $3, NOW())
     RETURNING id`,
    [params.enquiryId, params.emailType, params.triggeredBy || "Studio Admin"]
  );
  const resendLogId = inserted[0]?.id;

  const dispatch = params.dispatchFn || defaultDispatchBookingEmail;
  try {
    const sendRes = await dispatch(sql, rule.dispatchEvent, { enquiryId: params.enquiryId });
    if (sendRes?.ok) {
      await sql.query(
        `UPDATE email_resend_log SET status = 'sent', sent_at = NOW() WHERE id = $1`,
        [resendLogId]
      );
      // Increment resend_count on email_log; if primary never sent or failed, record sent
      await sql.query(
        `INSERT INTO email_log (enquiry_id, email_type, status, attempt_count, resend_count, sent_at, created_at, updated_at)
         VALUES ($1, $2, 'sent', 1, 1, NOW(), NOW(), NOW())
         ON CONFLICT (enquiry_id, email_type) DO UPDATE SET
           resend_count = email_log.resend_count + 1,
           status = CASE WHEN email_log.status = 'failed' THEN 'sent' ELSE email_log.status END,
           sent_at = CASE WHEN email_log.status = 'failed' THEN NOW() ELSE email_log.sent_at END,
           last_error = CASE WHEN email_log.status = 'failed' THEN NULL ELSE email_log.last_error END,
           updated_at = NOW()`,
        [params.enquiryId, params.emailType]
      );
      return { ok: true, resendLogId };
    }

    const errMsg = sendRes?.error || "Provider failed to deliver email";
    await sql.query(
      `UPDATE email_resend_log SET status = 'failed', error_message = $2 WHERE id = $1`,
      [resendLogId, errMsg]
    );
    return { ok: false, resendLogId, error: errMsg };
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    await sql.query(
      `UPDATE email_resend_log SET status = 'failed', error_message = $2 WHERE id = $1`,
      [resendLogId, errMsg]
    );
    return { ok: false, resendLogId, error: errMsg };
  }
}

/**
 * Idempotent migration backfill: marks due lifecycle emails as 'sent' for enquiries
 * already sitting at or past those stages without sending any emails.
 */
export async function backfillExistingEmailLogs(sql: EmailSqlAdapter): Promise<{
  checked: number;
  inserted: number;
}> {
  await ensureEmailLogTables(sql);
  const rows = await sql.query(
    `SELECT e.id, e.stage, e.stage_entered_at, e.updated_at, b.id as booking_id
     FROM enquiry e
     LEFT JOIN booking b ON b.enquiry_id = e.id`
  );
  let inserted = 0;
  for (const row of rows) {
    const due = getDueLifecycleEmailTypes(row.stage);
    for (const rule of due) {
      const res = await sql.query(
        `INSERT INTO email_log (enquiry_id, booking_id, email_type, status, attempt_count, sent_at, created_at, updated_at)
         VALUES ($1, $2, $3, 'sent', 1, COALESCE($4, NOW()), NOW(), NOW())
         ON CONFLICT (enquiry_id, email_type) DO NOTHING
         RETURNING id`,
        [row.id, row.booking_id || null, rule.emailType, row.stage_entered_at || row.updated_at]
      );
      if (res.length > 0) inserted++;
    }
  }
  return { checked: rows.length, inserted };
}

export async function getEmailLogsForEnquiry(
  sql: EmailSqlAdapter,
  enquiryId: string
): Promise<{
  lifecycle: Array<{
    email_type: LifecycleEmailType;
    status: string;
    attempt_count: number;
    resend_count: number;
    last_error: string | null;
    sent_at: string | null;
    updated_at: string | null;
  }>;
  resends: Array<{
    id: string;
    email_type: string;
    status: string;
    triggered_by: string | null;
    error_message: string | null;
    sent_at: string | null;
    created_at: string;
  }>;
}> {
  await ensureEmailLogTables(sql);
  const [lifecycle, resends] = await Promise.all([
    sql.query(
      `SELECT email_type, status, attempt_count, resend_count, last_error, sent_at, updated_at
       FROM email_log WHERE enquiry_id = $1 ORDER BY created_at ASC`,
      [enquiryId]
    ),
    sql.query(
      `SELECT id, email_type, status, triggered_by, error_message, sent_at, created_at
       FROM email_resend_log WHERE enquiry_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [enquiryId]
    ),
  ]);
  return { lifecycle, resends };
}
