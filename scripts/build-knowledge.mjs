// Builds the chat knowledge base from the site's company.config.js files.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const root = process.cwd();
const dirs = ['.', 'web', 'commerce', 'design', 'growth', 'automation', 'mobile'];
const conf = {};
for (const d of dirs) {
  const code = fs.readFileSync(path.join(root, d, 'assets/company.config.js'), 'utf8');
  const ctx = { window: {} };
  vm.runInNewContext(code, ctx);
  conf[d] = ctx.window.CO;
}
const g = conf['.'];
const summaries = {
  web: 'Websites and web apps: link-in-bio pages, business sites, custom sites, web app MVPs and full web products.',
  commerce: 'Online stores of every type and budget: order pages, Shopify stores and custom-coded stores, plus five own themes (Tessera, Verdant, Voltage, Atelier and Hearth) and a Theme Maker.',
  design: 'Logos, brand identities, social media design and UI/UX design for websites and apps.',
  growth: 'Marketing campaigns, landing pages and reporting that tie spend to results.',
  automation: 'Workflow automation, WhatsApp and AI chat setups, integrations and custom business software.',
  mobile: 'Design and development of Android apps, from idea to Google Play release.'
};
const byId = { web: 'web', stores: 'commerce', design: 'design', growth: 'growth', automation: 'automation', mobile: 'mobile' };
const from = Object.fromEntries(g.from.map(f => [f.name, f]));
const studios = g.studios.map(s => {
  const key = byId[s.id];
  const c = conf[key];
  const f = from[s.name];
  return {
    id: s.id,
    key,
    name: s.name,
    tagline: s.tagline,
    summary: summaries[key],
    url: s.url,
    from: f ? { pack: f.pack, pkr: f.pkr, usd: f.usd } : null,
    packages: (c.tiers || []).flatMap(t => t.items.map(i => ({
      tier: t.name, name: i.name, pitch: i.pitch, pkr: i.pkr, usd: i.usd,
      delivery: i.delivery || '', features: i.features || []
    }))),
    plans: (c.plans || []).map(p => ({ name: p.name, pitch: p.pitch, pkr: p.pkr, usd: p.usd, per: p.per || '', features: p.features || [] })),
    addons: (c.addons || []).map(a => ({ name: a.name, note: a.note, pkr: a.pkr, usd: a.usd }))
  };
});

export const knowledge = {
  brand: g.name,
  founder: 'Nyvrah R',
  founderNote: 'The founder is known only as Nyvrah R. Do not invent a full name, photo, social profiles, team size, client list or history.',
  location: g.contact.city,
  contact: {
    whatsapp: g.contact.whatsapp,
    whatsappDigits: '923176226556',
    email: g.contact.email,
    website: g.contact.web
  },
  about: 'Layervia Studio is a founder-led studio in Lahore, Pakistan. It offers six services under one roof: Web Works, Commerce Works, Design Works, Growth Lab, Automation Labs and Mobile Lab. It works with clients in Pakistan and abroad and publishes a PKR rate card and a USD rate card. The motto is "Every layer engineered."',
  process: [
    'Brief: you tell us what you need.',
    'Scope and price: you get a written scope and price in PKR or USD.',
    'Build: we build and show progress.',
    'Launch: we test, launch and hand over.'
  ],
  replyTime: 'We reply by email or WhatsApp within one working day.',
  faqs: [
    { q: 'What is Layervia Studio?', a: 'A founder-led studio offering six services: Web Works, Commerce Works, Design Works, Growth Lab, Automation Labs and Mobile Lab.' },
    { q: 'Which studio do I need?', a: 'Tell us what you are building and we will point you to the right one. You can also send a free quote request on the contact page.' },
    { q: 'Do you work with clients abroad?', a: 'Yes. We publish a Pakistan (PKR) rate card and an international (USD) rate card.' },
    { q: 'How do prices work?', a: 'Each studio lists mini services, core packages and premium work. The final price is confirmed in writing after we agree the scope.' },
    { q: 'Can I pay in instalments?', a: 'Yes. Payment plans are listed on every rate card. Under Rs 25,000: 50% to start and 50% before delivery. Rs 25,000 to Rs 150,000: 40% to start, 30% at design approval and 30% before launch. Above Rs 150,000: 30% to start, then milestone payments; monthly instalments over up to 6 months can be agreed in writing, and final files are released on the last payment.' },
    { q: 'Do you guarantee results?', a: 'We guarantee clear scope and careful work, not sales or rankings.' },
    { q: 'Can one project use several studios?', a: 'Yes. For example a brand, a site and a first campaign. See the bundles on the pricing page.' },
    { q: 'How do I pay?', a: 'Payments are manual for now: JazzCash, Easypaisa, bank transfer, Wise and Payoneer. Payment details are shown to signed-in clients in the client portal. Never share card numbers or wallet PINs with anyone.' }
  ],
  crypto: null,
  paymentMethods: ['JazzCash', 'Easypaisa', 'Bank transfer', 'Wise', 'Payoneer'],
  paymentPlans: g.pay,
  bundles: g.bundles,
  studios,
  portals: {
    signup: '/app/signup/', login: '/app/login/',
    note: 'Clients can create a free account in the client portal to track project progress, send messages, upload files and submit payment proof.'
  }
};
fs.writeFileSync(path.join(root, 'assets/layervia-knowledge.js'),
  '/* Auto-generated from the site company.config.js files by scripts/build-knowledge.mjs. Edit that data source, then run the script again. */\nwindow.LV_KNOWLEDGE = ' + JSON.stringify(knowledge, null, 1) + ';\n');
fs.writeFileSync(path.join(root, 'neon/functions/chat/knowledge.ts'),
  '// Auto-generated from assets/layervia-knowledge.js data by scripts/build-knowledge.mjs.\nexport const KNOWLEDGE = ' + JSON.stringify(knowledge, null, 2) + ' as const;\n');
console.log('knowledge written:', knowledge.studios.length, 'studios,', knowledge.studios.reduce((n, s) => n + s.packages.length + s.plans.length, 0), 'items');
