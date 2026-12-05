// Pictures for Gemini to look at. Image blocks in a doc are links to our own
// upload bucket; the model can't open links, so we fetch the bytes and send
// them inline. Only our bucket (or a data: URL) is ever fetched, so a doc
// can't make the server request arbitrary addresses.

export type InlineImage = { mimeType: string; data: string };

/** Formats Gemini reads as images. */
const SUPPORTED = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
]);
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_INLINE_IMAGES = 6;

const bucket = () =>
  (process.env.S3_BUCKET || process.env.AWS_BUCKET_NAME || '').trim();

/** True for a https link into our upload bucket, in any of S3's URL styles. */
export function isOurImageUrl(raw: string): boolean {
  const b = bucket();
  if (!b) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port)
    return false;
  const host = u.hostname.toLowerCase();
  const virtual = new RegExp(
    `^${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.s3([.-][a-z0-9-]+)?\\.amazonaws\\.com$`,
  );
  if (virtual.test(host)) return true;
  // Path style: s3.<region>.amazonaws.com/<bucket>/...
  return (
    /^s3([.-][a-z0-9-]+)?\.amazonaws\.com$/.test(host) &&
    u.pathname.startsWith(`/${b}/`)
  );
}

function fromDataUrl(raw: string): InlineImage | null {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(raw);
  if (!m || !SUPPORTED.has(m[1].toLowerCase())) return null;
  const data = m[2].replace(/\s+/g, '');
  if ((data.length * 3) / 4 > MAX_IMAGE_BYTES) return null;
  return { mimeType: m[1].toLowerCase(), data };
}

async function fetchOne(url: string): Promise<InlineImage | null> {
  if (url.startsWith('data:')) return fromDataUrl(url);
  if (!isOurImageUrl(url)) return null;
  try {
    const res = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const type = (res.headers.get('content-type') ?? '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!SUPPORTED.has(type)) return null;
    const len = Number(res.headers.get('content-length') ?? 0);
    if (len > MAX_IMAGE_BYTES) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_IMAGE_BYTES) return null;
    return { mimeType: type, data: buf.toString('base64') };
  } catch (e) {
    console.warn('[inline-images] skipped an image:', (e as Error).message);
    return null;
  }
}

/** Fetch up to MAX_INLINE_IMAGES pictures, in order; ones that fail are null. */
export async function fetchInlineImages(
  urls: string[],
): Promise<(InlineImage | null)[]> {
  return Promise.all(urls.slice(0, MAX_INLINE_IMAGES).map(fetchOne));
}
