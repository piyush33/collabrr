"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.firstImage = void 0;
exports.normalizeBlocks = normalizeBlocks;
exports.blocksText = blocksText;
const common_1 = require("@nestjs/common");
const MAX_BLOCKS = 80;
const MAX_TOTAL = 600_000;
const str = (v, n) => String(v ?? '').slice(0, n);
const id = (v, i) => str(v, 40).replace(/[^\w-]/g, '') || `b${i}`;
const httpUrl = (v) => {
    const s = str(v, 2000).trim();
    return /^https:\/\//i.test(s) ? s : '';
};
function normalizeBlocks(input) {
    if (input == null)
        return null;
    if (!Array.isArray(input))
        throw new common_1.BadRequestException('blocks must be an array');
    if (input.length > MAX_BLOCKS)
        throw new common_1.BadRequestException(`At most ${MAX_BLOCKS} blocks`);
    const out = [];
    input.forEach((b, i) => {
        if (!b || typeof b !== 'object')
            return;
        const bid = id(b.id, i);
        switch (b.type) {
            case 'text':
                out.push({ id: bid, type: 'text', md: str(b.md, 40_000) });
                break;
            case 'image': {
                const url = httpUrl(b.url);
                if (url)
                    out.push({
                        id: bid,
                        type: 'image',
                        url,
                        caption: str(b.caption, 400) || undefined,
                    });
                break;
            }
            case 'chart': {
                const labels = (Array.isArray(b.labels) ? b.labels : [])
                    .slice(0, 60)
                    .map((l) => str(l, 80));
                const series = (Array.isArray(b.series) ? b.series : [])
                    .slice(0, 8)
                    .map((s) => ({
                    name: str(s?.name, 80),
                    values: labels.map((_, k) => {
                        const n = Number(s?.values?.[k]);
                        return Number.isFinite(n) ? n : 0;
                    }),
                }));
                const kind = ['bar', 'line', 'pie'].includes(b.kind) ? b.kind : 'bar';
                if (labels.length && series.length)
                    out.push({
                        id: bid,
                        type: 'chart',
                        kind,
                        title: str(b.title, 160) || undefined,
                        labels,
                        series,
                        caption: str(b.caption, 400) || undefined,
                    });
                break;
            }
            case 'html': {
                const height = Math.min(1600, Math.max(120, Math.round(Number(b.height) || 420)));
                out.push({
                    id: bid,
                    type: 'html',
                    html: str(b.html, 200_000),
                    height,
                    caption: str(b.caption, 400) || undefined,
                });
                break;
            }
        }
    });
    if (JSON.stringify(out).length > MAX_TOTAL)
        throw new common_1.BadRequestException('This card is too large');
    return out.length ? out : null;
}
function blocksText(blocks) {
    if (!blocks)
        return '';
    return blocks
        .map((b) => b.type === 'text'
        ? b.md
        : b.type === 'chart'
            ? `[Chart${b.title ? `: ${b.title}` : ''}]`
            : b.caption
                ? `[${b.caption}]`
                : '')
        .filter(Boolean)
        .join('\n\n')
        .replace(/[#*_`>]+/g, '')
        .trim();
}
const firstImage = (blocks) => blocks?.find((b) => b.type === 'image')?.url;
exports.firstImage = firstImage;
//# sourceMappingURL=blocks.js.map