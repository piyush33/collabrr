// src/homefeed/blocks.ts
// Hybrid cards: a card's body as an ordered list of blocks in one plane
// (markdown text, images, charts and sandboxed interactive HTML). The legacy
// `text` and `image` columns are still filled from the blocks, so feeds,
// search and the AI keep working on every card unchanged.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { BadRequestException } from '@nestjs/common';

export type TextBlock = { id: string; type: 'text'; md: string };
export type ImageBlock = {
  id: string;
  type: 'image';
  url: string;
  caption?: string;
};
export type ChartBlock = {
  id: string;
  type: 'chart';
  kind: 'bar' | 'line' | 'pie';
  title?: string;
  labels: string[];
  series: { name: string; values: number[] }[];
  caption?: string;
};
export type HtmlBlock = {
  id: string;
  type: 'html';
  html: string;
  height?: number;
  caption?: string;
};
export type Block = TextBlock | ImageBlock | ChartBlock | HtmlBlock;

const MAX_BLOCKS = 80;
const MAX_TOTAL = 600_000; // characters of JSON
const str = (v: unknown, n: number) => String(v ?? '').slice(0, n);
const id = (v: unknown, i: number) =>
  str(v, 40).replace(/[^\w-]/g, '') || `b${i}`;
const httpUrl = (v: unknown) => {
  const s = str(v, 2000).trim();
  return /^https:\/\//i.test(s) ? s : '';
};

/** Keep only known block types and fields; reject oversized bodies. */
export function normalizeBlocks(input: unknown): Block[] | null {
  if (input == null) return null;
  if (!Array.isArray(input))
    throw new BadRequestException('blocks must be an array');
  if (input.length > MAX_BLOCKS)
    throw new BadRequestException(`At most ${MAX_BLOCKS} blocks`);
  const out: Block[] = [];
  input.forEach((b: any, i) => {
    if (!b || typeof b !== 'object') return;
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
          .map((l: unknown) => str(l, 80));
        const series = (Array.isArray(b.series) ? b.series : [])
          .slice(0, 8)
          .map((s: any) => ({
            name: str(s?.name, 80),
            values: labels.map((_: string, k: number) => {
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
        const height = Math.min(
          1600,
          Math.max(120, Math.round(Number(b.height) || 420)),
        );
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
    throw new BadRequestException('This card is too large');
  return out.length ? out : null;
}

/** Plain text of the text blocks, for previews, search and the AI. */
export function blocksText(blocks: Block[] | null): string {
  if (!blocks) return '';
  return blocks
    .map((b) =>
      b.type === 'text'
        ? b.md
        : b.type === 'chart'
          ? `[Chart${b.title ? `: ${b.title}` : ''}]`
          : b.caption
            ? `[${b.caption}]`
            : '',
    )
    .filter(Boolean)
    .join('\n\n')
    .replace(/[#*_`>]+/g, '')
    .trim();
}

export const firstImage = (blocks: Block[] | null) =>
  (blocks?.find((b) => b.type === 'image') as ImageBlock | undefined)?.url;
