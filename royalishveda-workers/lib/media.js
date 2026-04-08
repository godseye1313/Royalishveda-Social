/**
 * RoyalishVeda — Media Compression + Supabase Storage
 *
 * Handles the post-generation pipeline:
 *   1. Download raw media from Fal.ai CDN
 *   2. Compress with ffmpeg (enforces platform size limits)
 *   3. Upload to Supabase Storage bucket
 *   4. Return public CDN URL
 *
 * Platform size targets:
 *   Instagram Reels  650 MB limit → target 150 MB
 *   TikTok           287 MB limit → target 150 MB
 *   Pinterest video  2 GB  limit → target 200 MB
 *   Images (all)     no compression needed — Fal.ai JPEG < 5 MB
 */

import { execFile } from "child_process";
import { promisify } from "util";
import { createWriteStream, createReadStream, unlinkSync, statSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { pipeline } from "stream/promises";
import { supabase } from "./supabase.js";

const execFileAsync = promisify(execFile);

// ── Config ────────────────────────────────────────────────────────────────────

const STORAGE_BUCKET = "royalishveda-assets";

const VIDEO_COMPRESS_SETTINGS = {
  // CRF 23 = visually lossless, ~150 MB for 10s 4K
  default: ["-vcodec", "libx264", "-crf", "23", "-preset", "medium",
            "-acodec", "aac", "-b:a", "128k", "-movflags", "+faststart"],
  // Aggressive compression for TikTok (smaller target)
  tiktok:  ["-vcodec", "libx264", "-crf", "26", "-preset", "medium",
            "-acodec", "aac", "-b:a", "96k", "-movflags", "+faststart"],
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function tmpPath(ext) {
  return join(tmpdir(), `rv_${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`);
}

function fileSizeMb(filePath) {
  return statSync(filePath).size / (1024 * 1024);
}

/**
 * Download a remote URL to a local temp file.
 * Returns local file path.
 */
async function downloadToTemp(url, ext) {
  const dest = tmpPath(ext);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed: ${response.status} ${url}`);
  const fileStream = createWriteStream(dest);
  await pipeline(response.body, fileStream);
  console.log(`[media] Downloaded ${url.slice(0, 60)}… → ${dest} (${fileSizeMb(dest).toFixed(1)} MB)`);
  return dest;
}

/**
 * Compress a video file with ffmpeg.
 * Returns path to compressed output file.
 */
async function compressVideo(inputPath, platform = "default") {
  const outputPath = tmpPath("mp4");
  const settings = VIDEO_COMPRESS_SETTINGS[platform] ?? VIDEO_COMPRESS_SETTINGS.default;

  await execFileAsync("ffmpeg", [
    "-i", inputPath,
    ...settings,
    "-y",        // overwrite output
    outputPath,
  ]);

  const inMb  = fileSizeMb(inputPath).toFixed(1);
  const outMb = fileSizeMb(outputPath).toFixed(1);
  console.log(`[media] Compressed: ${inMb} MB → ${outMb} MB (${platform})`);
  return outputPath;
}

/**
 * Upload a local file to Supabase Storage.
 * Returns the public URL.
 */
async function uploadToStorage(localPath, storagePath, mimeType) {
  const fileStream = createReadStream(localPath);
  const { error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, fileStream, {
      contentType: mimeType,
      upsert: true,
      duplex: "half",
    });

  if (error) throw new Error(`Storage upload failed: ${error.message}`);

  const { data: urlData } = supabase.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(storagePath);

  console.log(`[media] Uploaded to storage: ${urlData.publicUrl}`);
  return urlData.publicUrl;
}

// ── Cleanup ───────────────────────────────────────────────────────────────────

function safeUnlink(...paths) {
  for (const p of paths) {
    try { unlinkSync(p); } catch { /* ignore */ }
  }
}

// ── Main Export ───────────────────────────────────────────────────────────────

/**
 * Full media pipeline: download → compress (video only) → upload → return URL.
 *
 * @param {object} opts
 * @param {string} opts.falUrl       — Raw CDN URL from Fal.ai
 * @param {string} opts.contentType  — "video" | "image"
 * @param {string} opts.platform     — "instagram" | "tiktok" | "pinterest"
 * @param {string} opts.assetId      — UUID from assets table (used in storage path)
 *
 * @returns {{ publicUrl: string, fileSizeMb: number }}
 */
export async function processMedia({ falUrl, contentType, platform, assetId }) {
  let rawPath = null;
  let compressedPath = null;

  try {
    if (contentType === "video") {
      // Download raw video
      rawPath = await downloadToTemp(falUrl, "mp4");
      const rawMb = fileSizeMb(rawPath);

      // Only compress if > 50 MB (small videos skip compression)
      let finalPath = rawPath;
      if (rawMb > 50) {
        compressedPath = await compressVideo(rawPath, platform);
        finalPath = compressedPath;
      }

      const storagePath = `videos/${platform}/${assetId}.mp4`;
      const publicUrl = await uploadToStorage(finalPath, storagePath, "video/mp4");
      const finalMb = fileSizeMb(finalPath);

      return { publicUrl, fileSizeMb: parseFloat(finalMb.toFixed(2)) };

    } else {
      // Image — no compression, Fal.ai JPEG is already optimised
      const ext = falUrl.includes(".png") ? "png" : "jpg";
      rawPath = await downloadToTemp(falUrl, ext);
      const mimeType = ext === "png" ? "image/png" : "image/jpeg";

      const storagePath = `images/${platform}/${assetId}.${ext}`;
      const publicUrl = await uploadToStorage(rawPath, storagePath, mimeType);
      const finalMb = fileSizeMb(rawPath);

      return { publicUrl, fileSizeMb: parseFloat(finalMb.toFixed(2)) };
    }

  } finally {
    safeUnlink(rawPath, compressedPath);
  }
}
