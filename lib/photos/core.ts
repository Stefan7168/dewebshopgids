// Owner shop photos (migration 0027). Pure rules shared by the form, the server action and /admin.

/** Vercel refuses request bodies over 4.5 MB; the browser shrinks photos first, so this is a backstop. */
export const UPLOAD_MAX_BYTES = 4 * 1024 * 1024;
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
/** Long side of the stored photo. Wide enough for a 3:2 hero on a 2x phone screen and a desktop column. */
export const STORED_LONG_SIDE = 1600;
/** Smaller photos look blurry in the 2:1 hero. */
export const MIN_WIDTH = 800;
export const MIN_HEIGHT = 400;

export const UPLOAD_BUCKET = "shop-photo-uploads";
export const PUBLIC_BUCKET = "shop-photos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Storage path `<shop id>/<photo id>.webp`, the only shape the database accepts. */
export function photoPath(shopId: string, photoId: string): string {
  if (!UUID.test(shopId) || !UUID.test(photoId)) throw new Error("invalid id for a photo path");
  return `${shopId}/${photoId}.webp`;
}

/** Public URL of an approved photo, or null without a Supabase URL or with an unexpected path. */
export function publicPhotoUrl(path: string | null | undefined, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL): string | null {
  if (!path || !supabaseUrl || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/.test(path)) return null;
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${PUBLIC_BUCKET}/${path}`;
}

/** What is wrong with an upload before we decode it, in the owner's words; null when it may go on. */
export function uploadProblem(file: { size: number; type: string } | null, rights: unknown, noPeople: unknown): string | null {
  if (!file || file.size === 0) return "Kies eerst een foto.";
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) return "Gebruik een foto in JPG, PNG of WebP.";
  if (file.size > UPLOAD_MAX_BYTES) return "Deze foto is te groot. Kies een foto van maximaal 4 MB.";
  if (rights !== "on") return "Bevestig dat je de rechten op deze foto hebt.";
  if (noPeople !== "on") return "Bevestig dat er geen mensen op de foto staan.";
  return null;
}

/** Problem with the decoded size, or null. */
export function dimensionProblem(width: number, height: number): string | null {
  if (width < MIN_WIDTH || height < MIN_HEIGHT) return `Deze foto is te klein. Gebruik een foto van minstens ${MIN_WIDTH} bij ${MIN_HEIGHT} pixels.`;
  return null;
}
