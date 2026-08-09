// Real-time intent engine.
//
// Every user interaction is captured as an event (property views, dwell time,
// searches, favorites, inquiries, listing/posting activity). Intent is computed
// on demand from the event stream — weighted signals with exponential recency
// decay — so a profile is always live: the moment a buyer favorites a property
// or sends an inquiry, their score, classification and predictions change.
//
// Output per user:
//   score          0-100 engagement-weighted intent strength
//   temperature    hot / warm / cool / cold
//   classification buying / selling / marketing / browsing
//   confidence     0-1, grows with signal volume
//   predictions    budget range, preferred cities & types, beds, timeframe,
//                  conversion likelihood, next best action
//   signals        the top decayed signals driving the score

const db = require('./db');

// Signal weights per event type. dwell is weighted by seconds (capped).
const WEIGHTS = {
  view_property: 3,
  repeat_view: 5,      // derived: same property viewed 2+ times
  dwell: 0.08,         // per second, capped at 6 pts per event
  search: 2,
  filter_search: 3,    // search with price/bed filters = stronger intent
  favorite: 9,
  unfavorite: -4,
  inquiry: 22,
  view_market: 1,
  create_property: 12, // seller/agency signal
  update_property: 4,
  social_post: 6,      // marketing signal
  connect_account: 3
};

const HALF_LIFE_DAYS = 3; // a signal loses half its weight every 3 days

const BUYING_TYPES = ['view_property', 'repeat_view', 'dwell', 'search', 'filter_search',
  'favorite', 'inquiry', 'view_market'];
const SELLING_TYPES = ['create_property', 'update_property'];
const MARKETING_TYPES = ['social_post', 'connect_account'];

function decayFactor(createdAt) {
  const ageDays = (Date.now() - new Date(createdAt + 'Z').getTime()) / 86400_000;
  return Math.pow(0.5, Math.max(0, ageDays) / HALF_LIFE_DAYS);
}

function eventWeight(ev) {
  if (ev.type === 'dwell') {
    let seconds = 0;
    try { seconds = Number(JSON.parse(ev.metadata || '{}').seconds) || 0; } catch {}
    return Math.min(6, seconds * WEIGHTS.dwell);
  }
  return WEIGHTS[ev.type] || 0;
}

function recordEvent(userId, type, propertyId = null, metadata = {}) {
  if (!WEIGHTS.hasOwnProperty(type)) return null;
  return db.prepare(
    'INSERT INTO events (user_id, type, property_id, metadata) VALUES (?, ?, ?, ?)'
  ).run(userId, type, propertyId, JSON.stringify(metadata || {}));
}

function median(nums) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function topCounts(items, n = 3) {
  const counts = {};
  for (const i of items) if (i) counts[i] = (counts[i] || 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, n).map(e => e[0]);
}

// Compute the live intent profile for a user.
function computeIntent(userId) {
  const user = db.prepare('SELECT id, name, email, company, role FROM users WHERE id = ?').get(userId);
  if (!user) return null;

  const events = db.prepare(`
    SELECT e.*, p.price AS p_price, p.city AS p_city, p.type AS p_type, p.beds AS p_beds
    FROM events e LEFT JOIN properties p ON p.id = e.property_id
    WHERE e.user_id = ? AND e.created_at > datetime('now', '-30 days')
    ORDER BY e.created_at DESC LIMIT 500
  `).all(userId);

  // Derive repeat views (same property viewed more than once).
  const viewCounts = {};
  for (const ev of events) {
    if (ev.type === 'view_property' && ev.property_id) {
      viewCounts[ev.property_id] = (viewCounts[ev.property_id] || 0) + 1;
    }
  }
  const repeatViews = Object.values(viewCounts).filter(n => n > 1).length;

  // Score: weighted, recency-decayed signals.
  let raw = 0;
  const byCategory = { buying: 0, selling: 0, marketing: 0 };
  const signalTotals = {};
  for (const ev of events) {
    const w = eventWeight(ev) * decayFactor(ev.created_at);
    raw += Math.max(0, w);
    signalTotals[ev.type] = (signalTotals[ev.type] || 0) + w;
    if (BUYING_TYPES.includes(ev.type)) byCategory.buying += Math.max(0, w);
    else if (SELLING_TYPES.includes(ev.type)) byCategory.selling += Math.max(0, w);
    else if (MARKETING_TYPES.includes(ev.type)) byCategory.marketing += Math.max(0, w);
  }
  raw += repeatViews * WEIGHTS.repeat_view;
  if (repeatViews) signalTotals.repeat_view = repeatViews * WEIGHTS.repeat_view;

  // Squash to 0-100 (saturating: ~50 pts of raw signal ≈ score 63).
  const score = Math.round(100 * (1 - Math.exp(-raw / 50)));
  const temperature = score >= 70 ? 'hot' : score >= 40 ? 'warm' : score >= 15 ? 'cool' : 'cold';

  // Classification: dominant behavioral category, falling back to role.
  let classification = 'browsing';
  const dominant = Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0];
  if (dominant && dominant[1] >= 5) {
    classification = { buying: 'buying', selling: 'selling', marketing: 'marketing' }[dominant[0]];
  } else if (user.role === 'owner') classification = 'selling';
  else if (user.role === 'agency') classification = 'marketing';

  const confidence = Math.min(1, events.length / 25);

  // ---- Predictions (from properties the user engaged with) ----
  const engaged = events.filter(e =>
    ['view_property', 'favorite', 'inquiry', 'dwell'].includes(e.type) && e.p_price);
  // favorites & inquiries count double for preference inference
  const weighted = engaged.flatMap(e =>
    ['favorite', 'inquiry'].includes(e.type) ? [e, e] : [e]);

  const prices = weighted.map(e => e.p_price);
  const med = median(prices);
  const budget = med ? {
    low: Math.round(med * 0.85 / 1000) * 1000,
    high: Math.round(med * 1.15 / 1000) * 1000,
    median: Math.round(med)
  } : null;

  const cities = topCounts(weighted.map(e => e.p_city));
  const types = topCounts(weighted.map(e => e.p_type), 2);
  const beds = median(weighted.map(e => e.p_beds).filter(Boolean));

  const timeframe = temperature === 'hot' ? '0-30 days'
    : temperature === 'warm' ? '1-3 months'
    : temperature === 'cool' ? '3-6 months' : '6+ months';

  const likelihood = Math.round(score * 0.9 * (0.6 + 0.4 * confidence));

  const nextBestAction = pickNextBestAction(user, classification, temperature, signalTotals);

  const topSignals = Object.entries(signalTotals)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, 4)
    .map(([type, v]) => ({ type, weight: Math.round(v * 10) / 10 }));

  return {
    user,
    score, temperature, classification,
    confidence: Math.round(confidence * 100) / 100,
    eventCount: events.length,
    lastActivity: events[0] ? events[0].created_at : null,
    signals: topSignals,
    predictions: {
      budget,
      preferredCities: cities,
      preferredTypes: types,
      preferredBeds: beds || null,
      timeframe,
      conversionLikelihood: likelihood,
      nextBestAction
    }
  };
}

function pickNextBestAction(user, classification, temperature, signals) {
  if (classification === 'buying') {
    if ((signals.inquiry || 0) > 0) return 'Respond to their inquiry within the hour — inquiring buyers convert 5x more often.';
    if (temperature === 'hot') return 'Offer to schedule showings for their favorited properties this week.';
    if (temperature === 'warm') return 'Send a curated shortlist matching their predicted budget and areas.';
    return 'Add them to a drip campaign with new listings in their browsed areas.';
  }
  if (classification === 'selling') {
    if (temperature === 'hot') return 'Propose a listing agreement and a comparative market analysis now.';
    return 'Share a free home valuation to move them toward listing.';
  }
  if (classification === 'marketing') {
    return 'Suggest scheduling social posts for their active listings this week.';
  }
  return 'Send a welcome sequence to learn what they\'re looking for.';
}

// Content-based property recommendations for a (buyer) user.
function recommendProperties(userId, limit = 6) {
  const intent = computeIntent(userId);
  const seen = new Set(db.prepare(
    "SELECT DISTINCT property_id FROM events WHERE user_id = ? AND type = 'view_property'"
  ).all(userId).map(r => r.property_id));

  const market = db.prepare(`
    SELECT p.*, u.name AS lister_name, u.company AS lister_company, u.role AS lister_role
    FROM properties p JOIN users u ON u.id = p.user_id
    WHERE p.status IN ('For Sale', 'Open House') AND p.user_id != ?
  `).all(userId);

  const { budget, preferredCities, preferredTypes, preferredBeds } = intent.predictions;
  const scored = market.map(p => {
    let s = 0;
    if (budget) {
      const fit = 1 - Math.min(1, Math.abs(p.price - budget.median) / Math.max(budget.median, 1));
      s += fit * 40;
    }
    if (preferredCities.includes(p.city)) s += 25;
    if (preferredTypes.includes(p.type)) s += 15;
    if (preferredBeds && Math.abs(p.beds - preferredBeds) <= 1) s += 10;
    if (!seen.has(p.id)) s += 10; // prefer fresh inventory
    return { ...p, match: Math.round(s) };
  });
  return scored.sort((a, b) => b.match - a.match).slice(0, limit);
}

// Live leads for a seller (agency/owner): every user who engaged with their
// listings, with their current intent profile.
function leadsForSeller(sellerId) {
  const rows = db.prepare(`
    SELECT DISTINCT e.user_id FROM events e
    JOIN properties p ON p.id = e.property_id
    WHERE p.user_id = ? AND e.user_id != ?
      AND e.type IN ('view_property', 'dwell', 'favorite', 'inquiry')
  `).all(sellerId, sellerId);

  const leads = rows.map(r => {
    const intent = computeIntent(r.user_id);
    const engagement = db.prepare(`
      SELECT
        SUM(CASE WHEN e.type = 'view_property' THEN 1 ELSE 0 END) AS views,
        SUM(CASE WHEN e.type = 'favorite' THEN 1 ELSE 0 END) AS favorites,
        SUM(CASE WHEN e.type = 'inquiry' THEN 1 ELSE 0 END) AS inquiries
      FROM events e JOIN properties p ON p.id = e.property_id
      WHERE p.user_id = ? AND e.user_id = ?
    `).get(sellerId, r.user_id);
    return { ...intent, engagement };
  });
  return leads.sort((a, b) => b.score - a.score);
}

module.exports = { recordEvent, computeIntent, recommendProperties, leadsForSeller, WEIGHTS };
