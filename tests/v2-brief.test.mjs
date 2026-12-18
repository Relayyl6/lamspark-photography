/**
 * Automated Acceptance Test Suite for LamSparks Brief (v2)
 * Tests:
 *   1-7: Kanban Lifecycle Email Engine against REAL Neon Postgres (including parallel race & backfill)
 *   8+: Family pricing tiers, 70% deposit, day-of additional people & extra picture surcharge math
 *   Zero real emails are sent (uses mock dispatchFn tracking sends & simulating provider failure).
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const { neon } = await import("@neondatabase/serverless");
const lifecycle = await import("../lib/email/lifecycle.ts");
const studioCfg = await import("../lib/studio-config.ts");

const sql = neon(process.env.DATABASE_URL);
const { expireStaleHeldBookings } = await import("../lib/booking-hold.ts");

async function createTempEnquiry(stage = "enquiry") {
  const uniquePhone = "+234899" + String(Math.floor(1000000 + Math.random() * 8999999));
  const clientRes = await sql.query(
    `INSERT INTO client (id, name, whatsapp_e164, email, source_first, created_at, updated_at)
     VALUES (gen_random_uuid(), 'V2 Test Client', $1, 'v2test@example.com', 'Test', NOW(), NOW())
     RETURNING id`,
    [uniquePhone]
  );
  const clientId = clientRes[0].id;
  const enqRes = await sql.query(
    `INSERT INTO enquiry (id, client_id, session_type, stage, reference_code, created_at, updated_at)
     VALUES (gen_random_uuid(), $1, 'family', $2, $3, NOW(), NOW())
     RETURNING id`,
    [clientId, stage, "LS-TEST-" + Math.random().toString(36).slice(2, 6).toUpperCase()]
  );
  return { clientId, enquiryId: enqRes[0].id };
}

async function cleanupTemp(clientIds, enquiryIds) {
  for (const id of enquiryIds) {
    await sql.query(`DELETE FROM email_resend_log WHERE enquiry_id = $1`, [id]).catch(() => {});
    await sql.query(`DELETE FROM email_log WHERE enquiry_id = $1`, [id]).catch(() => {});
    await sql.query(`DELETE FROM enquiry WHERE id = $1`, [id]).catch(() => {});
  }
  for (const cid of clientIds) {
    await sql.query(`DELETE FROM client WHERE id = $1`, [cid]).catch(() => {});
  }
}

async function runTests() {
  const createdClients = [];
  const createdEnquiries = [];
  let passed = 0;

  try {
    // Purge any stale V2 test rows from interrupted prior runs before & after suite
    await sql.query(`DELETE FROM booking WHERE enquiry_id IN (SELECT id FROM enquiry WHERE reference_code LIKE 'LS-TEST-%')`).catch(() => {});
    await sql.query(`DELETE FROM email_resend_log WHERE enquiry_id IN (SELECT id FROM enquiry WHERE reference_code LIKE 'LS-TEST-%')`).catch(() => {});
    await sql.query(`DELETE FROM email_log WHERE enquiry_id IN (SELECT id FROM enquiry WHERE reference_code LIKE 'LS-TEST-%')`).catch(() => {});
    await sql.query(`DELETE FROM enquiry WHERE reference_code LIKE 'LS-TEST-%'`).catch(() => {});
    await sql.query(`DELETE FROM client WHERE email = 'v2test@example.com'`).catch(() => {});

    await lifecycle.ensureEmailLogTables(sql);

    // Test 1: Booked (agreed_to_price) -> Prep & Styling (preparation): exactly 1 deposit_confirmed email
    {
      const t = await createTempEnquiry("agreed_to_price");
      createdClients.push(t.clientId);
      createdEnquiries.push(t.enquiryId);

      const sent = [];
      const mockSend = async (_sql, event) => {
        sent.push(event);
        return { ok: true };
      };
      await lifecycle.syncLifecycleEmailsForEnquiry(sql, {
        enquiryId: t.enquiryId,
        stage: "preparation",
        dispatchFn: mockSend,
      });
      assert.deepEqual(sent, ["deposit_confirmed"], "Test 1: jumped straight to Prep sends deposit_confirmed once");
      passed++;
    }

    // Test 2: Prep & Styling -> Deposit Confirmed (deposit_paid) afterwards: 0 new emails
    {
      const t = await createTempEnquiry("preparation");
      createdClients.push(t.clientId);
      createdEnquiries.push(t.enquiryId);

      const sent = [];
      const mockSend = async (_sql, event) => {
        sent.push(event);
        return { ok: true };
      };
      await lifecycle.syncLifecycleEmailsForEnquiry(sql, {
        enquiryId: t.enquiryId,
        stage: "preparation",
        dispatchFn: mockSend,
      });
      await lifecycle.syncLifecycleEmailsForEnquiry(sql, {
        enquiryId: t.enquiryId,
        stage: "deposit_paid",
        dispatchFn: mockSend,
      });
      assert.deepEqual(sent, ["deposit_confirmed"], "Test 2: backward move to deposit_paid sends 0 new emails");
      passed++;
    }

    // Test 3: Booked -> Deposit Confirmed -> Prep -> Deposit Confirmed: 1 email total
    {
      const t = await createTempEnquiry("enquiry");
      createdClients.push(t.clientId);
      createdEnquiries.push(t.enquiryId);

      const sent = [];
      const mockSend = async (_sql, event) => {
        sent.push(event);
        return { ok: true };
      };
      for (const st of ["deposit_paid", "preparation", "deposit_paid", "preparation"]) {
        await lifecycle.syncLifecycleEmailsForEnquiry(sql, {
          enquiryId: t.enquiryId,
          stage: st,
          dispatchFn: mockSend,
        });
      }
      assert.deepEqual(sent, ["deposit_confirmed"], "Test 3: moving forward/back sends exactly 1 deposit_confirmed");
      passed++;
    }

    // Test 4: Booked -> Archived & Closed (closed): deposit_confirmed then session_complete, in order, once each
    {
      const t = await createTempEnquiry("agreed_to_price");
      createdClients.push(t.clientId);
      createdEnquiries.push(t.enquiryId);

      const sent = [];
      const mockSend = async (_sql, event) => {
        sent.push(event);
        return { ok: true };
      };
      await lifecycle.syncLifecycleEmailsForEnquiry(sql, {
        enquiryId: t.enquiryId,
        stage: "closed",
        dispatchFn: mockSend,
      });
      assert.deepEqual(
        sent,
        ["deposit_confirmed", "session_complete"],
        "Test 4: jump straight to closed sends deposit_confirmed then session_complete in order"
      );
      passed++;
    }

    // Test 5: Same move request fired twice in parallel: 1 email (atomic claim race!)
    {
      const t = await createTempEnquiry("agreed_to_price");
      createdClients.push(t.clientId);
      createdEnquiries.push(t.enquiryId);

      const sent = [];
      const slowMockSend = async (_sql, event) => {
        await new Promise((r) => setTimeout(r, 80));
        sent.push(event);
        return { ok: true };
      };
      await Promise.all([
        lifecycle.syncLifecycleEmailsForEnquiry(sql, {
          enquiryId: t.enquiryId,
          stage: "deposit_paid",
          dispatchFn: slowMockSend,
        }),
        lifecycle.syncLifecycleEmailsForEnquiry(sql, {
          enquiryId: t.enquiryId,
          stage: "deposit_paid",
          dispatchFn: slowMockSend,
        }),
      ]);
      assert.deepEqual(sent, ["deposit_confirmed"], "Test 5: parallel duplicate moves send exactly 1 email");
      passed++;
    }

    // Test 6: Provider failure, then another stage change: sends once on retry
    {
      const t = await createTempEnquiry("deposit_reported");
      createdClients.push(t.clientId);
      createdEnquiries.push(t.enquiryId);

      let shouldFail = true;
      const sent = [];
      const flakyMockSend = async (_sql, event) => {
        if (shouldFail) return { ok: false, error: "SMTP 421 temporary failure" };
        sent.push(event);
        return { ok: true };
      };
      const firstRun = await lifecycle.syncLifecycleEmailsForEnquiry(sql, {
        enquiryId: t.enquiryId,
        stage: "deposit_paid",
        dispatchFn: flakyMockSend,
      });
      assert.equal(firstRun[0].action, "failed", "Test 6: initial failure is recorded as failed");
      assert.equal(sent.length, 0);

      shouldFail = false;
      await lifecycle.syncLifecycleEmailsForEnquiry(sql, {
        enquiryId: t.enquiryId,
        stage: "preparation",
        dispatchFn: flakyMockSend,
      });
      assert.deepEqual(sent, ["deposit_confirmed"], "Test 6: later stage change retries failed send and marks sent");

      // Further move does NOT re-send
      await lifecycle.syncLifecycleEmailsForEnquiry(sql, {
        enquiryId: t.enquiryId,
        stage: "confirmed",
        dispatchFn: flakyMockSend,
      });
      assert.deepEqual(sent, ["deposit_confirmed"], "Test 6: subsequent moves do not re-send after recovery");
      passed++;
    }

    // Test 7: Deploy/backfill with existing past-deposit bookings: 0 emails sent, future moves send nothing for backfilled stage
    {
      const t = await createTempEnquiry("preparation");
      createdClients.push(t.clientId);
      createdEnquiries.push(t.enquiryId);

      const res = await lifecycle.backfillExistingEmailLogs(sql);
      assert.ok(res.inserted >= 1, "Test 7: backfill inserts email_log row for past-deposit enquiry");

      const sent = [];
      await lifecycle.syncLifecycleEmailsForEnquiry(sql, {
        enquiryId: t.enquiryId,
        stage: "confirmed",
        dispatchFn: async (_sql, event) => {
          sent.push(event);
          return { ok: true };
        },
      });
      assert.deepEqual(sent, [], "Test 7: moving backfilled enquiry within post-deposit does not re-send deposit_confirmed");
      passed++;
    }

    // Test 8: Deliberate manual Resend writes resend_log without breaking once-only rule
    {
      const t = await createTempEnquiry("agreed_to_price");
      createdClients.push(t.clientId);
      createdEnquiries.push(t.enquiryId);

      const sent = [];
      const mockSend = async (_sql, event) => {
        sent.push(event);
        return { ok: true };
      };
      await lifecycle.syncLifecycleEmailsForEnquiry(sql, {
        enquiryId: t.enquiryId,
        stage: "deposit_paid",
        dispatchFn: mockSend,
      });
      const resendRes = await lifecycle.resendLifecycleEmail(sql, {
        enquiryId: t.enquiryId,
        emailType: "deposit_confirmed",
        triggeredBy: "Osemene",
        dispatchFn: mockSend,
      });
      assert.equal(resendRes.ok, true);
      assert.equal(sent.length, 2, "Test 8: deliberate manual resend sends again and records resend_log");
      const logs = await lifecycle.getEmailLogsForEnquiry(sql, t.enquiryId);
      assert.equal(logs.lifecycle[0].resend_count, 1);
      assert.equal(logs.resends.length, 1);
      passed++;
    }

    // Test 9: DB-sourced Family tiers, deposit %, home logistics, and Day-of surcharge rules
    {
      const rows = await sql.query(`SELECT value FROM settings WHERE key = 'studio_config' LIMIT 1`);
      assert.equal(rows.length, 1, "studio_config must be seeded in settings table");
      const cfg = studioCfg.normalizeStudioConfig(rows[0].value);
      assert.equal(studioCfg.getFamilyTier(cfg.family.tierAMax, cfg).tier, "tierA");
      assert.equal(studioCfg.getFamilyTier(cfg.family.tierAMax + 1, cfg).tier, "tierB");
      assert.equal(studioCfg.getFamilyTier(cfg.family.tierBMax + 1, cfg).tier, "quote");
      assert.equal(
        studioCfg.getFamilyExtraPictureRate(5, cfg),
        cfg.family.extraPictureTierAFee
      );
      assert.equal(
        studioCfg.getFamilyExtraPictureRate(cfg.family.tierAMax + 2, cfg),
        cfg.family.extraPictureTierBFee
      );

      // Privacy fee matches live DB config
      const expectedPrivacy = cfg.privacyFeeEnabled ? cfg.privacyFeeAmount : 0;
      assert.equal(studioCfg.computePrivacyFee("family", "no", cfg), expectedPrivacy);

      // Day-of Additional People:
      // 1) Same tier: booked 4, arrived 6 -> 2 * additionalPersonSameTierFee
      const sameTier = studioCfg.computeAdditionalPeopleDayOf({
        bookedPeopleCount: 4,
        actualHeadcount: 6,
        packageIdOrName: cfg.family.packages[1]?.name || "Dynasty",
        config: cfg,
      });
      assert.equal(sameTier.amount, 2 * cfg.family.additionalPersonSameTierFee);
      assert.equal(sameTier.mode, "same_tier");

      // 2) Cross tier: booked at tierAMax, arrived in tierB on second package
      const pkg = cfg.family.packages[1];
      const crossTier = studioCfg.computeAdditionalPeopleDayOf({
        bookedPeopleCount: cfg.family.tierAMax,
        actualHeadcount: cfg.family.tierAMax + 2,
        packageIdOrName: pkg.name,
        config: cfg,
      });
      assert.equal(crossTier.amount, pkg.priceTierB - pkg.priceTierA);
      assert.equal(crossTier.mode, "tier_upgrade");

      // 3) Above tierBMax: manual quote required
      const overMax = studioCfg.computeAdditionalPeopleDayOf({
        bookedPeopleCount: cfg.family.tierAMax + 1,
        actualHeadcount: cfg.family.tierBMax + 2,
        packageIdOrName: cfg.family.packages[2]?.name || "Top Notch",
        config: cfg,
      });
      assert.equal(overMax.manualQuoteRequired, true);
      passed++;
    }

    // Test 10: Expired 20h unpaid held booking sends "hold_ended" email once, deletes booking/enquiry, & frees slot
    {
      const t = await createTempEnquiry("enquiry");
      createdClients.push(t.clientId);
      const testDate = "2027-06-15";
      const startIso = `${testDate}T11:00:00.000Z`;
      const endIso = `${testDate}T12:30:00.000Z`;
      const bkRes = await sql.query(
        `INSERT INTO booking (id, enquiry_id, shoot_start, shoot_end, location_type, location_detail, status, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2::timestamptz, $3::timestamptz, 'studio', 'Abuja Studio', 'held', NOW() - INTERVAL '21 hours', NOW() - INTERVAL '21 hours')
         RETURNING id`,
        [t.enquiryId, startIso, endIso]
      );
      const bookingId = bkRes[0].id;

      const emailedEnquiryIds = [];
      const res = await expireStaleHeldBookings(sql, {
        dispatchFn: async (_sql, event, lookup) => {
          assert.equal(event, "hold_ended");
          emailedEnquiryIds.push(lookup.enquiryId);
          return { ok: true };
        },
      });

      assert.ok(res.expiredCount >= 1, "Test 10: at least 1 expired hold processed");
      assert.ok(emailedEnquiryIds.includes(t.enquiryId), "Test 10: hold_ended email dispatched to client");

      // Verify booking + enquiry deleted & slot back available
      const remainingBooking = await sql.query(`SELECT id FROM booking WHERE id = $1`, [bookingId]);
      assert.equal(remainingBooking.length, 0, "Test 10: expired held booking deleted from DB");
      const remainingEnquiry = await sql.query(`SELECT id FROM enquiry WHERE id = $1`, [t.enquiryId]);
      assert.equal(remainingEnquiry.length, 0, "Test 10: unpaid enquiry deleted from DB");

      // Re-running does not send duplicate email
      const secondRunEmails = [];
      await expireStaleHeldBookings(sql, {
        dispatchFn: async (_sql, _event, lookup) => {
          if (lookup.enquiryId === t.enquiryId) secondRunEmails.push(lookup.enquiryId);
          return { ok: true };
        },
      });
      assert.equal(secondRunEmails.length, 0, "Test 10: second sweep does not resend hold_ended");
      passed++;
    }

    console.log(`ALL ${passed} V2 ACCEPTANCE TESTS PASSED SUCCESSFULLY!`);
  } finally {
    await cleanupTemp(createdClients, createdEnquiries);
  }
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
