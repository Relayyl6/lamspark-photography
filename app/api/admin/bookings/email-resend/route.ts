import { NextRequest, NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import {
  getEmailLogsForEnquiry,
  resendLifecycleEmail,
  type LifecycleEmailType,
} from "@/lib/email/lifecycle";

const sql = neon(process.env.DATABASE_URL!);

export async function GET(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const enquiryId = searchParams.get("enquiryId");
    if (!enquiryId) {
      return NextResponse.json({ error: "enquiryId is required" }, { status: 400 });
    }
    const logs = await getEmailLogsForEnquiry(sql, enquiryId);
    return NextResponse.json({ success: true, ...logs });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const { enquiryId, emailType } = body as {
      enquiryId?: string;
      emailType?: LifecycleEmailType;
    };

    if (!enquiryId || !emailType) {
      return NextResponse.json(
        { error: "enquiryId and emailType are required" },
        { status: 400 }
      );
    }

    const result = await resendLifecycleEmail(sql, {
      enquiryId,
      emailType,
      triggeredBy: admin.name || "Studio Admin",
    });

    const logs = await getEmailLogsForEnquiry(sql, enquiryId);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || "Resend failed", ...logs },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      resendLogId: result.resendLogId,
      ...logs,
    });
  } catch (err: any) {
    console.error("[email-resend POST]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
