// src/homefeed/think/compose.ts
// The AI in the create page: a person chats while writing a card, and the
// AI edits the hybrid doc in place (writes and formats text, builds charts,
// places or generates images, makes interactive blocks), and fills in the
// title, description, phase and role types from what the doc says.
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  AiError,
  geminiConfig,
  geminiImage,
  imageConfig,
  uploadImage,
} from '../ai/gemini';
import { ROLE_IDS } from '../ai/ai-prompts';
import { normalizeBlocks, type Block } from '../blocks';
import {
  MAX_INLINE_IMAGES,
  fetchInlineImages,
  isOurImageUrl,
} from '../ai/inline-images';
import {
  PHASE_GUIDE,
  PHASE_IDS,
  VOICE,
  cardLines,
  clip,
  gemini,
  transcript,
  type CardIn,
  type Msg,
} from './think-prompts';

const MAX_IMAGES_PER_TURN = 2;
const ASPECTS = ['16:9', '4:3', '1:1', '3:4'];

export type ComposeDoc = {
  title?: string;
  description?: string;
  phase?: string;
  roleTypes?: string[];
  blocks?: unknown;
};

export type ComposeBody = {
  action?: 'chat' | 'autofill';
  category?: string;
  topic?: string;
  cards: CardIn[];
  images?: SpaceImage[];
  messages?: Msg[];
  doc?: ComposeDoc;
};

export type ComposeResult = {
  reply: string;
  /** The whole new body, or null when the doc is unchanged. */
  blocks: Block[] | null;
  fields: {
    title?: string;
    description?: string;
    phase?: string;
    roleTypes?: string[];
  };
  imagesMade: number;
};

const safeBlocks = (input: unknown): Block[] => {
  try {
    return normalizeBlocks(input) ?? [];
  } catch {
    return [];
  }
};

// The doc as the model sees it: one line per block, with its id so the
// model can keep blocks it doesn't change without retyping them.
function docLines(blocks: Block[]) {
  if (!blocks.length) return '(empty)';
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'text':
          return `[${b.id}] text:\n${clip(b.md, 4000).replace(/ (#{1,3} |- |\d+\. )/g, '\n$1')}`;
        case 'image':
          return `[${b.id}] image${b.caption ? ` "${clip(b.caption, 200)}"` : ''}: ${b.url}`;
        case 'chart':
          return `[${b.id}] ${b.kind} chart${b.title ? ` "${clip(b.title, 120)}"` : ''}; labels: ${b.labels.join(' | ')}; ${b.series
            .map((s) => `${s.name || 'series'}: ${s.values.join(', ')}`)
            .join(
              '; ',
            )}${b.caption ? `; caption: ${clip(b.caption, 200)}` : ''}`;
        case 'html':
          return `[${b.id}] interactive html, ${b.height}px${b.caption ? ` "${clip(b.caption, 200)}"` : ''}:\n${clip(b.html, 1500)}`;
      }
    })
    .join('\n\n');
}

const FIELDS_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    description: { type: 'string' },
    phase: { type: 'string', enum: PHASE_IDS },
    roleTypes: {
      type: 'array',
      items: { type: 'string', enum: [...ROLE_IDS] },
    },
  },
};

const BLOCK_SCHEMA = {
  type: 'object',
  properties: {
    op: {
      type: 'string',
      enum: ['keep', 'text', 'chart', 'image', 'generate-image', 'html'],
    },
    keepId: { type: 'string' },
    md: { type: 'string' },
    chartKind: { type: 'string', enum: ['bar', 'line', 'pie'] },
    chartTitle: { type: 'string' },
    labels: { type: 'array', items: { type: 'string' } },
    series: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          values: { type: 'array', items: { type: 'number' } },
        },
        required: ['name', 'values'],
      },
    },
    imageCardId: { type: 'integer' },
    imageUrl: { type: 'string' },
    imagePrompt: { type: 'string' },
    aspectRatio: { type: 'string', enum: ASPECTS },
    html: { type: 'string' },
    height: { type: 'integer' },
    caption: { type: 'string' },
  },
  required: ['op'],
};

const docFieldsLine = (doc: ComposeDoc) =>
  `Title: ${clip(doc.title, 200) || '(empty)'}
Description: ${clip(doc.description, 400) || '(empty)'}
Phase: ${clip(doc.phase, 40) || '(not chosen)'}
Role types: ${(doc.roleTypes ?? []).join(', ') || '(none)'}`;

type SpaceImage = { id: number; url: string; title?: string };

function context(body: ComposeBody, images: SpaceImage[]) {
  return `Discussion space (category: ${clip(body.category, 60) || 'none'}${
    body.topic ? `, topic: ${clip(body.topic, 160)}` : ''
  }).
The space's cards (cite as @id; never invent facts or numbers that are not here or in the person's words):
${cardLines(body.cards) || '(none: this card starts a new space)'}
${
  images.length
    ? `\nCards that carry an image you may place by "imageCardId":\n${images
        .map((i) => `@${i.id}: ${clip(i.title, 120)}`)
        .join('\n')}\n`
    : ''
}`;
}

/** The doc's pictures (and any the person just attached), as inline image
 *  parts the model can look at. Attached ones first: they're what the person
 *  is asking about. */
async function docPictures(blocks: Block[], lastMessage: string) {
  const wanted: { label: string; url: string }[] = [];
  const add = (label: string, url: string) => {
    if (url && !wanted.some((w) => w.url === url)) wanted.push({ label, url });
  };
  for (const m of lastMessage.matchAll(/https:\/\/[^\s<>"]+/g)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, '');
    if (isOurImageUrl(url))
      add('an image the person attached to their last message', url);
  }
  for (const b of blocks)
    if (b.type === 'image' && b.url)
      add(
        `image block [${b.id}]${b.caption ? ` "${clip(b.caption, 120)}"` : ''}`,
        b.url,
      );
  const list = wanted.slice(0, MAX_INLINE_IMAGES);
  const got = await fetchInlineImages(list.map((w) => w.url));
  const parts: object[] = [];
  let count = 0;
  list.forEach((w, i) => {
    const img = got[i];
    if (!img) return;
    count++;
    parts.push({ text: `Picture ${count}: ${w.label}` });
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
  });
  return { parts, count };
}

/** Fill title, description, phase and role types from the doc. */
async function autofill(body: ComposeBody, blocks: Block[]) {
  const doc = body.doc ?? {};
  const prompt = `A person is writing a card in a team's discussion space. Fill in its details from what the body says.
${VOICE}

${context(body, [])}
The card so far:
${docFieldsLine(doc)}
Body:
${docLines(blocks)}

"title": the card's point in under 12 words (for a document, a plain name for it). "description": one sentence on what it is and who it is for.
"phase": where the card belongs. ${PHASE_GUIDE}
A hybrid document with sections, charts or images made from the space is usually "artifact".
"roleTypes": 1 or 2 role types that fit what the card does.`;
  const res = await gemini<any>(
    prompt,
    {
      ...FIELDS_SCHEMA,
      required: ['title', 'description', 'phase', 'roleTypes'],
    },
    0.3,
    'compose',
  );
  return cleanFields(res);
}

function cleanFields(f: any): ComposeResult['fields'] {
  const out: ComposeResult['fields'] = {};
  if (typeof f?.title === 'string' && f.title.trim())
    out.title = clip(f.title, 200);
  if (typeof f?.description === 'string' && f.description.trim())
    out.description = clip(f.description, 600);
  if (PHASE_IDS.includes(String(f?.phase))) out.phase = String(f.phase);
  if (Array.isArray(f?.roleTypes)) {
    const r = f.roleTypes
      .map(String)
      .filter((x: string) => (ROLE_IDS as readonly string[]).includes(x))
      .slice(0, 2);
    if (r.length) out.roleTypes = r;
  }
  return out;
}

export async function compose(body: ComposeBody): Promise<ComposeResult> {
  const doc = body.doc ?? {};
  const current = safeBlocks(doc.blocks);
  const images = (body.images ?? [])
    .filter(
      (i) =>
        Number.isInteger(i?.id) && /^https:\/\//i.test(String(i?.url ?? '')),
    )
    .slice(0, 30);

  if (body.action === 'autofill') {
    if (!current.length && !String(doc.title ?? '').trim())
      throw new AiError('Write something in the body first.');
    return {
      reply: '',
      blocks: null,
      fields: await autofill(body, current),
      imagesMade: 0,
    };
  }

  const messages = (body.messages ?? []).filter((m) => m?.text?.trim());
  if (!messages.length) throw new AiError('Ask for something first.');
  const pictures = await docPictures(current, messages.at(-1)?.text ?? '');

  const prompt = `You are the writing partner inside a team's discussion app. A person is writing a card (often a hybrid document: text, images, charts and interactive blocks in one flow) and asks you to work on it with them.
${VOICE}

${context(body, images)}
The card so far:
${docFieldsLine(doc)}
Body blocks, in order, each with its id in [brackets]:
${docLines(current)}
${
  pictures.parts.length
    ? `\nYou can see ${pictures.count} picture${pictures.count > 1 ? 's' : ''}: ${pictures.count > 1 ? 'they follow' : 'it follows'} this prompt, each labelled with its block id or as attached by the person. Look at them whenever the person asks about an image, or when you describe, caption, read text from, or write about one. Describe only what you can actually see.\n`
    : ''
}
The conversation (the last message is what to do now):
${transcript(messages)}

Work in this order:
1. "changeDoc": true if the last message asks you to write, add, insert, remove, reorder, shorten, rewrite or format anything in the body; false for a question or a remark.
2. "blocks": when changeDoc, the whole new body in order. Use {"op":"keep","keepId":"<id>"} for every block you leave exactly as it is (do not retype it); leave a block out to delete it. New or changed blocks:
   - "text": markdown in "md": "## " headings, short paragraphs, "- " or "1. " lists, **bold** for key words, [links](https://…). Cite cards as @id. One section per text block is fine. When asked to format, keep the person's wording and fix structure: headings, lists, paragraph breaks, consistent emphasis.
   - "chart": "chartKind" bar, line or pie; "labels"; "series" (each a "name" and one number per label); "chartTitle"; a one-line "caption" saying where the numbers come from. Only numbers from the cards, the body or the person's words. Never invent or estimate data; if there are no numbers, say so in the reply instead.
   - "image": an existing picture, by "imageCardId" from the list above, or "imageUrl" only if the person gave that https link. Add a short "caption". Place each picture once: never add one that is already in the body (keep that block instead) or twice in the same body.
   - "generate-image": a new picture (illustration, diagram-like scene, cover image, mood). "imagePrompt" describes it in detail for an image model: subject, composition, style, colours; no words or lettering in the image unless the person asks. "aspectRatio" 16:9 for a wide banner, 4:3 or 1:1 otherwise. Add a short "caption". At most ${MAX_IMAGES_PER_TURN} per turn, and only when the person asks for an image, picture, illustration or visual.
   - "html": an interactive block (calculator, timeline, diagram, table with sorting, small simulation) as one self-contained HTML page with inline CSS and JavaScript, no external requests, readable on a white background, fitting any width. "height" in px (120 to 1600). Only when the person asks for something interactive, or for a diagram that a chart cannot show.
   When changeDoc is false, return "blocks": [].
3. "fields": the card's details as they should be: "title" states the card's point in under 12 words (for a document, a plain name for it); "description" is one sentence on what it is and who it is for; "phase" and 1 or 2 "roleTypes" fit what the card does. ${PHASE_GUIDE}
   A document with sections, charts or images made from the space is usually "artifact".
   "fieldsAsked": true only if the last message asks to change the title, description, phase or role types.
4. "reply": what you did to the body, or your answer, in under 60 words. Do not repeat the content you wrote, and do not mention the fields.`;

  const res = await gemini<any>(
    prompt,
    {
      type: 'object',
      properties: {
        changeDoc: { type: 'boolean' },
        blocks: { type: 'array', items: BLOCK_SCHEMA },
        fields: {
          ...FIELDS_SCHEMA,
          required: ['title', 'description', 'phase', 'roleTypes'],
        },
        fieldsAsked: { type: 'boolean' },
        reply: { type: 'string' },
      },
      required: ['changeDoc', 'blocks', 'fields', 'fieldsAsked', 'reply'],
      propertyOrdering: [
        'changeDoc',
        'blocks',
        'fields',
        'fieldsAsked',
        'reply',
      ],
    },
    0.4,
    'compose',
    pictures.parts,
  );

  let reply = String(res?.reply ?? '').trim();
  let blocks: Block[] | null = null;
  let imagesMade = 0;

  if (res?.changeDoc && Array.isArray(res.blocks) && res.blocks.length) {
    const byId = new Map(current.map((b) => [b.id, b]));
    const imageUrlOf = new Map(images.map((i) => [i.id, i.url]));
    // https links the person typed may be placed as images; nothing else.
    const personLinks = new Set(
      messages
        .filter((m) => m.role === 'user')
        .flatMap((m) => m.text.match(/https:\/\/[^\s)<>"']+/g) ?? []),
    );
    const used = new Set<string>();
    const fresh = () => {
      let id: string;
      do id = `c${Math.random().toString(36).slice(2, 9)}`;
      while (byId.has(id) || used.has(id));
      used.add(id);
      return id;
    };

    const gen = (res.blocks as any[])
      .filter(
        (b) => b?.op === 'generate-image' && String(b.imagePrompt ?? '').trim(),
      )
      .slice(0, MAX_IMAGES_PER_TURN);
    const made = new Map<any, string>();
    let failed = 0;
    if (gen.length) {
      const { apiKey } = geminiConfig();
      const { model, uploadUrl } = imageConfig();
      await Promise.all(
        gen.map(async (b) => {
          try {
            const img = await geminiImage({
              apiKey: apiKey!,
              model,
              prompt: `${clip(b.imagePrompt, 1500)}\nNo words, letters or logos in the image unless asked above.`,
              aspectRatio: ASPECTS.includes(b.aspectRatio)
                ? b.aspectRatio
                : '16:9',
              tag: 'compose-image',
            });
            made.set(b, await uploadImage(img.data, img.mime, uploadUrl));
          } catch (e) {
            console.error('[compose-image]', e);
            failed++;
          }
        }),
      );
    }
    imagesMade = made.size;

    const raw: any[] = [];
    for (const b of res.blocks as any[]) {
      switch (b?.op) {
        case 'keep': {
          const kept = byId.get(String(b.keepId ?? ''));
          if (kept && !used.has(kept.id)) {
            used.add(kept.id);
            raw.push(kept);
          }
          break;
        }
        case 'text':
          if (String(b.md ?? '').trim())
            raw.push({ id: fresh(), type: 'text', md: b.md });
          break;
        case 'chart':
          raw.push({
            id: fresh(),
            type: 'chart',
            kind: b.chartKind,
            title: b.chartTitle,
            labels: b.labels,
            series: b.series,
            caption: b.caption,
          });
          break;
        case 'image': {
          const url =
            imageUrlOf.get(Number(b.imageCardId)) ??
            (personLinks.has(String(b.imageUrl ?? ''))
              ? String(b.imageUrl)
              : '');
          if (url)
            raw.push({ id: fresh(), type: 'image', url, caption: b.caption });
          break;
        }
        case 'generate-image': {
          const url = made.get(b);
          if (url)
            raw.push({ id: fresh(), type: 'image', url, caption: b.caption });
          break;
        }
        case 'html':
          if (String(b.html ?? '').trim())
            raw.push({
              id: fresh(),
              type: 'html',
              html: b.html,
              height: b.height,
              caption: b.caption,
            });
          break;
      }
    }
    // A picture goes in once: a new image block whose picture is already in
    // the body (a kept block or an earlier new one) is dropped.
    const keptIds = new Set(current.map((b) => b.id));
    const seen = new Set(
      raw
        .filter((b) => b.type === 'image' && keptIds.has(b.id))
        .map((b) => b.url),
    );
    const once = raw.filter((b) => {
      if (b.type !== 'image' || keptIds.has(b.id)) return true;
      if (seen.has(b.url)) return false;
      seen.add(b.url);
      return true;
    });
    blocks = safeBlocks(once);
    if (failed)
      reply = `${reply}${reply ? ' ' : ''}(${failed === 1 ? "One image couldn't be made" : "Some images couldn't be made"}; try again or describe it differently.)`;
    // An answer that would empty the doc is almost always a misread.
    if (!blocks.length && current.length) blocks = null;
  }

  return {
    reply: reply || 'Done.',
    blocks,
    fields: cleanFields(res?.fields),
    imagesMade,
  };
}
