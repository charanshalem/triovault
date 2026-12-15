import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Readable } from "node:stream";
import { env } from "../config/env.js";
import { getR2Client } from "../config/r2.js";

export function buildR2ObjectKey(ownerId: string, fileId: string, sanitizedName: string): string {
  const cleanName = sanitizedName.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `vault/${ownerId}/${fileId}/${cleanName}`;
}

export function buildThumbnailR2Key(ownerId: string, fileId: string): string {
  return `thumbnails/${ownerId}/${fileId}.webp`;
}

export async function createPresignedUploadUrl(params: {
  key: string;
  contentType: string;
  contentLength: number;
}): Promise<string> {
  const client = getR2Client();
  const command = new PutObjectCommand({
    Bucket: env.R2_BUCKET_NAME,
    Key: params.key,
    ContentType: params.contentType,
    ContentLength: params.contentLength,
  });
  return getSignedUrl(client, command, { expiresIn: env.R2_PRESIGNED_UPLOAD_TTL_SECONDS });
}

export async function createPresignedDownloadUrl(params: {
  key: string;
  filename: string;
  inline?: boolean;
  contentType?: string;
}): Promise<string> {
  const client = getR2Client();
  const safeFilename = params.filename.replace(/["\r\n]/g, "_");
  const disposition = params.inline
    ? `inline; filename="${safeFilename}"`
    : `attachment; filename="${safeFilename}"`;

  const command = new GetObjectCommand({
    Bucket: env.R2_BUCKET_NAME,
    Key: params.key,
    ResponseContentDisposition: disposition,
    ...(params.contentType ? { ResponseContentType: params.contentType } : {}),
  });
  return getSignedUrl(client, command, { expiresIn: env.R2_PRESIGNED_DOWNLOAD_TTL_SECONDS });
}

export async function initiateMultipartUpload(params: {
  key: string;
  contentType: string;
}): Promise<string> {
  const client = getR2Client();
  const res = await client.send(
    new CreateMultipartUploadCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: params.key,
      ContentType: params.contentType,
    })
  );
  if (!res.UploadId) {
    throw new Error("Failed to initiate R2 multipart upload");
  }
  return res.UploadId;
}

export async function createPresignedPartUrl(params: {
  key: string;
  uploadId: string;
  partNumber: number;
}): Promise<string> {
  const client = getR2Client();
  const command = new UploadPartCommand({
    Bucket: env.R2_BUCKET_NAME,
    Key: params.key,
    UploadId: params.uploadId,
    PartNumber: params.partNumber,
  });
  return getSignedUrl(client, command, { expiresIn: env.R2_PRESIGNED_UPLOAD_TTL_SECONDS });
}

export async function completeMultipartUpload(params: {
  key: string;
  uploadId: string;
  parts: Array<{ ETag: string; PartNumber: number }>;
}): Promise<void> {
  const client = getR2Client();
  await client.send(
    new CompleteMultipartUploadCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: params.key,
      UploadId: params.uploadId,
      MultipartUpload: {
        Parts: [...params.parts].sort((a, b) => a.PartNumber - b.PartNumber),
      },
    })
  );
}

export async function abortMultipartUpload(params: {
  key: string;
  uploadId: string;
}): Promise<void> {
  const client = getR2Client();
  await client.send(
    new AbortMultipartUploadCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: params.key,
      UploadId: params.uploadId,
    })
  );
}

export async function headR2Object(key: string): Promise<{ contentLength: number; contentType?: string }> {
  const client = getR2Client();
  const res = await client.send(
    new HeadObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
    })
  );
  return {
    contentLength: res.ContentLength ?? 0,
    contentType: res.ContentType,
  };
}

export async function getR2ObjectStream(key: string): Promise<Readable> {
  const client = getR2Client();
  const res = await client.send(
    new GetObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
    })
  );
  if (!res.Body) {
    throw new Error("Empty body returned from R2");
  }
  return res.Body as Readable;
}

export async function putR2ObjectBuffer(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<void> {
  const client = getR2Client();
  await client.send(
    new PutObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
    })
  );
}

export async function deleteR2Object(key: string): Promise<void> {
  const client = getR2Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
    })
  );
}
