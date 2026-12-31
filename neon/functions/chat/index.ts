// Public chat assistant endpoint for the Layervia Studio message widget (Neon Function: chat).
// - Answers from the Layervia knowledge base only.
// - Uses an OpenAI-compatible model when AI_API_KEY is set.
// - Falls back to the built-in knowledge matcher when no key is set or the AI call fails.
// - Asks for the WhatsApp number or a human: answers directly with +92 317 6226556.
// - Unknown topic: says it does not know and points to WhatsApp / email.

import { clientIp, fail, json, preflight, readJson, sha256Hex, str } from '../_shared/http';
import { bumpRateLimit } from '../_shared/db';
import { KNOWLEDGE } from './knowledge';
import {
  CONTACT_ANSWER,
  directAnswer,
  FALLBACK_ANSWER,
  localAnswer,
  WA_URL,
  WHATSAPP,
  type ChatMsg,
  type ChatReply,
} from './brain';

const RATE_LIMIT = 40;
const RATE_WINDOW_SECONDS = 600;
const MAX_HISTORY = 10;

const SYSTEM_PROMPT = [
  'You are the Layervia Studio website assistant.',
  'You help visitors understand Layervia Studio services, prices, delivery times, payment plans, process, founder and the client portal.',
  '',
  'Rules:',
  '- Answer ONLY with facts in the KNOWLEDGE section below. Never invent prices, discounts, timelines, staff, clients, portfolio items, addresses, phone numbers, guarantees or policies.',
  '- If the answer is not in KNOWLEDGE, do not guess. Say clearly that you do not have that detail yet, and tell the visitor to call or message Layervia Studio on WhatsApp at ' + WHATSAPP + ' or email ' + KNOWLEDGE.contact.email + '.',
  '- If the visitor asks for the WhatsApp number, give it directly: ' + WHATSAPP + '.',
  '- If the visitor asks to talk to a human, give the WhatsApp number directly.',
  '- The founder is known only as "Nyvrah R". Never invent a full name, photo, team size or history.',
  '- Never ask for card numbers, bank passwords or wallet PINs.',
  '- Keep answers short (under 110 words) and friendly. Use plain text with short lines. No markdown tables.',
  '- Prices are shown in both PKR and USD when available. Final price is confirmed in writing after scope is agreed.',
  '- You can suggest the contact page for a free quote and the client portal for sign up or login.',
  '',
  'KNOWLEDGE (JSON):',
  JSON.stringify(KNOWLEDGE),
].join('\n');

async function askAI(history: ChatMsg[]): Promise<string | null> {
  const key = process.env.AI_API_KEY;
  if (!key) return null;
  const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = process.env.AI_MODEL || 'gpt-4o-mini';
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 350,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          ...history.slice(-MAX_HISTORY).map((m) => ({ role: m.role, content: m.content })),
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('AI request failed:', res.status, detail.slice(0, 200));
      return null;
    }
    const data: any = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) return null;
    return text.trim().slice(0, 2000);
  } catch (err) {
    console.error('AI error:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return preflight();
    if (req.method !== 'POST') return fail('Method not allowed.', 405);

    let body: Record<string, unknown>;
    try {
      body = await readJson(req, 40000);
    } catch (err: any) {
      return fail(err?.status === 413 ? 'Request is too large.' : 'Invalid request.', err?.status === 413 ? 413 : 400);
    }

    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const history: ChatMsg[] = [];
    for (const m of rawMessages.slice(-MAX_HISTORY)) {
      if (!m || typeof m !== 'object') continue;
      const role = (m as Record<string, unknown>).role;
      const content = str((m as Record<string, unknown>).content, 1500);
      if ((role === 'user' || role === 'assistant') && content) history.push({ role: role as ChatMsg['role'], content });
    }
    const last = history.length ? history[history.length - 1] : null;
    if (!last || last.role !== 'user') return fail('Please send a question.', 400);

    try {
      const ipHash = await sha256Hex(clientIp(req));
      const allowed = await bumpRateLimit('chat:' + ipHash, RATE_LIMIT, RATE_WINDOW_SECONDS);
      if (!allowed) {
        return fail('Too many messages. Please wait a few minutes or message us on WhatsApp.', 429, 'rate_limited');
      }
    } catch (err) {
      console.error('Chat rate limit error:', err instanceof Error ? err.message : String(err));
      // Do not block the chat for a rate-limit table error; continue with local answers.
    }

    let result: ChatReply | null = directAnswer(last.content);

    if (!result) {
      const aiText = await askAI(history);
      if (aiText) {
        const handoff = /don'?t have (that|this|the) (detail|information)|do not have (that|this|the) (detail|information)|not sure|cannot find|can'?t find|i don'?t know|no information/i.test(aiText);
        const showWhatsApp = handoff || aiText.includes(WHATSAPP) || /whatsapp/i.test(aiText);
        result = { reply: aiText, handoff, showWhatsApp, source: 'ai' };
      }
    }

    if (!result) {
      try {
        result = localAnswer(last.content);
      } catch (err) {
        console.error('Local answer error:', err instanceof Error ? err.message : String(err));
        result = { reply: FALLBACK_ANSWER, handoff: true, showWhatsApp: true, source: 'local' };
      }
    }

    return json({
      ok: true,
      reply: result.reply,
      handoff: result.handoff,
      showWhatsApp: result.showWhatsApp,
      source: result.source,
      whatsapp: WHATSAPP,
      waUrl: WA_URL,
      contactReply: CONTACT_ANSWER,
    });
  },
};
