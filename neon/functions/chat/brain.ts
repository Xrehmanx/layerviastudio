// Local Layervia knowledge matcher. Used when no AI key is configured or the AI call fails.
// The same rules live in assets/layervia-brain.js for the browser fallback.

import { KNOWLEDGE } from './knowledge.ts';

export type ChatMsg = { role: 'user' | 'assistant'; content: string };
export type ChatReply = {
  reply: string;
  handoff: boolean;
  showWhatsApp: boolean;
  source: 'local' | 'ai';
};

type AnyObj = Record<string, any>;
const K = KNOWLEDGE as unknown as AnyObj;

export const WHATSAPP: string = K.contact.whatsapp;
export const WA_URL = `https://wa.me/${K.contact.whatsappDigits}`;
export const SITE = `https://${K.contact.website}`;

export const CONTACT_ANSWER =
  `Our WhatsApp number is ${WHATSAPP}. Tap the WhatsApp button in this chat to message us directly. ` +
  `You can also email ${K.contact.email}. We reply by email or WhatsApp within one working day.`;

export const HUMAN_ANSWER =
  `Of course. To talk to the Layervia Studio team directly, message or call WhatsApp at ${WHATSAPP} ` +
  `(tap the WhatsApp button below). You can also email ${K.contact.email}.`;

export const FALLBACK_ANSWER =
  `I don't have that detail yet, and I don't want to guess. Please call or message Layervia Studio on WhatsApp at ${WHATSAPP} ` +
  `(tap the WhatsApp button below) or email ${K.contact.email}. The team replies within one working day.`;

function norm(s: string): string {
  return String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function rs(n: number): string {
  return 'Rs ' + Number(n).toLocaleString('en-US');
}

function usd(n: number): string {
  return '$' + Number(n).toLocaleString('en-US');
}

type Item = {
  name: string;
  studio: string;
  kind: 'package' | 'plan' | 'addon' | 'bundle';
  pkr: number;
  usd: number;
  delivery?: string;
  per?: string;
  pitch?: string;
  features?: string[];
  key: string;
};

function buildItems(): Item[] {
  const items: Item[] = [];
  for (const s of K.studios) {
    for (const p of s.packages) {
      items.push({ name: p.name, studio: s.name, kind: 'package', pkr: p.pkr, usd: p.usd, delivery: p.delivery, pitch: p.pitch, features: p.features, key: norm(p.name) });
    }
    for (const p of s.plans) {
      items.push({ name: p.name, studio: s.name, kind: 'plan', pkr: p.pkr, usd: p.usd, per: p.per, pitch: p.pitch, features: p.features, key: norm(p.name) });
    }
    for (const a of s.addons) {
      items.push({ name: a.name, studio: s.name, kind: 'addon', pkr: a.pkr, usd: a.usd, pitch: a.note, key: norm(String(a.name).replace(/\(.*?\)/g, '')) });
    }
  }
  for (const b of K.bundles) {
    items.push({ name: b.name, studio: 'Layervia Studio', kind: 'bundle', pkr: b.pkr, usd: b.usd, pitch: b.pitch, features: b.inc, key: norm(b.name) });
  }
  // Remove duplicate names (for example "Monthly Growth" is both a package and a plan).
  const seen = new Set<string>();
  return items.filter((i) => {
    if (i.key.length < 4 || seen.has(i.key)) return false;
    seen.add(i.key);
    return true;
  });
}

const ITEMS = buildItems();

function itemLine(i: Item): string {
  const unit = i.kind === 'plan' ? ` ${i.per || 'per month'}` : '';
  const parts = [`${i.name} (${i.studio}): ${rs(i.pkr)} or ${usd(i.usd)}${unit}.`];
  if (i.delivery) parts.push(`Delivery: ${i.delivery}.`);
  if (i.pitch) parts.push(i.pitch + (/[.!?]$/.test(i.pitch) ? '' : '.'));
  if (i.features?.length) parts.push('Includes: ' + i.features.join(', ') + '.');
  return parts.join(' ');
}

const STUDIO_HINTS: Array<[string, RegExp]> = [
  ['web', /\b(website|web site|webpage|web page|landing page|link in bio|link page|web app|web portal|business site|custom site|portfolio site|domain|hosting|seo check|speed check|website redesign)\b/],
  ['commerce', /\b(store|stores|shop|shops|ecommerce|e commerce|shopify|online shop|order page|product upload|store theme|theme maker)\b/],
  ['design', /\b(logo|logos|brand identity|branding|brand|graphic design|ui ux|ux|ui design|social media design|social post|social posts|post pack|business card|banner|cover|design system|prototype|figma|product image)\b/],
  ['growth', /\b(marketing|ads|ad campaign|ad account|google ads|facebook ads|instagram|seo|growth|campaign|campaigns|pixel|audit|social media management|lead generation|profile optimization|google business)\b/],
  ['automation', /\b(automation|automate|automated|chatbot|chat bot|bot|bots|workflow|workflows|integration|integrations|api|script|tool|whatsapp auto|auto reply|autoreply|crm|zapier|sheet|sheets|faq bot)\b/],
  ['mobile', /\b(android|mobile app|mobile apps|app development|app developer|google play|play store|play console|apk|ios|iphone|app icon|app screens|app)\b/],
];

function detectStudio(text: string): string | null {
  for (const [key, re] of STUDIO_HINTS) {
    if (re.test(text)) return key;
  }
  return null;
}

function studioByKey(key: string): AnyObj | null {
  return K.studios.find((s: AnyObj) => s.key === key) || null;
}

function studioLink(s: AnyObj): string {
  const base = SITE + '/' + s.key + '/';
  return base;
}

function answerWhatsAppIntent(text: string): ChatReply | null {
  const t = norm(text);
  const asksNumber = /\b(number|num|contact|phone|mobile|whatsapp|whats app|whatsap|wa)\b/.test(t)
    && /\b(what|whats|which|give|tell|share|send|any|your|the|do you have|can i get|can you give|need|want)\b/.test(t);
  const mentionsWhatsApp = /\b(whatsapp|whats app|whatsap)\b/.test(t);
  const asksContact = /\b(contact (you|us|details?|info|information)|how (can|do) i (contact|reach|message|call)|email address|your email|phone number|mobile number|contact number)\b/.test(t);
  const wantsOffPlatform = /\b(give me|share|tell me|send me|what is|whats|what's|which is)\b/.test(t) && /\b(your )?(whatsapp|whats app|wa|contact|phone|mobile)( number)?\b/.test(t);
  const aboutWhatsAppService = /\b(bot|chatbot|automation|auto|reply|catalog|api|integration|setup|store|order|service)\b/.test(t);
  if (asksContact || (mentionsWhatsApp && !aboutWhatsAppService && (asksNumber || wantsOffPlatform || /\b(number|no)\b/.test(t) || t.split(' ').length <= 4))) {
    return { reply: CONTACT_ANSWER, handoff: false, showWhatsApp: true, source: 'local' };
  }
  return null;
}

function answerHumanIntent(text: string): ChatReply | null {
  const t = norm(text);
  if (/\b(human|agent|representative|real person|talk to (someone|a person|a human|your team)|speak to (someone|your team)|call me|phone call|complaint|complain)\b/.test(t)) {
    return { reply: HUMAN_ANSWER, handoff: true, showWhatsApp: true, source: 'local' };
  }
  return null;
}

function answerPackage(text: string): ChatReply | null {
  const t = norm(text);
  const hits = ITEMS
    .filter((i) => t.includes(i.key))
    .sort((a, b) => b.key.length - a.key.length)
    .slice(0, 3);
  if (hits.length === 0) return null;
  const lines = hits.map(itemLine);
  return {
    reply: lines.join('\n\n') + `\n\nFinal price is confirmed in writing after we agree the scope.`,
    handoff: false,
    showWhatsApp: false,
    source: 'local',
  };
}

function answerStudio(text: string, key: string): ChatReply | null {
  const s = studioByKey(key);
  if (!s) return null;
  const t = norm(text);
  const priceIntent = /\b(price|prices|pricing|cost|costs|how much|rates?|charges?|budget|fees?|packages?|plans?|quote)\b/.test(t);
  const timeIntent = /\b(delivery|deliver|turnaround|how long|days|weeks|timeline|duration)\b/.test(t);
  const from = s.from ? ` Starting from ${s.from.pack}: ${rs(s.from.pkr)} or ${usd(s.from.usd)}.` : '';
  const link = `\n\nFull rate card: ${studioLink(s)}pricing.html`;

  if (priceIntent) {
    const lines = s.packages.slice(0, 6).map((p: AnyObj) =>
      `- ${p.name}: ${rs(p.pkr)} or ${usd(p.usd)}${p.delivery ? ` (${p.delivery})` : ''}`);
    const more = s.packages.length > 6 ? `\n…and ${s.packages.length - 6} more packages.` : '';
    return {
      reply: `${s.name}\n${s.summary}\n${from}\n\nPackages:\n${lines.join('\n')}${more}${link}`,
      handoff: false,
      showWhatsApp: false,
      source: 'local',
    };
  }
  if (timeIntent) {
    const lines = s.packages.map((p: AnyObj) => `- ${p.name}: ${p.delivery || 'timeline agreed in writing'}`);
    return {
      reply: `${s.name} delivery times:\n${lines.join('\n')}${link}`,
      handoff: false,
      showWhatsApp: false,
      source: 'local',
    };
  }
  const sample = s.packages.slice(0, 4).map((p: AnyObj) => `${p.name} (${rs(p.pkr)} / ${usd(p.usd)})`).join(', ');
  return {
    reply: `${s.name} — ${s.tagline}\n${s.summary}\n${from}\nPopular options: ${sample}.${link}`,
    handoff: false,
    showWhatsApp: false,
    source: 'local',
  };
}

function faqMatch(text: string): ChatReply | null {
  const stop = new Set(['what', 'which', 'does', 'do', 'you', 'your', 'can', 'the', 'and', 'for', 'with', 'have', 'how', 'are', 'is', 'it', 'in', 'to', 'of', 'a', 'an', 'i', 'we', 'my', 'me', 'on', 'at', 'about', 'from', 'this', 'that', 'help', 'please']);
  const words = norm(text).split(' ').filter((w) => w.length > 3 && !stop.has(w));
  let best: { score: number; faq: AnyObj } | null = null;
  for (const faq of K.faqs) {
    const qWords = new Set(norm(faq.q).split(' ').filter((w) => w.length > 3 && !stop.has(w)));
    let score = 0;
    for (const w of new Set(words)) if (qWords.has(w)) score += 1;
    if (score >= 2 && (!best || score > best.score)) best = { score, faq };
  }
  if (!best) return null;
  return { reply: `${best.faq.a}`, handoff: false, showWhatsApp: false, source: 'local' };
}

// Deterministic answers for the two cases that must always work:
// asking for the WhatsApp number, and asking for a human.
export function directAnswer(text: string): ChatReply | null {
  return answerWhatsAppIntent(text) || answerHumanIntent(text);
}

export function localAnswer(text: string): ChatReply {
  const direct = directAnswer(text);
  if (direct) return direct;

  const t = norm(text);
  if (!t) return { reply: FALLBACK_ANSWER, handoff: true, showWhatsApp: true, source: 'local' };

  // Generic care plan questions (for example "Do you have monthly care plans?").
  if (/\b(care plans?|maintenance plans?|support plans?|monthly plans?|after launch)\b/.test(t)) {
    const planRows: string[] = [];
    for (const s of K.studios) {
      for (const p of s.plans) {
        planRows.push(`- ${p.name} (${s.name}): ${rs(p.pkr)} or ${usd(p.usd)} ${p.per || 'per month'}`);
      }
    }
    return { reply: `Monthly care and support plans:\n${planRows.join('\n')}`, handoff: false, showWhatsApp: false, source: 'local' };
  }

  // Exact package, plan, add-on or bundle names (for example "Basic Website price").
  const pkg = answerPackage(text);
  if (pkg) return pkg;

  if (/^(hi|hello|hey|salam|salaam|assalam o alaikum|assalamualaikum|good (morning|afternoon|evening)|aoa)\b/.test(t)) {
    return {
      reply: `Hello! I am the Layervia Studio assistant. Ask me about our six studios, prices, delivery times, payment plans or the client portal.`,
      handoff: false,
      showWhatsApp: false,
      source: 'local',
    };
  }
  if (/\b(thank|thanks|shukriya|great|awesome|perfect)\b/.test(t) && t.split(' ').length <= 5) {
    return { reply: `You're welcome. If you need anything else, message us on WhatsApp at ${WHATSAPP}.`, handoff: false, showWhatsApp: true, source: 'local' };
  }

  const studioKey = detectStudio(t);
  const priceIntent = /\b(price|prices|pricing|cost|costs|how much|rates?|charges?|budget|fees?|quote|estimate)\b/.test(t);

  // Payment questions.
  if (/\b(pay|payment|payments|paying|instalment|instalments|installment|installments|jazzcash|easypaisa|bank transfer|wise|payoneer|advance|deposit|emi|monthly payment)\b/.test(t) && !studioKey) {
    const plans = K.paymentPlans;
    const pkLines = plans.pk.map((r: string[]) => `- ${r[0]}: ${r[1]}`).join('\n');
    return {
      reply:
        `Payment methods (manual for now): ${K.paymentMethods.join(', ')}.\n` +
        `Payment plans in PKR:\n${pkLines}\n\n` +
        `Payment details are shown to signed-in clients in the portal: ${SITE}/app/invoices/\n` +
        `Never share card numbers or wallet PINs with anyone.`,
      handoff: false,
      showWhatsApp: false,
      source: 'local',
    };
  }

  if (studioKey) {
    const ans = answerStudio(text, studioKey);
    if (ans) return ans;
  }

  if (!priceIntent && /\b(services|what do you do|what can you do|what do you offer|what you offer|your studios|which studio|which studios|the six studios|six services)\b/.test(t)) {
    const list = K.studios.map((s: AnyObj) =>
      `- ${s.name}: ${s.summary}${s.from ? ` From ${rs(s.from.pkr)} / ${usd(s.from.usd)}.` : ''}`).join('\n');
    return {
      reply: `Layervia Studio has six studios under one roof:\n${list}\n\nSee all studios: ${SITE}/studios.html`,
      handoff: false,
      showWhatsApp: false,
      source: 'local',
    };
  }

  if (priceIntent) {
    const lines = K.studios.map((s: AnyObj) =>
      `- ${s.name}: from ${s.from ? `${s.from.pack} ${rs(s.from.pkr)} / ${usd(s.from.usd)}` : 'ask us'}`);
    const bundles = K.bundles.map((b: AnyObj) => `- ${b.name}: ${rs(b.pkr)} or ${usd(b.usd)}`).join('\n');
    return {
      reply:
        `Each studio has mini services, core packages and premium work. Starting prices:\n${lines.join('\n')}\n\n` +
        `Bundles:\n${bundles}\n\nFull rate cards: ${SITE}/pricing.html. Final price is confirmed in writing after we agree the scope.`,
      handoff: false,
      showWhatsApp: false,
      source: 'local',
    };
  }

  if (/\b(bundle|bundles|combo|package deal|discount|all in one)\b/.test(t)) {
    const bundles = K.bundles.map((b: AnyObj) =>
      `- ${b.name} (${rs(b.pkr)} or ${usd(b.usd)}): ${b.pitch} Includes: ${b.inc.join(', ')}.`).join('\n');
    return { reply: `Bundles combine several studios:\n${bundles}\n\nSee ${SITE}/pricing.html`, handoff: false, showWhatsApp: false, source: 'local' };
  }

  if (/\b(process|how it works|how do you work|steps|get started|start a project|begin|workflow of project)\b/.test(t)) {
    return {
      reply: `Our process:\n${K.process.map((x: string, i: number) => `${i + 1}. ${x}`).join('\n')}\n\nYou get a free quote on the contact page: ${SITE}/contact.html`,
      handoff: false,
      showWhatsApp: false,
      source: 'local',
    };
  }

  if (/\b(founder|ceo|who (runs|owns|started|is behind)|who made|owner|nyvrah)\b/.test(t)) {
    return {
      reply: `Layervia Studio is founder-led. The founder and CEO is known as Nyvrah R. The studio shares no photo of the founder — "No face, only the work." Read more: ${SITE}/founder.html`,
      handoff: false,
      showWhatsApp: false,
      source: 'local',
    };
  }

  if (/\b(who are you|what is layervia|about layervia|about you|where are you|location|based|office|address|lahore|pakistan|do you work (abroad|international|outside))\b/.test(t)) {
    return {
      reply: `${K.about}\nBased in ${K.location}. We work with clients in Pakistan and abroad (PKR and USD rate cards).`,
      handoff: false,
      showWhatsApp: false,
      source: 'local',
    };
  }

  if (/\b(portal|account|sign ?up|signup|register|login|log in|dashboard|track (my )?project|my invoice|my project|client area)\b/.test(t)) {
    return {
      reply: `Clients can create a free account in the client portal to track project progress, send messages, upload files and submit payment proof.\nSign up: ${SITE}/app/signup/\nLog in: ${SITE}/app/login/`,
      handoff: false,
      showWhatsApp: false,
      source: 'local',
    };
  }

  if (/\b(guarantee|results|refund|money back)\b/.test(t)) {
    return {
      reply: `We guarantee clear scope and careful work, not sales or rankings. Terms are confirmed in writing, and you see a preview before launch.`,
      handoff: false,
      showWhatsApp: false,
      source: 'local',
    };
  }

  const faq = faqMatch(text);
  if (faq) return faq;

  // Last attempt: broad studio keyword check without price question.
  if (studioKey) {
    const ans = answerStudio(text, studioKey);
    if (ans) return ans;
  }

  return { reply: FALLBACK_ANSWER, handoff: true, showWhatsApp: true, source: 'local' };
}
