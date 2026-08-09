// Listing post templates. Each template defines a visual card style (rendered
// client-side) and a caption builder that tailors copy per social platform.

const TEMPLATES = [
  {
    id: 'just-listed',
    name: 'Just Listed — Modern',
    badge: 'JUST LISTED',
    accent: '#2563eb',
    accent2: '#60a5fa',
    description: 'Clean, modern announcement card for fresh listings.',
    tone: 'energetic'
  },
  {
    id: 'luxury',
    name: 'Luxury Showcase',
    badge: 'LUXURY LISTING',
    accent: '#b8860b',
    accent2: '#1c1917',
    description: 'Dark + gold premium look for high-end properties.',
    tone: 'elegant'
  },
  {
    id: 'open-house',
    name: 'Open House Alert',
    badge: 'OPEN HOUSE',
    accent: '#059669',
    accent2: '#34d399',
    description: 'Event-style card highlighting the open house date and time.',
    tone: 'inviting'
  },
  {
    id: 'price-drop',
    name: 'Price Drop',
    badge: 'PRICE REDUCED',
    accent: '#dc2626',
    accent2: '#f87171',
    description: 'Urgency-driven card for price reductions.',
    tone: 'urgent'
  },
  {
    id: 'just-sold',
    name: 'Just Sold',
    badge: 'SOLD',
    accent: '#7c3aed',
    accent2: '#a78bfa',
    description: 'Celebratory card to showcase a closed deal.',
    tone: 'celebratory'
  },
  {
    id: 'minimal',
    name: 'Minimal Clean',
    badge: 'FOR SALE',
    accent: '#0f172a',
    accent2: '#64748b',
    description: 'Understated, typography-first layout that lets the photo speak.',
    tone: 'calm'
  }
];

const PLATFORMS = ['facebook', 'instagram', 'twitter', 'linkedin'];

function money(n) {
  return '$' + Number(n || 0).toLocaleString('en-US');
}

function detailsLine(p) {
  const parts = [];
  if (p.beds) parts.push(`${p.beds} bed`);
  if (p.baths) parts.push(`${p.baths} bath`);
  if (p.sqft) parts.push(`${Number(p.sqft).toLocaleString()} sqft`);
  return parts.join(' | ');
}

function cityTag(p) {
  return (p.city || '').replace(/[^a-zA-Z0-9]/g, '');
}

function headline(t, p) {
  switch (t.id) {
    case 'just-listed': return `JUST LISTED: ${p.title}`;
    case 'luxury':      return `An exceptional offering: ${p.title}`;
    case 'open-house':  return `OPEN HOUSE${p.open_house ? ' — ' + p.open_house : ''}: ${p.title}`;
    case 'price-drop':  return `PRICE REDUCED: ${p.title}`;
    case 'just-sold':   return `SOLD! Another happy closing at ${p.address}`;
    case 'minimal':     return `${p.title} — ${money(p.price)}`;
    default:            return p.title;
  }
}

function cta(t) {
  switch (t.id) {
    case 'just-listed': return 'DM me to schedule a private tour before it\'s gone!';
    case 'luxury':      return 'Private showings by appointment. Inquire for the full portfolio.';
    case 'open-house':  return 'Stop by — no appointment needed. I\'d love to show you around!';
    case 'price-drop':  return 'Opportunities like this move fast. Reach out today!';
    case 'just-sold':   return 'Thinking of buying or selling? Let\'s talk about your goals.';
    case 'minimal':     return 'Contact me for details or a showing.';
    default:            return 'Get in touch for more info.';
  }
}

function hashtags(t, p, count) {
  const base = ['#RealEstate', `#${cityTag(p)}RealEstate`, '#DreamHome', '#HomeSweetHome',
    '#Realtor', '#HouseHunting', '#Property', '#NewHome', '#RealEstateAgent', '#HomeBuyers'];
  const byTemplate = {
    'just-listed': ['#JustListed', '#NewListing'],
    'luxury': ['#LuxuryRealEstate', '#LuxuryHomes', '#MillionDollarListing'],
    'open-house': ['#OpenHouse', '#OpenHouseWeekend'],
    'price-drop': ['#PriceReduced', '#PriceDrop', '#Deal'],
    'just-sold': ['#JustSold', '#Sold', '#ClosingDay'],
    'minimal': ['#ForSale', '#Listing']
  };
  const tags = [...(byTemplate[t.id] || []), ...base];
  return tags.slice(0, count).join(' ');
}

// Build the caption for one platform.
function buildCaption(template, property, platform) {
  const t = template, p = property;
  const head = headline(t, p);
  const loc = `${p.address}, ${p.city}, ${p.state}${p.zip ? ' ' + p.zip : ''}`;
  const details = detailsLine(p);
  const desc = (p.description || '').trim();

  switch (platform) {
    case 'twitter': {
      // 280-char budget: headline + price + details + a few tags
      let text = `${head}\n${money(p.price)} | ${details}\n${p.city}, ${p.state}`;
      const tags = '\n' + hashtags(t, p, 3);
      if ((text + tags).length <= 280) text += tags;
      return text.length > 280 ? text.slice(0, 277) + '...' : text;
    }
    case 'instagram': {
      const shortDesc = desc.length > 300 ? desc.slice(0, 297) + '...' : desc;
      return [
        `${emoji(t)} ${head}`,
        '',
        `📍 ${loc}`,
        `💰 ${money(p.price)}${t.id === 'just-sold' ? ' (list price)' : ''}`,
        details ? `🏠 ${details}` : '',
        '',
        shortDesc,
        '',
        `✨ ${cta(t)}`,
        '',
        hashtags(t, p, 12)
      ].filter(l => l !== null).join('\n');
    }
    case 'linkedin': {
      return [
        head,
        '',
        `${loc} — ${money(p.price)}`,
        details ? details : '',
        '',
        desc,
        '',
        cta(t),
        '',
        hashtags(t, p, 5)
      ].join('\n');
    }
    case 'facebook':
    default: {
      const shortDesc = desc.length > 500 ? desc.slice(0, 497) + '...' : desc;
      return [
        `${emoji(t)} ${head}`,
        '',
        `📍 ${loc}`,
        `💰 ${money(p.price)} ${details ? '| ' + details : ''}`,
        '',
        shortDesc,
        '',
        `👉 ${cta(t)}`,
        '',
        hashtags(t, p, 6)
      ].join('\n');
    }
  }
}

function emoji(t) {
  return { 'just-listed': '🏡', luxury: '✨', 'open-house': '📅', 'price-drop': '📉', 'just-sold': '🎉', minimal: '🔑' }[t.id] || '🏡';
}

function getTemplate(id) {
  return TEMPLATES.find(t => t.id === id) || null;
}

// Captions for every platform at once (used by the composer preview).
function buildAllCaptions(templateId, property) {
  const t = getTemplate(templateId);
  if (!t) return null;
  const out = {};
  for (const platform of PLATFORMS) out[platform] = buildCaption(t, property, platform);
  return out;
}

module.exports = { TEMPLATES, PLATFORMS, getTemplate, buildCaption, buildAllCaptions };
