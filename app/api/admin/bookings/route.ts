import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { neon } from "@neondatabase/serverless";
import { expireStaleHeldBookings, extractDateAndSlotWAT, HOLD_DURATION_MS } from "@/lib/booking-hold";
import { dispatchBookingEmail } from "@/lib/email/mailer";
import { syncLifecycleEmailsForEnquiry, ensureEmailLogTables } from "@/lib/email/lifecycle";
import { formatReadableDateWAT } from "@/lib/email/documents";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

// GET: fetch all studio bookings
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    await expireStaleHeldBookings(sql);
    await ensureEmailLogTables(sql).catch(() => {});

    const rawBookings = await sql.query(`
      SELECT 
        b.id,
        b.enquiry_id,
        b.shoot_start,
        b.shoot_end,
        b.location_type,
        b.location_detail,
        b.status as booking_status,
        b.reschedule_count,
        b.created_at,
        b.updated_at,
        e.reference_code,
        e.session_type,
        e.package_id,
        e.custom_quote,
        e.purpose_text,
        e.feeling_text,
        e.stage as enquiry_stage,
        e.source as enquiry_source,
        e.answers,
        c.id as client_id,
        c.name as client_name,
        c.whatsapp_e164 as whatsapp,
        c.email as client_email,
        p.amount_expected,
        p.amount_recorded,
        p.bank_reference,
        p.status as payment_status,
        es.total as estimate_total,
        es.deposit_percent as estimate_deposit_percent,
        es.deposit_amount as estimate_deposit_amount,
        es.balance_amount as estimate_balance_amount,
        es.line_items as estimate_line_items,
        el.email_logs
      FROM booking b
      JOIN enquiry e ON b.enquiry_id = e.id
      JOIN client c ON e.client_id = c.id
      LEFT JOIN LATERAL (
        SELECT amount_expected, amount_recorded, bank_reference, status
        FROM payment 
        WHERE payment.enquiry_id = e.id AND payment.kind = 'deposit'
        ORDER BY created_at DESC LIMIT 1
      ) p ON true
      LEFT JOIN LATERAL (
        SELECT total, deposit_percent, deposit_amount, balance_amount, line_items
        FROM estimate_snapshot
        WHERE estimate_snapshot.enquiry_id = e.id
        ORDER BY created_at DESC LIMIT 1
      ) es ON true
      LEFT JOIN LATERAL (
        SELECT json_agg(
          json_build_object(
            'email_type', email_type,
            'status', status,
            'attempt_count', attempt_count,
            'resend_count', resend_count,
            'last_error', last_error,
            'sent_at', sent_at,
            'updated_at', updated_at
          ) ORDER BY created_at ASC
        ) as email_logs
        FROM email_log
        WHERE email_log.enquiry_id = e.id
      ) el ON true
      ORDER BY b.created_at DESC, b.shoot_start DESC
    `);

    const bookings = rawBookings.map((b: any) => {
      const answers = typeof b.answers === "string" ? JSON.parse(b.answers) : (b.answers || {});
      const depositPercent = Number(b.estimate_deposit_percent) || 70;
      const rawLineItems =
        typeof b.estimate_line_items === "string"
          ? JSON.parse(b.estimate_line_items)
          : b.estimate_line_items || [];
      const baseLineItems = Array.isArray(rawLineItems)
        ? rawLineItems.filter(
            (it: any) => it?.category !== "day_of_charge" && !String(it?.id || "").startsWith("chg-")
          )
        : [];
      const dayOfCharges = Array.isArray(answers.day_of_charges) ? answers.day_of_charges : [];
      const chargeItems = dayOfCharges.map((c: any) => ({
        id: c.id,
        label: c.label,
        detail: c.note,
        amount: Number(c.amount) || 0,
        category: "day_of_charge",
      }));
      const chargesSum = chargeItems.reduce((s: number, c: any) => s + c.amount, 0);
      const hasBaseItems = baseLineItems.length > 0 && baseLineItems[0]?.id !== "custom-quote-line";
      const baseTotal = hasBaseItems
        ? baseLineItems.reduce((s: number, it: any) => s + (Number(it.amount) || 0), 0)
        : Number(answers.basePriceBeforeCharges ?? b.estimate_total ?? answers.agreedPrice ?? 0);
      const agreedPrice = Math.max(0, Math.round(baseTotal + chargesSum));
      const depositExpected =
        b.estimate_deposit_amount != null
          ? Number(b.estimate_deposit_amount)
          : Number(b.amount_expected || Math.round(baseTotal * (depositPercent / 100)));
      const depositRecorded = Number(b.amount_recorded || 0);
      const paidSoFar = depositRecorded > 0 ? depositRecorded : depositExpected;
      const balanceDue = Math.max(0, agreedPrice - paidSoFar);
      const holdAnchor = new Date(b.updated_at || b.created_at).getTime();

      return {
        id: b.id,
        enquiry_id: b.enquiry_id,
        shoot_start: b.shoot_start,
        shoot_end: b.shoot_end,
        location_type: b.location_type,
        location_detail: b.location_detail,
        status: b.booking_status,
        enquiry_stage: b.enquiry_stage,
        source: b.enquiry_source || "Website Booking Wizard",
        hold_expires_at:
          b.booking_status === "held"
            ? new Date(holdAnchor + HOLD_DURATION_MS).toISOString()
            : null,
        reschedule_count: b.reschedule_count,
        reference_code: b.reference_code,
        session_type: b.session_type,
        purpose_text: b.purpose_text,
        answers,
        agreed_price: agreedPrice,
        deposit_percent: depositPercent,
        deposit_expected: depositExpected,
        deposit_recorded: depositRecorded || depositExpected || 0,
        balance_due: balanceDue,
        bank_reference: b.bank_reference,
        payment_status: b.payment_status || null,
        line_items: [...baseLineItems, ...chargeItems],
        day_of_charges: Array.isArray(answers.day_of_charges) ? answers.day_of_charges : [],
        email_logs: Array.isArray(b.email_logs) ? b.email_logs : [],
        package_id: b.package_id || answers.packageId || null,
        custom_quote: Boolean(b.custom_quote),
        client: {
          id: b.client_id,
          name: b.client_name,
          whatsapp: b.whatsapp,
          email: b.client_email,
        },
        created_at: b.created_at,
      };
    });

    return NextResponse.json({ bookings });
  } catch (err: any) {
    console.error("[bookings GET error]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// PUT: update booking status or schedule
export async function PUT(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const { id, status, shootStart, shootEnd, locationType, locationDetail } = body;

    if (!id) {
      return NextResponse.json({ error: "Booking id is required" }, { status: 400 });
    }

    const prevRows = await sql.query(
      `SELECT id, enquiry_id, status, shoot_start FROM booking WHERE id = $1 LIMIT 1`,
      [id]
    );
    const prev = prevRows[0];
    const shootTimeChanged =
      Boolean(shootStart) &&
      (!prev?.shoot_start ||
        new Date(shootStart).toISOString() !== new Date(prev.shoot_start).toISOString());

    if (shootStart && shootTimeChanged) {
      const targetIso = new Date(shootStart).toISOString();
      const targetSlot = extractDateAndSlotWAT(targetIso);

      // 1. Check studio_calendar_locks (blocked days & locked slots)
      const lockRows = await sql.query(
        `SELECT value FROM settings WHERE key = 'studio_calendar_locks' LIMIT 1`
      ).catch(() => []);
      if (lockRows[0]?.value) {
        const locks = typeof lockRows[0].value === "string" ? JSON.parse(lockRows[0].value) : lockRows[0].value;
        const blockedDays = Array.isArray(locks.blockedDays) ? locks.blockedDays : [];
        const lockedSlots = Array.isArray(locks.lockedSlots) ? locks.lockedSlots : [];
        const isDayBlocked = blockedDays.some(
          (d: any) => (typeof d === "string" ? d : d.date) === targetSlot.date
        );
        if (isDayBlocked) {
          return NextResponse.json(
            { error: `Studio calendar is closed on ${targetSlot.date}. Pick an open date.` },
            { status: 409 }
          );
        }
        const norm = (s: string) => s.toUpperCase().replace(/[^0-9AMP]/g, "");
        const matchedLock = lockedSlots.find(
          (l: any) => l.date === targetSlot.date && norm(String(l.timeSlot || "")) === norm(targetSlot.timeSlot)
        );
        if (matchedLock) {
          return NextResponse.json(
            { error: `Slot ${targetSlot.timeSlot} on ${targetSlot.date} is locked${matchedLock.reason ? ` (${matchedLock.reason})` : ""}.` },
            { status: 409 }
          );
        }
      }

      // 2. Check existing active booking overlap
      const conflictRows = await sql.query(
        `SELECT b.id, e.reference_code
         FROM booking b
         LEFT JOIN enquiry e ON b.enquiry_id = e.id
         WHERE b.id != $1
           AND b.status NOT IN ('cancelled', 'expired')
           AND (b.status != 'held' OR b.updated_at >= NOW() - INTERVAL '20 hours')
           AND ABS(EXTRACT(EPOCH FROM (b.shoot_start - $2::timestamptz))) < 3600
         LIMIT 1`,
        [id, targetIso]
      ).catch(() => []);

      if (conflictRows.length > 0) {
        return NextResponse.json(
          {
            error: `Selected date & time overlaps booking ${conflictRows[0].reference_code || "on calendar"}. Pick another slot.`,
          },
          { status: 409 }
        );
      }
    }

    const updated = await sql.query(
      `UPDATE booking
       SET 
         status = COALESCE($1, status),
         shoot_start = COALESCE($2, shoot_start),
         shoot_end = COALESCE($3, shoot_end),
         location_type = COALESCE($4, location_type),
         location_detail = COALESCE($5, location_detail),
         reschedule_count = CASE WHEN $6 THEN COALESCE(reschedule_count, 0) + 1 ELSE COALESCE(reschedule_count, 0) END,
         updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        status || null,
        shootStart ? new Date(shootStart).toISOString() : null,
        shootEnd ? new Date(shootEnd).toISOString() : null,
        locationType || null,
        locationDetail || null,
        shootTimeChanged,
        id,
      ]
    );

    if (updated.length === 0) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    const bookingRow = updated[0];
    if (bookingRow.enquiry_id) {
      const newSlot = shootStart ? extractDateAndSlotWAT(shootStart) : null;

      if (shootStart && (status === "rescheduled" || shootTimeChanged)) {
        if (newSlot?.date && newSlot?.timeSlot) {
          await sql.query(
            `UPDATE enquiry
             SET answers = jsonb_set(
               jsonb_set(COALESCE(answers, '{}'::jsonb), '{selectedDate}', to_jsonb($1::text)),
               '{timeSlot}', to_jsonb($2::text)
             ),
             updated_at = NOW()
             WHERE id = $3`,
            [newSlot.date, newSlot.timeSlot, bookingRow.enquiry_id]
          ).catch(() => {});
        }
      }

      if (status === "completed") {
        await sql.query(
          `UPDATE enquiry SET stage = 'delivered', stage_entered_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [bookingRow.enquiry_id]
        ).catch(() => {});
        await syncLifecycleEmailsForEnquiry(sql, {
          enquiryId: bookingRow.enquiry_id,
          stage: "delivered",
          bookingId: id,
        });
      } else if (status === "cancelled") {
        await sql.query(
          `UPDATE enquiry SET stage = 'lost', closed_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [bookingRow.enquiry_id]
        ).catch(() => {});
        await dispatchBookingEmail(sql, "cancelled", { bookingId: id });
      } else if (status === "rescheduled" || shootTimeChanged) {
        const oldSlot = prev?.shoot_start ? extractDateAndSlotWAT(prev.shoot_start) : null;
        const oldDiffersFromNew =
          Boolean(shootTimeChanged) &&
          Boolean(oldSlot?.date) &&
          (oldSlot!.date !== newSlot?.date || oldSlot!.timeSlot !== newSlot?.timeSlot);
        const oldDateLabel =
          oldDiffersFromNew && oldSlot?.date
            ? `${formatReadableDateWAT(oldSlot.date)}${oldSlot.timeSlot ? ` at ${oldSlot.timeSlot}` : ""}`
            : undefined;
        await dispatchBookingEmail(sql, "rescheduled", { bookingId: id }, { oldDateLabel });
      } else if (status && status !== prev?.status) {
        if (status === "confirmed") {
          await dispatchBookingEmail(sql, "stage_updated", { bookingId: id });
        } else if (status === "held") {
          await dispatchBookingEmail(sql, "hold_started", { bookingId: id });
        }
      }
    }

    return NextResponse.json({ success: true, booking: bookingRow });
  } catch (err: any) {
    console.error("[bookings PUT error]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// DELETE: permanently delete a booking and its associated enquiry and records
export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    let id = searchParams.get("id");
    let ref = searchParams.get("ref");

    if (!id && !ref) {
      try {
        const body = await req.json();
        id = body.id;
        ref = body.ref;
      } catch (_) {}
    }

    if (!id && !ref) {
      return NextResponse.json({ error: "Booking id or ref is required" }, { status: 400 });
    }

    // Find the booking and associated enquiry_id
    let bookingRows: any[];
    if (id) {
      bookingRows = await sql.query(
        `SELECT b.id, b.enquiry_id, e.reference_code 
         FROM booking b 
         LEFT JOIN enquiry e ON b.enquiry_id = e.id 
         WHERE b.id = $1 LIMIT 1`,
        [id]
      );
    } else {
      bookingRows = await sql.query(
        `SELECT b.id, b.enquiry_id, e.reference_code 
         FROM booking b 
         LEFT JOIN enquiry e ON b.enquiry_id = e.id 
         WHERE e.reference_code = $1 LIMIT 1`,
        [ref]
      );
    }

    if (bookingRows.length === 0) {
      // Check if the provided id was actually an enquiry_id
      if (id) {
        const altRows = await sql.query(
          `SELECT b.id, b.enquiry_id, e.reference_code
           FROM enquiry e
           LEFT JOIN booking b ON b.enquiry_id = e.id
           WHERE e.id = $1 LIMIT 1`,
          [id]
        );
        if (altRows.length > 0) {
          bookingRows = altRows;
        }
      }
    }

    if (bookingRows.length === 0) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    const targetBooking = bookingRows[0];
    const bookingId = targetBooking.id;
    const enquiryId = targetBooking.enquiry_id;

    // Delete dependent records
    if (bookingId) {
      await sql.query(`DELETE FROM booking WHERE id = $1`, [bookingId]);
    }

    if (enquiryId) {
      await sql.query(`DELETE FROM payment WHERE enquiry_id = $1`, [enquiryId]);
      await sql.query(`DELETE FROM booking WHERE enquiry_id = $1`, [enquiryId]);
      await sql.query(`DELETE FROM estimate_snapshot WHERE enquiry_id = $1`, [enquiryId]);
      try {
        await sql.query(`DELETE FROM conversation WHERE enquiry_id = $1`, [enquiryId]);
      } catch (_) {}
      await sql.query(`DELETE FROM enquiry WHERE id = $1`, [enquiryId]);
    }

    return NextResponse.json({
      success: true,
      message: `Booking ${targetBooking.reference_code || ""} deleted successfully`,
      deletedBookingId: bookingId,
      deletedEnquiryId: enquiryId,
    });
  } catch (err: any) {
    console.error("[bookings DELETE error]", err);
    return NextResponse.json({ error: err.message || "Failed to delete booking" }, { status: 500 });
  }
}

