"use client";
/**
 * Profile photos are cropped to a centred square and compressed on the phone, so only a few KB ever reach the server:
 * 192 px (sharp at the 64 px profile size on 3x screens), WebP where the browser can make it, JPEG otherwise,
 * stepping the quality down only if needed to stay under the limit.
 */
const SIZE = 192;
const LIMIT = 40 * 1024;

function load(file: File): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img); // browsers apply the photo's rotation (EXIF) when drawing an <img>
    img.onerror = () => fail(new Error("That file isn’t a photo this phone can open."));
    img.src = URL.createObjectURL(file);
  });
}

export async function squarePhoto(file: File): Promise<string> {
  const img = await load(file);
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  let src: CanvasImageSource = img, sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2, sw = side;
  // halve in steps first: one big jump from a 4000 px photo to 192 px looks jagged
  while (sw / 2 >= SIZE * 2) {
    const c = document.createElement("canvas");
    c.width = c.height = Math.round(sw / 2);
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(src, sx, sy, sw, sw, 0, 0, c.width, c.height);
    src = c; sx = 0; sy = 0; sw = c.width;
  }
  const out = document.createElement("canvas");
  out.width = out.height = SIZE;
  const g = out.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, sx, sy, sw, sw, 0, 0, SIZE, SIZE);
  URL.revokeObjectURL(img.src);
  for (const [type, q] of [["image/webp", 0.86], ["image/webp", 0.76], ["image/jpeg", 0.88], ["image/jpeg", 0.78], ["image/jpeg", 0.65]] as const) {
    const blob = await new Promise<Blob | null>((r) => out.toBlob(r, type, q));
    if (blob && blob.type === type && blob.size <= LIMIT) {
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    }
  }
  throw new Error("Couldn’t make that photo small enough. Try another one.");
}
