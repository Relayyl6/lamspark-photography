import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { neon } from "@neondatabase/serverless";
import { verifyDepositAccounting } from "@/lib/ai/service";
import { dispatchBookingEmail } from "@/lib/email/mailer";
import { syncLifecycleEmailsForEnquiry } from "@/lib/email/lifecycle";
import { getServerStudioConfig } from "@/lib/studio-config-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

// GET: fetch pending deposit queue + awaiting/held bookings available for manual confirmation
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const [studioCfg, rawDeposits, awaitingRows] = await Promise.all([
      getServerStudioConfig(sql).catch(() => null),
      sql.query(`
        SELECT 
          e.id,
          e.reference_code,
          e.client_id,
          e.session_type,
          e.stage,
          e.purpose_text,
          e.feeling_text,
          e.answers,
          e.created_at,
          c.name as client_name,
          c.whatsapp_e164 as whatsapp,
          c.email as client_email,
          p.id as payment_id,
          p.amount_expected,
          p.amount_recorded,
          p.status as payment_status,
          p.screenshot_asset_id,
          p.bank_reference,
          p.recorded_by,
          p.recorded_at,
          p.ai_check,
          est.total as est_total,
          est.deposit_amount as est_deposit_amount,
          est.deposit_percent as est_deposit_percent
        FROM enquiry e
        JOIN client c ON e.client_id = c.id
        LEFT JOIN LATERAL (
          SELECT id, amount_expected, amount_recorded, status, screenshot_asset_id, bank_reference, recorded_by, recorded_at, ai_check, created_at
          FROM payment
          WHERE payment.enquiry_id = e.id AND payment.kind = 'deposit'
          ORDER BY payment.created_at DESC LIMIT 1
        ) p ON true
        LEFT JOIN LATERAL (
          SELECT total, deposit_amount, deposit_percent
          FROM estimate_snapshot
          WHERE estimate_snapshot.enquiry_id = e.id
          ORDER BY estimate_snapshot.created_at DESC LIMIT 1
        ) est ON true
        WHERE (e.stage = 'deposit_reported' OR p.status = 'reported')
          AND e.stage NOT IN ('deposit_paid', 'deposit_confirmed', 'preparation', 'confirmed', 'shot', 'editing', 'client_review', 'delivered', 'closed', 'lost')
        ORDER BY COALESCE(p.created_at, e.updated_at, e.created_at) DESC
      `),
      sql.query(`
        SELECT
          e.id,
          e.reference_code,
          e.session_type,
          e.stage,
          e.purpose_text,
          e.answers,
          c.name as client_name,
          c.whatsapp_e164 as whatsapp,
          est.total as est_total,
          est.deposit_amount as est_deposit_amount,
          est.deposit_percent as est_deposit_percent,
          b.shoot_start,
          b.status as booking_status
        FROM enquiry e
        JOIN client c ON e.client_id = c.id
        LEFT JOIN booking b ON b.enquiry_id = e.id
        LEFT JOIN LATERAL (
          SELECT total, deposit_amount, deposit_percent
          FROM estimate_snapshot
          WHERE estimate_snapshot.enquiry_id = e.id
          ORDER BY estimate_snapshot.created_at DESC LIMIT 1
        ) est ON true
        WHERE e.stage IN ('enquiry', 'agreed_to_price', 'deposit_reported')
          AND COALESCE(b.status, 'held') NOT IN ('cancelled', 'expired', 'confirmed', 'completed')
        ORDER BY e.created_at DESC
        LIMIT 40
      `),
    ]);

    const deposits = rawDeposits.map((d: any) => {
      const answers = typeof d.answers === "string" ? JSON.parse(d.answers) : (d.answers || {});
      const agreedPrice = Number(d.est_total || answers.agreedPrice || 0);
      const depositPct = Number(d.est_deposit_percent || studioCfg?.depositPercent || 70);
      const expectedDeposit = Number(
        d.amount_expected || d.est_deposit_amount || Math.round(agreedPrice * (depositPct / 100))
      );
      const parsedAiCheck = typeof d.ai_check === "string" ? JSON.parse(d.ai_check) : d.ai_check;
      const accountingCheck = verifyDepositAccounting(
        parsedAiCheck || {},
        expectedDeposit,
        agreedPrice
      );

      const rawScreenshot = d.screenshot_asset_id ? String(d.screenshot_asset_id) : null;
      const screenshotUrl = rawScreenshot
        ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawScreenshot)
          ? `/api/assets/${rawScreenshot}`
          : rawScreenshot
        : answers.receiptUrl || null;

      return {
        id: d.id,
        reference_code: d.reference_code,
        client_id: d.client_id,
        client_name: d.client_name,
        whatsapp: d.whatsapp,
        client_email: d.client_email,
        session_type: d.session_type,
        stage: d.stage,
        purpose_text: d.purpose_text,
        agreed_price: agreedPrice,
        deposit_percent: depositPct,
        deposit_screenshot_url: screenshotUrl,
        payment: {
          id: d.payment_id || null,
          amountExpected: expectedDeposit,
          amountRecorded: d.amount_recorded ?? null,
          status: d.payment_status || "reported",
          bankReference: d.bank_reference || null,
          aiCheck: parsedAiCheck || null,
          accountingCheck,
        },
        created_at: d.created_at,
      };
    });

    const manualEligibleBookings = awaitingRows.map((r: any) => {
      const answers = typeof r.answers === "string" ? JSON.parse(r.answers) : (r.answers || {});
      const total = Number(r.est_total || answers.agreedPrice || 0);
      const pct = Number(r.est_deposit_percent || studioCfg?.depositPercent || 70);
      const dep = Number(r.est_deposit_amount || Math.round(total * (pct / 100)));
      return {
        id: r.id,
        reference_code: r.reference_code,
        client_name: r.client_name,
        whatsapp: r.whatsapp,
        session_type: r.session_type,
        stage: r.stage,
        booking_status: r.booking_status,
        total,
        expectedDeposit: dep,
      };
    });

    return NextResponse.json(
      { deposits, manualEligibleBookings },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err: any) {
    console.error("[deposits GET error]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// PUT: verify & record or reject deposit
export async function PUT(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const { enquiryId, action, bankReference, amountRecorded, reason } = body;

    if (!enquiryId || !action) {
      return NextResponse.json({ error: "enquiryId and action are required" }, { status: 400 });
    }

    if (action === "verify") {
      if (!bankReference?.trim()) {
        return NextResponse.json({ error: "bankReference is required to verify deposit" }, { status: 400 });
      }

      // 1. Update or insert Deposit Payment record (handles bookings reported without a payment row yet)
      const updatedPay = await sql.query(
        `UPDATE payment
         SET 
           status = 'recorded',
           bank_reference = $1,
           amount_recorded = COALESCE($2, amount_expected),
           screenshot_asset_id = COALESCE($5, screenshot_asset_id),
           recorded_by = $3,
           recorded_at = NOW(),
           updated_at = NOW()
         WHERE enquiry_id = $4 AND kind = 'deposit'
         RETURNING id`,
        [
          bankReference.trim(),
          amountRecorded ? Number(amountRecorded) : null,
          admin.name,
          enquiryId,
          body.screenshotAssetId || null,
        ]
      );

      if (updatedPay.length === 0) {
        await sql.query(
          `INSERT INTO payment (
             id, enquiry_id, kind, amount_expected, amount_recorded, status,
             screenshot_asset_id, bank_reference, recorded_by, recorded_at, created_at, updated_at
           ) VALUES (
             gen_random_uuid(), $1, 'deposit', COALESCE($2, 0), COALESCE($2, 0), 'recorded',
             $3, $4, $5, NOW(), NOW(), NOW()
           )`,
          [
            enquiryId,
            amountRecorded ? Number(amountRecorded) : 0,
            body.screenshotAssetId || null,
            bankReference.trim(),
            admin.name,
          ]
        );
      }

      // 2. Advance Enquiry Stage to 'deposit_paid'
      const updatedEnquiry = await sql.query(
        `UPDATE enquiry
         SET 
           stage = 'deposit_paid',
           waiting_on = 'us',
           stage_entered_at = NOW(),
           updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [enquiryId]
      );

      // 3. Confirm existing held/pending booking row or create fallback if none exists
      const updatedBooking = await sql.query(
        `UPDATE booking
         SET status = 'confirmed',
             updated_at = NOW()
         WHERE enquiry_id = $1 AND status != 'cancelled'
         RETURNING id`,
        [enquiryId]
      );

      if (updatedBooking.length === 0) {
        await sql.query(
          `INSERT INTO booking (
             id, enquiry_id, shoot_start, shoot_end, location_type, status, created_at, updated_at
           )
           VALUES (
             gen_random_uuid(), $1, NOW() + INTERVAL '14 days', NOW() + INTERVAL '14 days' + INTERVAL '2 hours', 'studio', 'confirmed', NOW(), NOW()
           )`,
          [enquiryId]
        );
      }

      // Send Deposit Confirmed + Crisp Invoice email idempotently via lifecycle email sync
      await syncLifecycleEmailsForEnquiry(sql, {
        enquiryId,
        stage: "deposit_paid",
        bookingId: updatedBooking[0]?.id || null,
      });

      return NextResponse.json({
        success: true,
        message: `Deposit verified & recorded with bank reference ${bankReference}. Moved to Deposit Confirmed.`,
        enquiry: updatedEnquiry[0],
      });
    } else if (action === "reject") {
      // Reject payment
      await sql.query(
        `UPDATE payment
         SET 
           status = 'rejected',
           updated_at = NOW()
         WHERE enquiry_id = $1 AND kind = 'deposit'`,
        [enquiryId]
      );

      // Revert enquiry stage to 'agreed_to_price'
      const updatedEnquiry = await sql.query(
        `UPDATE enquiry
         SET 
           stage = 'agreed_to_price',
           waiting_on = 'client',
           stage_entered_at = NOW(),
           updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [enquiryId]
      );

      await dispatchBookingEmail(sql, "stage_updated", { enquiryId });

      return NextResponse.json({
        success: true,
        message: `Deposit rejected: ${reason || "Unverified bank transfer"}. Moved to Agreed to Price.`,
        enquiry: updatedEnquiry[0],
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    console.error("[deposits PUT error]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
