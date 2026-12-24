/** What a page can show and shrink. The file picker offers only these. HEIC, svg, and pdf are not in it. */
export const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "image/bmp"];
export const BIGGEST_FILE = 30_000_000;

const LONGEST_SIDE = 2000;
const HEAVY_PNG = 1_500_000;

/** One image of an ImageUpload. */
export interface UploadedImage {
  /** Its own name, which is also a file name, such as "1b9d….png". A new image gets one that no other image has. */
  id: string;
  /** The name of the file that the person gave. A screen reader reads it. */
  name: string;
  width: number;
  height: number;
  /** The picture as a data: URL, png or jpeg. Each new image has it. An image that the host keeps has none: give `load`. */
  src?: string | undefined;
}

const newName = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

interface Size { width: number; height: number }

function shrunk({ width, height }: Size): Size {
  const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function drawn(bitmap: ImageBitmap, { width, height }: Size, type: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d");
  if (pen === null) throw new Error("The page has no canvas.");
  if (type === "image/jpeg") {
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, width, height);
  }
  pen.drawImage(bitmap, 0, 0, width, height);
  return canvas.toDataURL(type, 0.88);
}

/** Reads one file, at most 2000 px on its longer side. A photo becomes a jpeg, and a light picture stays a png. */
export async function readImage(file: File): Promise<UploadedImage> {
  const bitmap = await createImageBitmap(file);
  try {
    const size = shrunk(bitmap);
    const png = file.type === "image/jpeg" ? null : drawn(bitmap, size, "image/png");
    const light = png !== null && png.length <= HEAVY_PNG;
    return {
      id: `${newName()}.${light ? "png" : "jpg"}`,
      name: file.name,
      ...size,
      src: light ? png : drawn(bitmap, size, "image/jpeg"),
    };
  } finally {
    bitmap.close();
  }
}

export const cannotShow = (name: string) => `“${name}” can’t be shown here, so use a PNG or JPEG image.`;

export const leftOut = (max: number, count: number) => `Only ${max === 1 ? "one image fits" : `${String(max)} images fit`} here, so ${String(count)} ${count === 1 ? "was" : "were"} left out.`;

/** One sentence for the files that did not get in. The first reason wins: no image, too big, and then too many. */
export function whyNot(rejected: readonly { file: { name: string }; reasons: readonly string[] }[], max: number): string {
  const first = (reason: string) => rejected.find((one) => one.reasons.includes(reason))?.file.name;
  const wrong = first("file-type");
  if (wrong !== undefined) return cannotShow(wrong);
  const big = first("file-too-large");
  if (big !== undefined) return `“${big}” is too big, so use an image of up to ${String(BIGGEST_FILE / 1_000_000)} MB.`;
  return leftOut(max, rejected.length);
}
