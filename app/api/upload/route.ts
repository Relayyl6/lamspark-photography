import { NextRequest, NextResponse } from "next/server";
import { uploadObject, PUBLIC_BUCKET, PRIVATE_BUCKET, getPrivateObjectUrl } from "@/lib/storage";
import { db } from "@/db";
import { assets, payments } from "@/db/schema";
import { analyzeReceiptWithGemini, verifyDepositAccounting } from "@/lib/ai/service";
import { v2 as cloudinary } from "cloudinary";
import crypto from "crypto";

function isCloudinaryReady(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

async function uploadToCloudinaryBuffer(
  buffer: Buffer,
  contentType: string,
  folder: string
): Promise<string> {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  const dataUri = `data:${contentType};base64,${buffer.toString("base64")}`;
  const res = await cloudinary.uploader.upload(dataUri, {
    folder,
    resource_type: "auto",
  });
  return res.secure_url;
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const partition = (formData.get("partition") as string) || "public";
    const enquiryId = formData.get("enquiryId") as string | null;
    const sessionType = formData.get("sessionType") as string | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = file.name.split(".").pop() || "png";
    const uniqueId = crypto.randomUUID();
    const safeFilename = `${uniqueId}.${ext}`;

    if (partition === "private") {
      let storageKey = `receipts/${safeFilename}`;
      let signedUrl = "";

      try {
        await uploadObject({
          bucket: PRIVATE_BUCKET,
          key: storageKey,
          body: buffer,
          contentType: file.type || "image/png",
        });
        signedUrl = await getPrivateObjectUrl(storageKey, 3600);
      } catch (s3Err) {
        console.warn("Private S3 upload failed, falling back to Cloudinary / data URI:", s3Err);
        if (isCloudinaryReady()) {
          signedUrl = await uploadToCloudinaryBuffer(buffer, file.type || "image/png", "lamsparks/receipts");
          storageKey = signedUrl;
        } else {
          signedUrl = `data:${file.type || "image/png"};base64,${buffer.toString("base64")}`;
          storageKey = signedUrl;
        }
      }

      // Save asset record
      const [newAsset] = await db
        .insert(assets)
        .values({
          storageKey,
          storageBucket: PRIVATE_BUCKET,
          kind: "receipt",
          sessionType: sessionType || "general",
          altText: `Bank transfer receipt for enquiry ${enquiryId || "general"}`,
        })
        .returning();

      // Analyze receipt image with Gemini Vision OCR
      let aiResult: any = { extractedAmount: null, reference: null, confidence: "low" };
      try {
        const base64Image = buffer.toString("base64");
        aiResult = await analyzeReceiptWithGemini(base64Image, file.type || "image/png");
      } catch (aiErr) {
        console.warn("AI receipt analysis skipped:", aiErr);
      }

      const expectedDeposit = Number(formData.get("expectedDeposit")) || 0;
      const totalAmount = Number(formData.get("totalAmount")) || 0;
      let accountingCheck = null;
      if (expectedDeposit > 0) {
        accountingCheck = verifyDepositAccounting(aiResult, expectedDeposit, totalAmount || undefined);
      }

      const combinedAiCheck = {
        ...aiResult,
        accountingCheck,
      };

      // If enquiryId is provided, record reported payment
      if (enquiryId) {
        await db.insert(payments).values({
          enquiryId,
          kind: "deposit",
          amountExpected: expectedDeposit || aiResult.extractedAmount || 0,
          amountRecorded: aiResult.extractedAmount || null,
          status: "reported",
          screenshotAssetId: newAsset.id,
          aiCheck: combinedAiCheck,
          bankReference: aiResult.reference || null,
        });
      }

      return NextResponse.json({
        success: true,
        assetId: newAsset.id,
        storageKey,
        privateUrl: signedUrl,
        url: signedUrl,
        aiCheck: combinedAiCheck,
        message: "Receipt uploaded and analyzed by AI successfully.",
      });
    }

    // Public asset (Portfolio, Event Galleries, Studio Content)
    let processedBuffer = buffer;
    let finalContentType = file.type || "image/jpeg";
    let finalSafeFilename = safeFilename;

    // Automatic Studio Image Optimization: Auto-rotate EXIF, Retina 4K/5K max (2880px), encode to studio-grade crisp WebP
    if (partition === "public" && (file.type?.startsWith("image/") || /\.(jpe?g|png|webp|heic|tiff)$/i.test(file.name))) {
      try {
        const sharp = require("sharp");
        processedBuffer = await sharp(buffer)
          .rotate() // Automatically orient camera photos based on EXIF tag
          .resize({
            width: 2880,
            height: 2880,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({
            quality: 92, // Studio-grade near-lossless fidelity (preserves micro-contrast, fabric weaves, hair, and skin tones)
            effort: 6, // Maximum precision compression
            smartSubsample: false, // Full photographic chroma fidelity without color blur
          })
          .toBuffer();

        finalContentType = "image/webp";
        finalSafeFilename = `${uniqueId}.webp`;
      } catch (sharpErr) {
        console.warn("Sharp image optimization fallback to raw buffer:", sharpErr);
        processedBuffer = buffer;
      }
    }

    let storageKey = `portfolio/${finalSafeFilename}`;
    let publicUrl = "";

    try {
      publicUrl = await uploadObject({
        bucket: PUBLIC_BUCKET,
        key: storageKey,
        body: processedBuffer,
        contentType: finalContentType,
      });
    } catch (s3Err) {
      console.warn("Public S3 upload failed, falling back to Cloudinary / data URI:", s3Err);
      if (isCloudinaryReady()) {
        publicUrl = await uploadToCloudinaryBuffer(processedBuffer, finalContentType, "lamsparks/uploads");
      } else {
        // Serverless-safe inline WebP fallback when read-only FS blocks local disk writes
        publicUrl = `data:${finalContentType};base64,${processedBuffer.toString("base64")}`;
      }
      storageKey = publicUrl;
    }

    const [newAsset] = await db
      .insert(assets)
      .values({
        storageKey: publicUrl,
        storageBucket: PUBLIC_BUCKET,
        kind: "image",
        sessionType: sessionType || "general",
        consentStatus: "portfolio",
        altText: file.name,
      })
      .returning();

    return NextResponse.json({
      success: true,
      assetId: newAsset.id,
      url: publicUrl,
      storageKey: publicUrl,
    });
  } catch (err: unknown) {
    console.error("Upload handler error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload processing failed" },
      { status: 500 }
    );
  }
}
