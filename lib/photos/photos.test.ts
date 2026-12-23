import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { dimensionProblem, photoPath, publicPhotoUrl, uploadProblem, UPLOAD_MAX_BYTES } from "./core";

vi.mock("server-only", () => ({}));
const { processPhoto } = await import("./process");

const SHOP = "00000000-0000-4000-8000-000000000001";
const PHOTO = "00000000-0000-4000-8000-0000000000a1";

describe("photo rules", () => {
  it("builds only the storage path shape the database accepts", () => {
    expect(photoPath(SHOP, PHOTO)).toBe(`${SHOP}/${PHOTO}.webp`);
    expect(() => photoPath("../etc", PHOTO)).toThrow();
  });

  it("gives a public URL only for a well-formed path", () => {
    expect(publicPhotoUrl(`${SHOP}/${PHOTO}.webp`, "https://x.supabase.co/")).toBe(
      `https://x.supabase.co/storage/v1/object/public/shop-photos/${SHOP}/${PHOTO}.webp`,
    );
    expect(publicPhotoUrl("../../secret.webp", "https://x.supabase.co")).toBeNull();
    expect(publicPhotoUrl(undefined, "https://x.supabase.co")).toBeNull();
    expect(publicPhotoUrl(`${SHOP}/${PHOTO}.webp`, "")).toBeNull();
  });

  it("asks for a photo, a known type, a sane size and both confirmations", () => {
    const jpg = { size: 1000, type: "image/jpeg" };
    expect(uploadProblem(null, "on", "on")).toMatch(/Kies/);
    expect(uploadProblem({ size: 1000, type: "image/gif" }, "on", "on")).toMatch(/JPG/);
    expect(uploadProblem({ size: UPLOAD_MAX_BYTES + 1, type: "image/jpeg" }, "on", "on")).toMatch(/te groot/);
    expect(uploadProblem(jpg, null, "on")).toMatch(/rechten/);
    expect(uploadProblem(jpg, "on", null)).toMatch(/geen mensen/);
    expect(uploadProblem(jpg, "on", "on")).toBeNull();
    expect(dimensionProblem(799, 600)).toMatch(/te klein/);
    expect(dimensionProblem(1200, 800)).toBeNull();
  });
});

describe("processPhoto", () => {
  const image = (width: number, height: number, withGps = false) =>
    sharp({ create: { width, height, channels: 3, background: { r: 30, g: 60, b: 140 } } })
      .jpeg()
      .withExif(withGps ? { IFD0: { Make: "TestCam" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "52/1 5/1 0/1" } } : {})
      .toBuffer();

  it("re-encodes to WebP, caps the long side and drops metadata such as GPS", async () => {
    const r = await processPhoto(await image(4000, 2000, true));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([r.width, r.height]).toEqual([1600, 800]);
    const meta = await sharp(r.data).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
  });

  it("keeps a photo that is already small enough at its size", async () => {
    const r = await processPhoto(await image(1000, 600));
    expect(r.ok && [r.width, r.height]).toEqual([1000, 600]);
  });

  it("refuses tiny photos and files that are not images", async () => {
    expect(await processPhoto(await image(400, 300))).toMatchObject({ ok: false, message: expect.stringMatching(/te klein/) });
    expect(await processPhoto(Buffer.from("<svg onload=alert(1)>"))).toMatchObject({ ok: false });
  });
});
