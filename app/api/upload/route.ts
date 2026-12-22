// app/api/upload/route.ts
import { NextRequest } from "next/server";
import { getServerSession } from "@/lib/get-session";
import { prisma } from "@/lib/prisma";
import { apiSuccess, apiError } from "@/lib/api-helper";
import ImageKit from "imagekit";

const MAX_FILES = 4;
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const imagekit = new ImageKit({
  publicKey: process.env.IMAGEKIT_PUBLIC_KEY!,
  privateKey: process.env.IMAGEKIT_PRIVATE_KEY!,
  urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT!,
});

function hasValidImageSignature(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;

  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (mimeType === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }

  return false;
}

function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() || "image";
  return base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session?.user) {
    return apiError("Unauthorized", 401);
  }

  if (session.user.role !== "seller" && session.user.role !== "admin") {
    return apiError("Only sellers and admins can upload product images", 403);
  }

  if (session.user.role === "seller") {
    const store = await prisma.store.findUnique({
      where: { userId: session.user.id },
      select: { id: true, isActive: true },
    });
    if (!store || !store.isActive) {
      return apiError("Active store required to upload product images", 403);
    }
  }

  try {
    const formData = await req.formData();
    const rawFiles = formData.getAll("images");
    const files = rawFiles.filter((f): f is File => f instanceof File);

    if (files.length === 0) {
      return apiError("No files uploaded", 400);
    }

    if (files.length > MAX_FILES) {
      return apiError(`You can upload at most ${MAX_FILES} images at once`, 400);
    }

    const preparedFiles: { buffer: Buffer; fileName: string }[] = [];

    for (const file of files) {
      if (!ALLOWED_MIME_TYPES.has(file.type)) {
        return apiError(
          `Unsupported file type "${file.type}". Only JPEG, PNG, and WebP images are allowed.`,
          400,
        );
      }

      if (file.size === 0 || file.size > MAX_FILE_SIZE_BYTES) {
        return apiError(
          `File "${file.name}" exceeds the 5 MB size limit or is empty.`,
          400,
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      if (!hasValidImageSignature(buffer, file.type)) {
        return apiError(
          `File "${file.name}" content does not match its declared image type.`,
          400,
        );
      }

      preparedFiles.push({
        buffer,
        fileName: `${Date.now()}-${sanitizeFileName(file.name)}`,
      });
    }

    const uploadPromises = preparedFiles.map(async ({ buffer, fileName }) => {
      const response = await imagekit.upload({
        file: buffer,
        fileName,
        folder: "/products",
        useUniqueFileName: true,
      });

      return response.url;
    });

    const urls = await Promise.all(uploadPromises);

    return apiSuccess({ urls });
  } catch (error) {
    console.error("Upload error:", error);
    return apiError("Failed to upload files", 500);
  }
}
