import { NextRequest, NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { evaluateInboxEligibility } from "@/lib/ai/studio-assistant";

const sql = neon(process.env.DATABASE_URL!);

// 1. Verification endpoint for Meta Instagram Graph API webhook
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const WEBHOOK_VERIFY_TOKEN =
    process.env.INSTAGRAM_VERIFY_TOKEN ||
    process.env.WHATSAPP_VERIFY_TOKEN ||
    "lamsparks_secure_token_2026";

  if (mode === "subscribe" && token === WEBHOOK_VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json({ error: "Instagram webhook verification failed" }, { status: 403 });
}

// 2. Inbound Instagram messages from Meta Graph API
export async function POST(req: NextRequest) {
  try {
    const payload = await req.json();

    const entries = payload?.entry || [];
    for (const entry of entries) {
      const messaging = entry?.messaging || [];

      for (const item of messaging) {
        const senderId = item.sender?.id; // Scoped Instagram User ID
        const textBody = item.message?.text || (item.message?.attachments ? "[Media / Photo Attachment]" : "");

        if (!senderId || !textBody) continue;

        const igHandle = `@ig_user_${senderId.slice(-4)}`;
        const igKey = `ig:${senderId}`;
        const existingClient = await sql.query(
          `SELECT c.id,
             EXISTS(SELECT 1 FROM enquiry e WHERE e.client_id = c.id) AS has_enquiry
           FROM client c
           WHERE c.whatsapp_e164 = $1 OR c.instagram_handle = $2
           LIMIT 1`,
          [igKey, igHandle]
        );

        const existingClientId: string | null = existingClient[0]?.id || null;
        let convId: string | null = null;
        let isVerifiedStudioClient = Boolean(existingClient[0]?.has_enquiry);

        if (existingClientId) {
          const convRows = await sql.query(
            `SELECT cv.id,
               EXISTS(
                 SELECT 1 FROM message m2
                 WHERE m2.conversation_id = cv.id
                   AND m2.direction = 'inbound'
                   AND m2.is_business = true
                   AND m2.category = 'business'
               ) AS has_biz_msg
             FROM conversation cv
             WHERE cv.client_id = $1 AND cv.channel = 'instagram'
             LIMIT 1`,
            [existingClientId]
          );
          convId = convRows[0]?.id || null;
          if (convRows[0]?.has_biz_msg) isVerifiedStudioClient = true;
        }

        let intentLabel = "session_inquiry";
        let decisionReason = "Verified studio client thread.";
        if (!isVerifiedStudioClient) {
          const { allowIntoInbox, decision } = await evaluateInboxEligibility({
            text: textBody.trim(),
            clientName: igHandle,
            history: [],
            state: { mode: "bot", botReplyTimes: [] },
            isVerifiedClient: false,
          });
          if (!allowIntoInbox) {
            continue;
          }
          intentLabel = decision.intent || "session_inquiry";
          decisionReason = decision.reply ? `${decision.reason} | Draft: ${decision.reply}` : decision.reason;
        }

        let clientId = existingClientId;
        if (!clientId) {
          const newClient = await sql.query(
            `INSERT INTO client (id, name, whatsapp_e164, instagram_handle, source_first, messaging_consent, created_at, updated_at)
             VALUES (gen_random_uuid(), $1, $2, $3, 'instagram_graph', true, NOW(), NOW())
             RETURNING id`,
            [igHandle, igKey, igHandle]
          );
          clientId = newClient[0].id;
        }

        if (!convId) {
          const newConv = await sql.query(
            `INSERT INTO conversation (id, client_id, channel, state, last_inbound_at, created_at, updated_at)
             VALUES (gen_random_uuid(), $1, 'instagram', 'bot', NOW(), NOW(), NOW())
             RETURNING id`,
            [clientId]
          );
          convId = newConv[0].id;
        }

        await sql.query(
          `INSERT INTO message (
            id, conversation_id, direction, body, status, ai_label, ai_draft, category, is_business, created_at, updated_at
          ) VALUES (
            gen_random_uuid(), $1, 'inbound', $2, 'delivered', $3, $4, 'business', true, NOW(), NOW()
          )`,
          [convId, textBody.trim(), intentLabel, decisionReason]
        );

        await sql.query(
          `UPDATE conversation SET last_inbound_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [convId]
        );
      }
    }

    return NextResponse.json({ status: "processed" });
  } catch (error: any) {
    console.error("[Instagram Webhook Error]", error);
    return NextResponse.json({ error: error.message || "Internal processing error" }, { status: 500 });
  }
}
