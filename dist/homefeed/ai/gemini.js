"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.imageConfig = exports.geminiConfig = exports.AiError = void 0;
exports.geminiJson = geminiJson;
exports.geminiText = geminiText;
exports.geminiImage = geminiImage;
exports.uploadImage = uploadImage;
const ai_context_1 = require("../../ai-usage/ai-context");
class AiError extends Error {
}
exports.AiError = AiError;
const geminiConfig = () => ({
    apiKey: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
});
exports.geminiConfig = geminiConfig;
async function geminiJson(opts) {
    await (0, ai_context_1.beforeAiCall)();
    let res;
    try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`, {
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
        });
    }
    catch (e) {
        console.error(`[${opts.tag}] network error`, e);
        throw new AiError('Could not reach the AI service.');
    }
    if (!res.ok) {
        const detail = await res.text().catch(() => '');
        console.error(`[${opts.tag}] gemini error`, res.status, detail.slice(0, 500));
        throw new AiError(`AI service error (${res.status}).`);
    }
    const json = await res.json().catch(() => null);
    (0, ai_context_1.afterAiCall)(opts.model, opts.tag, json, { ok: true });
    const raw = json?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('');
    if (!raw)
        throw new AiError('AI returned an empty response.');
    try {
        return JSON.parse(raw);
    }
    catch {
        throw new AiError('AI returned malformed output.');
    }
}
async function geminiText(opts) {
    await (0, ai_context_1.beforeAiCall)();
    let res;
    try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`, {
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
        });
    }
    catch (e) {
        console.error(`[${opts.tag}] network error`, e);
        throw new AiError('Could not reach the AI service.');
    }
    if (!res.ok) {
        const detail = await res.text().catch(() => '');
        console.error(`[${opts.tag}] gemini error`, res.status, detail.slice(0, 500));
        throw new AiError(`AI service error (${res.status}).`);
    }
    const json = await res.json().catch(() => null);
    (0, ai_context_1.afterAiCall)(opts.model, opts.tag, json, { ok: true, search: !!opts.search });
    const cand = json?.candidates?.[0];
    const reply = (cand?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();
    if (!reply)
        throw new AiError('AI returned an empty response.');
    const seen = new Set();
    const sources = [];
    for (const ch of cand?.groundingMetadata?.groundingChunks ?? []) {
        const url = ch?.web?.uri;
        if (url && !seen.has(url)) {
            seen.add(url);
            sources.push({ title: String(ch.web.title || url), url });
        }
    }
    return { reply, sources: sources.slice(0, 8) };
}
const imageConfig = () => ({
    model: process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image',
    uploadUrl: process.env.IMAGE_UPLOAD_URL ||
        'https://d3kv9nj5wp3sq6.cloudfront.net/uploads/feed-item',
});
exports.imageConfig = imageConfig;
async function geminiImage(opts) {
    await (0, ai_context_1.beforeAiCall)();
    let res;
    try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`, {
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
        });
    }
    catch (e) {
        console.error(`[${opts.tag}] image network error`, e);
        throw new AiError('Could not reach the image service.');
    }
    if (!res.ok) {
        const detail = await res.text().catch(() => '');
        console.error(`[${opts.tag}] image error`, res.status, detail.slice(0, 500));
        throw new AiError(`Image service error (${res.status}).`);
    }
    const json = await res.json().catch(() => null);
    (0, ai_context_1.afterAiCall)(opts.model, opts.tag, json, { ok: true });
    const part = (json?.candidates?.[0]?.content?.parts ?? []).find((p) => p?.inlineData?.data);
    if (!part)
        throw new AiError('The image service returned no image.');
    return {
        data: Buffer.from(part.inlineData.data, 'base64'),
        mime: String(part.inlineData.mimeType || 'image/png'),
    };
}
async function uploadImage(data, mime, uploadUrl) {
    const ext = mime.includes('png')
        ? 'png'
        : mime.includes('webp')
            ? 'webp'
            : 'jpg';
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(data)], { type: mime }), `ai-image-${Date.now()}.${ext}`);
    const res = await fetch(uploadUrl, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(60_000),
    }).catch(() => null);
    const json = res?.ok ? await res.json().catch(() => null) : null;
    const url = String(json?.imageUrl ?? '');
    if (!/^https:\/\//i.test(url))
        throw new AiError("Couldn't store the generated image.");
    return url;
}
//# sourceMappingURL=gemini.js.map