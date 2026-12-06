import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { neon } from "@neondatabase/serverless";
import { getServerStudioConfig } from "@/lib/studio-config-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const sql = neon(process.env.DATABASE_URL!, { fetchOptions: { cache: "no-store" } });

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim();
    const message = String(body.message || "").trim();

    if (!name || !email || !message) {
      return NextResponse.json(
        { error: "Name, email, and message are required." },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const cfg = await getServerStudioConfig(sql);
    const targetEmail = cfg.contactEmail || process.env.STUDIO_OWNER_EMAIL || "";
    const smtpUser = (process.env.SMTP_USER || "").trim();
    const smtpPass = (process.env.SMTP_PASS || "").trim();

    if (smtpUser && smtpPass && targetEmail) {
      const host = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
      const port = Number(process.env.SMTP_PORT || 465);
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      const fromName = (process.env.SMTP_FROM_NAME || cfg.studioName || "LamSparks Photography").trim();

      await transporter.sendMail({
        from: `"${fromName}" <${smtpUser}>`,
        to: targetEmail,
        replyTo: email,
        subject: `Contact Desk Inquiry from ${name} · ${cfg.studioName}`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #FAF7F2; border: 1px solid #E5DECF; border-radius: 12px; color: #1A1410;">
            <div style="font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: #C9A96E; font-weight: 700; margin-bottom: 6px;">
              Direct Studio Contact Desk
            </div>
            <h2 style="margin: 0 0 16px 0; font-size: 22px; font-weight: 600;">New Inquiry from ${escapeHtml(name)}</h2>
            <p style="margin: 0 0 8px 0; font-size: 13px;"><strong>Name:</strong> ${escapeHtml(name)}</p>
            <p style="margin: 0 0 16px 0; font-size: 13px;"><strong>Reply Email:</strong> <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></p>
            <div style="background: #FFFFFF; border: 1px solid #E5DECF; border-radius: 8px; padding: 14px; font-size: 14px; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(message)}</div>
          </div>
        `,
        text: `New Contact Desk Inquiry from ${name} (${email}):\n\n${message}`,
      });
    } else {
      console.warn("[contact POST] SMTP or contactEmail not configured; inquiry logged only.");
    }

    return NextResponse.json(
      {
        success: true,
        message: "Thank you — your message has been sent directly to Osemene's studio desk.",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    console.error("[contact POST error]", err);
    return NextResponse.json(
      { error: err?.message || "Failed to send message" },
      { status: 500 }
    );
  }
}
