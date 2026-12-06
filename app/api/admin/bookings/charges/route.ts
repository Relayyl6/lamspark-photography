import { NextRequest, NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import type { DayOfChargeItem } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

async function recomputeSnapshot(enquiryId: string, overrideBaseTotal?: number) {
  const rows = await sql.query(
    `SELECT e.id, e.answers, e.session_type,
            es.id as snap_id, es.line_items, es.total as snap_total, es.deposit_percent, es.deposit_amount,
            p.amount_recorded, p.amount_expected
     FROM enquiry e
     LEFT JOIN LATERAL (
       SELECT id, line_items, total, deposit_percent, deposit_amount
       FROM estimate_snapshot
       WHERE estimate_snapshot.enquiry_id = e.id
       ORDER BY created_at DESC LIMIT 1
     ) es ON true
     LEFT JOIN LATERAL (
       SELECT amount_recorded, amount_expected
       FROM payment
       WHERE payment.enquiry_id = e.id AND payment.kind = 'deposit'
       ORDER BY created_at DESC LIMIT 1
     ) p ON true
     WHERE e.id = $1
     LIMIT 1`,
    [enquiryId]
  );
  if (rows.length === 0) return null;

  const r = rows[0];
  const answers = typeof r.answers === "string" ? JSON.parse(r.answers) : r.answers || {};
  const charges: DayOfChargeItem[] = Array.isArray(answers.day_of_charges)
    ? answers.day_of_charges
    : [];
  const rawBaseItems = typeof r.line_items === "string" ? JSON.parse(r.line_items) : r.line_items || [];
  const nonChargeItems = Array.isArray(rawBaseItems)
    ? rawBaseItems.filter((item: any) => item?.category !== "day_of_charge")
    : [];

  let baseTotal = 0;
  if (overrideBaseTotal !== undefined) {
    baseTotal = Math.max(0, Math.round(overrideBaseTotal));
  } else if (nonChargeItems.length > 0 && nonChargeItems[0]?.id !== "custom-quote-line") {
    baseTotal = nonChargeItems.reduce((acc: number, it: any) => acc + (Number(it.amount) || 0), 0);
  } else {
    baseTotal = Math.max(0, Number(answers.basePriceBeforeCharges ?? r.snap_total ?? answers.agreedPrice ?? 0));
  }

  const chargesTotal = charges.reduce((acc, c) => acc + (Number(c.amount) || 0), 0);
  const newTotal = baseTotal + chargesTotal;
  const depositPercent = Number(r.deposit_percent) || 70;

  let depositAmount = Number(r.deposit_amount ?? 0);
  if (overrideBaseTotal !== undefined) {
    depositAmount = Math.round(baseTotal * (depositPercent / 100));
  } else if (!depositAmount && baseTotal > 0) {
    depositAmount = Math.round(baseTotal * (depositPercent / 100));
  }

  const paidSoFar = Number(r.amount_recorded || 0) > 0 ? Number(r.amount_recorded) : depositAmount;
  const balanceAmount = Math.max(0, newTotal - paidSoFar);

  const updatedBaseItems =
    overrideBaseTotal !== undefined
      ? [
          {
            id: "bespoke-quote",
            label: "Bespoke Session Investment (Quoted by Studio)",
            amount: baseTotal,
          },
        ]
      : nonChargeItems;

  const mergedLineItems = [
    ...updatedBaseItems,
    ...charges.map((c) => ({
      id: c.id,
      label: c.label,
      detail: c.note,
      amount: Number(c.amount) || 0,
      category: "day_of_charge",
    })),
  ];

  const updatedAnswers = {
    ...answers,
    basePriceBeforeCharges: baseTotal,
    agreedPrice: newTotal,
    chargesIncludedInTotal: true,
    day_of_charges: charges,
  };

  await sql.query(
    `UPDATE enquiry SET answers = $1, ${overrideBaseTotal !== undefined ? "custom_quote = false," : ""} updated_at = NOW() WHERE id = $2`,
    [JSON.stringify(updatedAnswers), enquiryId]
  );

  if (r.snap_id) {
    await sql.query(
      `UPDATE estimate_snapshot
       SET line_items = $1, total = $2, deposit_percent = $3, deposit_amount = $4, balance_amount = $5, updated_at = NOW()
       WHERE enquiry_id = $6`,
      [JSON.stringify(mergedLineItems), newTotal, depositPercent, depositAmount, balanceAmount, enquiryId]
    );
  } else {
    await sql.query(
      `INSERT INTO estimate_snapshot (id, enquiry_id, line_items, total, deposit_percent, deposit_amount, balance_amount, rules_version, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, '2026.12.v2', NOW(), NOW())`,
      [enquiryId, JSON.stringify(mergedLineItems), newTotal, depositPercent, depositAmount, balanceAmount]
    );
  }

  if (overrideBaseTotal !== undefined) {
    await sql
      .query(
        `UPDATE payment SET amount_expected = $1, updated_at = NOW() WHERE enquiry_id = $2 AND kind = 'deposit' AND status != 'recorded'`,
        [depositAmount, enquiryId]
      )
      .catch(() => {});
  }

  return {
    agreed_price: newTotal,
    deposit_percent: depositPercent,
    deposit_amount: depositAmount,
    balance_amount: balanceAmount,
    answers: updatedAnswers,
    line_items: mergedLineItems,
    day_of_charges: charges,
  };
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const { enquiryId, action } = body as {
      enquiryId?: string;
      action: "set_bespoke_price" | "add_charge" | "remove_charge";
      bespokeTotal?: number;
      charge?: {
        label: string;
        amount: number;
        note?: string;
        preset?: DayOfChargeItem["preset"];
        meta?: Record<string, any>;
      };
      chargeId?: string;
    };

    if (!enquiryId || !action) {
      return NextResponse.json({ error: "enquiryId and action are required" }, { status: 400 });
    }

    if (action === "set_bespoke_price") {
      const total = Number(body.bespokeTotal);
      if (!Number.isFinite(total) || total < 0) {
        return NextResponse.json({ error: "Valid bespokeTotal >= 0 is required" }, { status: 400 });
      }
      const updated = await recomputeSnapshot(enquiryId, total);
      return NextResponse.json({ success: true, ...updated });
    }

    const curRows = await sql.query(`SELECT answers FROM enquiry WHERE id = $1 LIMIT 1`, [enquiryId]);
    if (curRows.length === 0) {
      return NextResponse.json({ error: "Enquiry not found" }, { status: 404 });
    }
    const answers = typeof curRows[0].answers === "string" ? JSON.parse(curRows[0].answers) : curRows[0].answers || {};
    const existingCharges: DayOfChargeItem[] = Array.isArray(answers.day_of_charges) ? answers.day_of_charges : [];

    if (action === "add_charge") {
      const c = body.charge;
      if (!c?.label?.trim()) {
        return NextResponse.json({ error: "Charge label is required" }, { status: 400 });
      }
      const item: DayOfChargeItem = {
        id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: c.label.trim(),
        amount: Math.max(0, Math.round(Number(c.amount) || 0)),
        note: c.note?.trim() || undefined,
        preset: c.preset || "custom",
        meta: c.meta || undefined,
        createdAt: new Date().toISOString(),
        createdBy: admin.name || "Studio Admin",
      };

      const nextAnswers = { ...answers, day_of_charges: [...existingCharges, item] };
      await sql.query(`UPDATE enquiry SET answers = $1, updated_at = NOW() WHERE id = $2`, [
        JSON.stringify(nextAnswers),
        enquiryId,
      ]);

      const updated = await recomputeSnapshot(enquiryId);
      return NextResponse.json({ success: true, charge: item, ...updated });
    }

    if (action === "remove_charge") {
      const targetId = body.chargeId;
      const nextCharges = existingCharges.filter((c) => c.id !== targetId);
      const nextAnswers = { ...answers, day_of_charges: nextCharges };
      await sql.query(`UPDATE enquiry SET answers = $1, updated_at = NOW() WHERE id = $2`, [
        JSON.stringify(nextAnswers),
        enquiryId,
      ]);
      const updated = await recomputeSnapshot(enquiryId);
      return NextResponse.json({ success: true, ...updated });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    console.error("[admin/bookings/charges POST]", err);
    return NextResponse.json({ error: err.message || "Failed to update charges" }, { status: 500 });
  }
}
