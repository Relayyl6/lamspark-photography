import { NextRequest, NextResponse } from "next/server";
import { calculateEstimate } from "@/lib/estimate/engine";
import { getLiveSessionTypes, getLivePackages } from "@/lib/catalog/live";
import { getServerStudioConfig } from "@/lib/studio-config-server";
import { BookingAnswers, SessionTypeSlug } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { sessionType, answers, packageId } = body as {
      sessionType: SessionTypeSlug;
      answers: BookingAnswers;
      packageId?: string;
    };

    if (!sessionType) {
      return NextResponse.json(
        { error: "sessionType is required" },
        { status: 400 }
      );
    }

    const [liveSessions, livePackages, studioConfig] = await Promise.all([
      getLiveSessionTypes(),
      getLivePackages(sessionType),
      getServerStudioConfig(),
    ]);

    const estimate = calculateEstimate(
      sessionType,
      answers || {},
      packageId,
      livePackages,
      liveSessions[sessionType],
      studioConfig
    );

    return NextResponse.json({
      success: true,
      estimate,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to calculate estimate" },
      { status: 500 }
    );
  }
}
