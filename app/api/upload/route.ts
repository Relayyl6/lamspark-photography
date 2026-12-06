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

async function toCompactDataUri(
  buffer: Buffer,
  contentType: string
): Promise<{ dataUri: string; contentType: string }> {
  if (contentType.startsWith("image/") || buffer.length > 0) {
    try {
      const sharp = require("sharp");
      const compact = await sharp(buffer)
        .rotate()
        .resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80, effort: 4 })
        .toBuffer();
      return {
        dataUri: `data:image/webp;base64,${compact.toString("base64")}`,
        contentType: "image/webp",
      };
    } catch {
      // Fall through to raw buffer data URI if non-image or sharp unavailable
    }
  }
  return {
    dataUri: `data:${contentType || "application/octet-stream"};base64,${buffer.toString("base64")}`,
    contentType: contentType || "application/octet-stream",
  };
}

async function storeFileWithFallback(params: {
  buffer: Buffer;
  contentType: string;
  bucket: string;
  storageKey: string;
  cloudinaryFolder: string;
  isPrivate?: boolean;
}): Promise<{ url: string; storageKey: string }> {
  try {
    const publicUrl = await uploadObject({
      bucket: params.bucket,
      key: params.storageKey,
      body: params.buffer,
      contentType: params.contentType,
    });
    const url = params.isPrivate ? await getPrivateObjectUrl(params.storageKey, 3600) : publicUrl;
    return { url, storageKey: params.storageKey };
  } catch (s3Err) {
    console.warn(`S3 upload failed (${params.storageKey}), trying Cloudinary / data URI fallback:`, s3Err);
  }

  if (isCloudinaryReady()) {
    try {
      const cloudUrl = await uploadToCloudinaryBuffer(
        params.buffer,
        params.contentType,
        params.cloudinaryFolder
      );
      return { url: cloudUrl, storageKey: cloudUrl };
    } catch (cloudErr) {
      console.warn("Cloudinary fallback failed, using inline data URI:", cloudErr);
    }
  }

  const { dataUri } = await toCompactDataUri(params.buffer, params.contentType);
  return { url: dataUri, storageKey: dataUri };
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
      const stored = await storeFileWithFallback({
        buffer,
        contentType: file.type || "image/png",
        bucket: PRIVATE_BUCKET,
        storageKey: `receipts/${safeFilename}`,
        cloudinaryFolder: "lamsparks/receipts",
        isPrivate: true,
      });
      const storageKey = stored.storageKey;
      const signedUrl = stored.url;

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

      const finalUrl = storageKey.startsWith("data:") ? `/api/assets/${newAsset.id}` : signedUrl;

      return NextResponse.json({
        success: true,
        assetId: newAsset.id,
        storageKey,
        privateUrl: finalUrl,
        url: finalUrl,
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

    const stored = await storeFileWithFallback({
      buffer: processedBuffer,
      contentType: finalContentType,
      bucket: PUBLIC_BUCKET,
      storageKey: `portfolio/${finalSafeFilename}`,
      cloudinaryFolder: "lamsparks/uploads",
      isPrivate: false,
    });
    const publicUrl = stored.url;
    const storageKey = stored.storageKey;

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

    const finalPublicUrl = storageKey.startsWith("data:") ? `/api/assets/${newAsset.id}` : publicUrl;

    return NextResponse.json({
      success: true,
      assetId: newAsset.id,
      url: finalPublicUrl,
      storageKey: finalPublicUrl,
    });
  } catch (err: unknown) {
    console.error("Upload handler error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload processing failed" },
      { status: 500 }
    );
  }
}
