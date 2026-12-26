// The stored copy of a card's picture: small enough that a backup of hundreds stays a sensible size.
export const PICTURE_LONGEST_SIDE = 512;
export const PICTURE_QUALITY = 0.75;
const PICTURE_TYPE = 'image/jpeg'; // every browser's canvas encodes it

/** A picture's size scaled down, in whole pixels, so its longer side is 512 px; never scaled up.
 * Throws RangeError for a side that isn't a positive finite number. */
export function fitWithin(width: number, height: number): { width: number; height: number } {
  const usable = (side: number) => Number.isFinite(side) && side > 0;
  if (!usable(width) || !usable(height)) {
    throw new RangeError(`A picture can't be ${width} × ${height} px.`);
  }
  const scale = Math.min(1, PICTURE_LONGEST_SIDE / Math.max(width, height));
  const side = (length: number) => Math.max(1, Math.round(length * scale));
  return { width: side(width), height: side(height) };
}

/**
 * The browser seam (tests fake it): `file` drawn upright (the browser applies the photo's
 * orientation), white behind any transparency, at `fitWithin`'s size, as a JPEG. Rejects when the
 * file can't be decoded or the canvas can't encode it.
 */
export async function shrinkPicture(file: File): Promise<ArrayBuffer> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { width, height } = fitWithin(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas to draw the picture on.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, PICTURE_TYPE, PICTURE_QUALITY),
    );
    if (!blob) throw new Error("The canvas couldn't encode the picture.");
    return await blob.arrayBuffer();
  } finally {
    URL.revokeObjectURL(url);
  }
}
