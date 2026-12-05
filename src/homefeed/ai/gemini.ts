// src/homefeed/ai/gemini.ts
// One structured-JSON Gemini call over REST (Node's built-in fetch).

import { afterAiCall, beforeAiCall } from '../../ai-usage/ai-context';

export class AiError extends Error {}

export const geminiConfig = () => ({
  apiKey: process.env.GEMINI_API_KEY,
  model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
});

export async function geminiJson<T>(opts: {
  apiKey: string;
  model: string;
  prompt: string;
  schema: object;
  temperature?: number;
  /** Gemini 2.5 "thinking" tokens; 0 turns it off (much faster). */
  thinkingBudget?: number;
  tag: string;
  /** More parts after the prompt, e.g. labels and inline images. */
  extraParts?: object[];
}): Promise<T> {
  await beforeAiCall();
  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        opts.model,
      )}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': opts.apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: opts.prompt }, ...(opts.extraParts ?? [])],
            },
          ],
          generationConfig: {
            temperature: opts.temperature ?? 0.4,
            responseMimeType: 'application/json',
            responseSchema: opts.schema,
            ...(opts.thinkingBudget !== undefined && {
              thinkingConfig: { thinkingBudget: opts.thinkingBudget },
            }),
          },
        }),
        signal: AbortSignal.timeout(110_000),
      },
    );
  } catch (e) {
    console.error(`[${opts.tag}] network error`, e);
    throw new AiError('Could not reach the AI service.');
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error(
      `[${opts.tag}] gemini error`,
      res.status,
      detail.slice(0, 500),
    );
    throw new AiError(`AI service error (${res.status}).`);
  }
  const json: any = await res.json().catch(() => null);
  afterAiCall(opts.model, opts.tag, json, { ok: true });
  const raw: string | undefined = json?.candidates?.[0]?.content?.parts
    ?.map((p: { text?: string }) => p.text ?? '')
    .join('');
  if (!raw) throw new AiError('AI returned an empty response.');
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new AiError('AI returned malformed output.');
  }
}

/**
 * A free-form (plain text) Gemini call, optionally grounded with Google
 * Search. Returns the reply and the web sources Gemini cited.
 */
export async function geminiText(opts: {
  apiKey: string;
  model: string;
  prompt: string;
  search?: boolean;
  temperature?: number;
  tag: string;
}): Promise<{ reply: string; sources: { title: string; url: string }[] }> {
  await beforeAiCall();
  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        opts.model,
      )}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': opts.apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
          ...(opts.search ? { tools: [{ google_search: {} }] } : {}),
          generationConfig: {
            temperature: opts.temperature ?? 0.5,
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
        signal: AbortSignal.timeout(110_000),
      },
    );
  } catch (e) {
    console.error(`[${opts.tag}] network error`, e);
    throw new AiError('Could not reach the AI service.');
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error(
      `[${opts.tag}] gemini error`,
      res.status,
      detail.slice(0, 500),
    );
    throw new AiError(`AI service error (${res.status}).`);
  }
  const json: any = await res.json().catch(() => null);
  afterAiCall(opts.model, opts.tag, json, { ok: true, search: !!opts.search });
  const cand = json?.candidates?.[0];
  const reply: string = (cand?.content?.parts ?? [])
    .map((p: { text?: string }) => p.text ?? '')
    .join('')
    .trim();
  if (!reply) throw new AiError('AI returned an empty response.');
  const seen = new Set<string>();
  const sources: { title: string; url: string }[] = [];
  for (const ch of cand?.groundingMetadata?.groundingChunks ?? []) {
    const url = ch?.web?.uri;
    if (url && !seen.has(url)) {
      seen.add(url);
      sources.push({ title: String(ch.web.title || url), url });
    }
  }
  return { reply, sources: sources.slice(0, 8) };
}

export const imageConfig = () => ({
  model: process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image',
  // The app's public upload service (the same one the browser uses).
  uploadUrl:
    process.env.IMAGE_UPLOAD_URL ||
    'https://d3kv9nj5wp3sq6.cloudfront.net/uploads/feed-item',
});

/** Generate one image with a Gemini image model. */
export async function geminiImage(opts: {
  apiKey: string;
  model: string;
  prompt: string;
  aspectRatio?: string;
  tag: string;
}): Promise<{ data: Buffer; mime: string }> {
  await beforeAiCall();
  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        opts.model,
      )}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': opts.apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
          generationConfig: {
            responseModalities: ['IMAGE'],
            ...(opts.aspectRatio && {
              imageConfig: { aspectRatio: opts.aspectRatio },
            }),
          },
        }),
        signal: AbortSignal.timeout(90_000),
      },
    );
  } catch (e) {
    console.error(`[${opts.tag}] image network error`, e);
    throw new AiError('Could not reach the image service.');
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error(
      `[${opts.tag}] image error`,
      res.status,
      detail.slice(0, 500),
    );
    throw new AiError(`Image service error (${res.status}).`);
  }
  const json: any = await res.json().catch(() => null);
  afterAiCall(opts.model, opts.tag, json, { ok: true });
  const part = (json?.candidates?.[0]?.content?.parts ?? []).find(
    (p: any) => p?.inlineData?.data,
  );
  if (!part) throw new AiError('The image service returned no image.');
  return {
    data: Buffer.from(part.inlineData.data, 'base64'),
    mime: String(part.inlineData.mimeType || 'image/png'),
  };
}

/** Store an image through the upload service; returns its https URL. */
export async function uploadImage(
  data: Buffer,
  mime: string,
  uploadUrl: string,
): Promise<string> {
  const ext = mime.includes('png')
    ? 'png'
    : mime.includes('webp')
      ? 'webp'
      : 'jpg';
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(data)], { type: mime }),
    `ai-image-${Date.now()}.${ext}`,
  );
  const res = await fetch(uploadUrl, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(60_000),
  }).catch(() => null);
  const json: any = res?.ok ? await res.json().catch(() => null) : null;
  const url = String(json?.imageUrl ?? '');
  if (!/^https:\/\//i.test(url))
    throw new AiError("Couldn't store the generated image.");
  return url;
}
