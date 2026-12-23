import "server-only";
import sharp, { type Metadata } from "sharp";
import { STORED_LONG_SIDE, dimensionProblem } from "./core";

export type Processed = { ok: true; data: Buffer; width: number; height: number } | { ok: false; message: string };

/**
 * Decode an uploaded photo and store a fresh WebP: turned upright, at most 1600 px on the long side,
 * and without metadata (sharp drops EXIF, so a phone's GPS location never reaches our storage).
 * Anything sharp cannot decode as a single still image is refused.
 */
export async function processPhoto(input: Buffer): Promise<Processed> {
  let meta: Metadata;
  try {
    meta = await sharp(input, { failOn: "error", limitInputPixels: 50_000_000 }).metadata();
  } catch {
    return { ok: false, message: "We kunnen deze foto niet openen. Probeer een JPG of PNG." };
  }
  if (!meta.width || !meta.height || (meta.pages ?? 1) > 1) return { ok: false, message: "We kunnen deze foto niet openen. Probeer een JPG of PNG." };
  // Orientation 5 to 8 means the camera stored the photo sideways: width and height swap once turned.
  const sideways = (meta.orientation ?? 1) >= 5;
  const problem = dimensionProblem(sideways ? meta.height : meta.width, sideways ? meta.width : meta.height);
  if (problem) return { ok: false, message: problem };

  const { data, info } = await sharp(input, { failOn: "error", limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: STORED_LONG_SIDE, height: STORED_LONG_SIDE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { ok: true, data, width: info.width, height: info.height };
}
