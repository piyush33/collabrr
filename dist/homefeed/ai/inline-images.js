"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_INLINE_IMAGES = exports.MAX_IMAGE_BYTES = void 0;
exports.isOurImageUrl = isOurImageUrl;
exports.fetchInlineImages = fetchInlineImages;
const SUPPORTED = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/heic',
    'image/heif',
]);
exports.MAX_IMAGE_BYTES = 4 * 1024 * 1024;
exports.MAX_INLINE_IMAGES = 6;
const bucket = () => (process.env.S3_BUCKET || process.env.AWS_BUCKET_NAME || '').trim();
function isOurImageUrl(raw) {
    const b = bucket();
    if (!b)
        return false;
    let u;
    try {
        u = new URL(raw);
    }
    catch {
        return false;
    }
    if (u.protocol !== 'https:' || u.username || u.password || u.port)
        return false;
    const host = u.hostname.toLowerCase();
    const virtual = new RegExp(`^${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.s3([.-][a-z0-9-]+)?\\.amazonaws\\.com$`);
    if (virtual.test(host))
        return true;
    return (/^s3([.-][a-z0-9-]+)?\.amazonaws\.com$/.test(host) &&
        u.pathname.startsWith(`/${b}/`));
}
function fromDataUrl(raw) {
    const m = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(raw);
    if (!m || !SUPPORTED.has(m[1].toLowerCase()))
        return null;
    const data = m[2].replace(/\s+/g, '');
    if ((data.length * 3) / 4 > exports.MAX_IMAGE_BYTES)
        return null;
    return { mimeType: m[1].toLowerCase(), data };
}
async function fetchOne(url) {
    if (url.startsWith('data:'))
        return fromDataUrl(url);
    if (!isOurImageUrl(url))
        return null;
    try {
        const res = await fetch(url, {
            redirect: 'error',
            signal: AbortSignal.timeout(8000),
        });
        if (!res.ok)
            return null;
        const type = (res.headers.get('content-type') ?? '')
            .split(';')[0]
            .trim()
            .toLowerCase();
        if (!SUPPORTED.has(type))
            return null;
        const len = Number(res.headers.get('content-length') ?? 0);
        if (len > exports.MAX_IMAGE_BYTES)
            return null;
        const buf = Buffer.from(await res.arrayBuffer());
        if (!buf.length || buf.length > exports.MAX_IMAGE_BYTES)
            return null;
        return { mimeType: type, data: buf.toString('base64') };
    }
    catch (e) {
        console.warn('[inline-images] skipped an image:', e.message);
        return null;
    }
}
async function fetchInlineImages(urls) {
    return Promise.all(urls.slice(0, exports.MAX_INLINE_IMAGES).map(fetchOne));
}
//# sourceMappingURL=inline-images.js.map