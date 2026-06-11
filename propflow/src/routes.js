const express = require('express');
const db = require('./db');
const { createSession, destroySession, userFromRequest, requireAuth,
        hashPassword, checkPassword } = require('./auth');
const { TEMPLATES, PLATFORMS, buildAllCaptions } = require('./templates');
const { publishPost, platformMode } = require('./social');
const { recordEvent, computeIntent, recommendProperties, leadsForSeller } = require('./intent');

const router = express.Router();

// Express 4 doesn't forward rejected async handlers to the error middleware;
// without this wrapper a failed publish would hang the request.
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const ROLES = ['agency', 'owner', 'buyer'];

/* ---------------- Auth ---------------- */

router.post('/auth/signup', (req, res) => {
  const { name, email, password, company, role } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: 'Name, email and password are required' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  if (role && !ROLES.includes(role)) return res.status(400).json({ error: 'Role must be agency, owner or buyer' });
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (existing) return res.status(409).json({ error: 'An account with that email already exists' });
  const id = db.prepare('INSERT INTO users (name, email, password_hash, company, role) VALUES (?, ?, ?, ?, ?)')
    .run(name, email.toLowerCase(), hashPassword(password), company || '', role || 'buyer').lastInsertRowid;
  createSession(res, id);
  res.json({ ok: true });
});

router.post('/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').toLowerCase());
  if (!user || !checkPassword(password || '', user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  createSession(res, user.id);
  res.json({ ok: true });
});

router.post('/auth/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

router.get('/auth/me', (req, res) => {
  const user = userFromRequest(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  const { password_hash, ...safe } = user;
  res.json(safe);
});

/* ---------------- Properties ---------------- */

const PROP_FIELDS = ['title', 'address', 'city', 'state', 'zip', 'price', 'beds', 'baths',
  'sqft', 'type', 'status', 'description', 'features', 'image_url', 'open_house'];

router.get('/properties', requireAuth, (req, res) => {
  res.json(db.prepare('SELECT * FROM properties WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id));
});

router.post('/properties', requireAuth, (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.address || !b.city || !b.state || !b.price) {
    return res.status(400).json({ error: 'Title, address, city, state and price are required' });
  }
  const id = db.prepare(`
    INSERT INTO properties (user_id, ${PROP_FIELDS.join(', ')})
    VALUES (?, ${PROP_FIELDS.map(() => '?').join(', ')})
  `).run(req.user.id, ...PROP_FIELDS.map(f => b[f] ?? '')).lastInsertRowid;
  recordEvent(req.user.id, 'create_property', id);
  res.json(db.prepare('SELECT * FROM properties WHERE id = ?').get(id));
});

router.put('/properties/:id', requireAuth, (req, res) => {
  const prop = db.prepare('SELECT * FROM properties WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!prop) return res.status(404).json({ error: 'Property not found' });
  const b = req.body || {};
  db.prepare(`UPDATE properties SET ${PROP_FIELDS.map(f => `${f} = ?`).join(', ')} WHERE id = ?`)
    .run(...PROP_FIELDS.map(f => b[f] ?? prop[f]), prop.id);
  recordEvent(req.user.id, 'update_property', prop.id);
  res.json(db.prepare('SELECT * FROM properties WHERE id = ?').get(prop.id));
});

router.delete('/properties/:id', requireAuth, (req, res) => {
  const result = db.prepare('DELETE FROM properties WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ error: 'Property not found' });
  res.json({ ok: true });
});

/* ---------------- Social accounts ---------------- */

router.get('/accounts', requireAuth, (req, res) => {
  const accounts = db.prepare('SELECT * FROM social_accounts WHERE user_id = ?').all(req.user.id);
  res.json(accounts.map(a => ({ ...a, mode: platformMode(a.platform) })));
});

router.post('/accounts/connect', requireAuth, (req, res) => {
  const { platform, handle } = req.body || {};
  if (!PLATFORMS.includes(platform)) return res.status(400).json({ error: 'Unsupported platform' });
  if (!handle) return res.status(400).json({ error: 'Account handle is required' });
  db.prepare(`
    INSERT INTO social_accounts (user_id, platform, handle, status, mode)
    VALUES (?, ?, ?, 'connected', ?)
    ON CONFLICT(user_id, platform) DO UPDATE SET handle = excluded.handle, status = 'connected'
  `).run(req.user.id, platform, handle.replace(/^@/, ''), platformMode(platform));
  recordEvent(req.user.id, 'connect_account', null, { platform });
  res.json({ ok: true });
});

router.delete('/accounts/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM social_accounts WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

/* ---------------- Templates ---------------- */

router.get('/templates', requireAuth, (req, res) => res.json(TEMPLATES));

router.post('/templates/preview', requireAuth, (req, res) => {
  const { property_id, template_id } = req.body || {};
  const prop = db.prepare('SELECT * FROM properties WHERE id = ? AND user_id = ?').get(property_id, req.user.id);
  if (!prop) return res.status(404).json({ error: 'Property not found' });
  const captions = buildAllCaptions(template_id, prop);
  if (!captions) return res.status(400).json({ error: 'Unknown template' });
  res.json({ captions });
});

/* ---------------- Posts (simultaneous publishing + scheduling) ---------------- */

router.get('/posts', requireAuth, (req, res) => {
  const posts = db.prepare(`
    SELECT p.*, pr.title AS property_title, pr.image_url AS property_image
    FROM posts p LEFT JOIN properties pr ON pr.id = p.property_id
    WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT 100
  `).all(req.user.id);
  const targetsStmt = db.prepare('SELECT * FROM post_targets WHERE post_id = ?');
  res.json(posts.map(p => ({ ...p, targets: targetsStmt.all(p.id) })));
});

router.post('/posts', requireAuth, wrap(async (req, res) => {
  const { property_id, template_id, platforms, captions, schedule_at } = req.body || {};
  const prop = db.prepare('SELECT * FROM properties WHERE id = ? AND user_id = ?').get(property_id, req.user.id);
  if (!prop) return res.status(404).json({ error: 'Property not found' });
  if (!Array.isArray(platforms) || platforms.length === 0) {
    return res.status(400).json({ error: 'Select at least one platform' });
  }
  const invalid = platforms.filter(p => !PLATFORMS.includes(p));
  if (invalid.length) return res.status(400).json({ error: `Unsupported platforms: ${invalid.join(', ')}` });

  const connected = db.prepare(
    "SELECT platform FROM social_accounts WHERE user_id = ? AND status = 'connected'"
  ).all(req.user.id).map(a => a.platform);
  const notConnected = platforms.filter(p => !connected.includes(p));
  if (notConnected.length) {
    return res.status(400).json({ error: `Connect these accounts first: ${notConnected.join(', ')}` });
  }

  const defaults = buildAllCaptions(template_id, prop);
  if (!defaults) return res.status(400).json({ error: 'Unknown template' });

  let scheduledAt = null;
  if (schedule_at) {
    scheduledAt = new Date(schedule_at);
    if (isNaN(scheduledAt) || scheduledAt <= new Date()) {
      return res.status(400).json({ error: 'Schedule time must be in the future' });
    }
    scheduledAt = scheduledAt.toISOString();
  }

  const postId = db.prepare(`
    INSERT INTO posts (user_id, property_id, template_id, scheduled_at, status)
    VALUES (?, ?, ?, ?, ?)
  `).run(req.user.id, prop.id, template_id, scheduledAt, scheduledAt ? 'scheduled' : 'publishing').lastInsertRowid;

  const insertTarget = db.prepare('INSERT INTO post_targets (post_id, platform, caption) VALUES (?, ?, ?)');
  for (const platform of platforms) {
    const caption = (captions && captions[platform]) || defaults[platform];
    insertTarget.run(postId, platform, caption);
  }

  if (!scheduledAt) {
    // Publish to every selected platform simultaneously, right now.
    await publishPost(postId);
  }

  recordEvent(req.user.id, 'social_post', prop.id, { platforms });
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  post.targets = db.prepare('SELECT * FROM post_targets WHERE post_id = ?').all(postId);
  res.json(post);
}));

router.post('/posts/:id/publish', requireAuth, wrap(async (req, res) => {
  const post = db.prepare('SELECT * FROM posts WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });
  await publishPost(post.id);
  const fresh = db.prepare('SELECT * FROM posts WHERE id = ?').get(post.id);
  fresh.targets = db.prepare('SELECT * FROM post_targets WHERE post_id = ?').all(post.id);
  res.json(fresh);
}));

router.delete('/posts/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM posts WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

/* ---------------- Marketplace (all roles) ---------------- */

router.get('/market', requireAuth, (req, res) => {
  const { q, min_price, max_price, beds, type } = req.query;
  let sql = `
    SELECT p.*, u.name AS lister_name, u.company AS lister_company, u.role AS lister_role,
      EXISTS(SELECT 1 FROM favorites f WHERE f.user_id = ? AND f.property_id = p.id) AS favorited
    FROM properties p JOIN users u ON u.id = p.user_id
    WHERE p.status IN ('For Sale', 'Open House')`;
  const args = [req.user.id];
  if (q) { sql += ' AND (p.title LIKE ? OR p.city LIKE ? OR p.address LIKE ? OR p.state LIKE ?)';
           args.push(...Array(4).fill(`%${q}%`)); }
  if (min_price) { sql += ' AND p.price >= ?'; args.push(Number(min_price)); }
  if (max_price) { sql += ' AND p.price <= ?'; args.push(Number(max_price)); }
  if (beds) { sql += ' AND p.beds >= ?'; args.push(Number(beds)); }
  if (type) { sql += ' AND p.type = ?'; args.push(type); }
  sql += ' ORDER BY p.created_at DESC LIMIT 100';
  const hasFilters = !!(min_price || max_price || beds || type);
  if (q || hasFilters) {
    recordEvent(req.user.id, hasFilters ? 'filter_search' : 'search', null,
      { q: q || '', min_price, max_price, beds, type });
  } else {
    recordEvent(req.user.id, 'view_market');
  }
  res.json(db.prepare(sql).all(...args));
});

router.post('/market/:id/inquire', requireAuth, (req, res) => {
  const { message } = req.body || {};
  if (!message || !message.trim()) return res.status(400).json({ error: 'Message is required' });
  const prop = db.prepare('SELECT * FROM properties WHERE id = ?').get(req.params.id);
  if (!prop) return res.status(404).json({ error: 'Property not found' });
  if (prop.user_id === req.user.id) return res.status(400).json({ error: 'You cannot inquire about your own listing' });
  db.prepare('INSERT INTO inquiries (buyer_id, property_id, message) VALUES (?, ?, ?)')
    .run(req.user.id, prop.id, message.trim());
  recordEvent(req.user.id, 'inquiry', prop.id);
  res.json({ ok: true });
});

router.get('/inquiries', requireAuth, (req, res) => {
  const received = db.prepare(`
    SELECT i.*, p.title AS property_title, u.name AS buyer_name, u.email AS buyer_email
    FROM inquiries i JOIN properties p ON p.id = i.property_id JOIN users u ON u.id = i.buyer_id
    WHERE p.user_id = ? ORDER BY i.created_at DESC LIMIT 100
  `).all(req.user.id);
  const sent = db.prepare(`
    SELECT i.*, p.title AS property_title, u.name AS lister_name
    FROM inquiries i JOIN properties p ON p.id = i.property_id JOIN users u ON u.id = p.user_id
    WHERE i.buyer_id = ? ORDER BY i.created_at DESC LIMIT 100
  `).all(req.user.id);
  res.json({ received, sent });
});

/* ---------------- Favorites ---------------- */

router.get('/favorites', requireAuth, (req, res) => {
  res.json(db.prepare(`
    SELECT p.*, u.name AS lister_name, u.company AS lister_company, 1 AS favorited
    FROM favorites f JOIN properties p ON p.id = f.property_id JOIN users u ON u.id = p.user_id
    WHERE f.user_id = ? ORDER BY f.created_at DESC
  `).all(req.user.id));
});

router.post('/favorites/:propertyId', requireAuth, (req, res) => {
  const prop = db.prepare('SELECT id FROM properties WHERE id = ?').get(req.params.propertyId);
  if (!prop) return res.status(404).json({ error: 'Property not found' });
  db.prepare('INSERT OR IGNORE INTO favorites (user_id, property_id) VALUES (?, ?)')
    .run(req.user.id, prop.id);
  recordEvent(req.user.id, 'favorite', prop.id);
  res.json({ ok: true });
});

router.delete('/favorites/:propertyId', requireAuth, (req, res) => {
  db.prepare('DELETE FROM favorites WHERE user_id = ? AND property_id = ?')
    .run(req.user.id, req.params.propertyId);
  recordEvent(req.user.id, 'unfavorite', Number(req.params.propertyId));
  res.json({ ok: true });
});

/* ---------------- Intent engine ---------------- */

// Behavioral event ingestion (property views, dwell time) from the frontend.
router.post('/events', requireAuth, (req, res) => {
  const { type, property_id, metadata } = req.body || {};
  const allowed = ['view_property', 'dwell'];
  if (!allowed.includes(type)) return res.status(400).json({ error: 'Unsupported event type' });
  recordEvent(req.user.id, type, property_id || null, metadata || {});
  res.json({ ok: true });
});

// The user's own live intent profile + property recommendations.
router.get('/intent/me', requireAuth, (req, res) => {
  res.json({
    intent: computeIntent(req.user.id),
    recommendations: recommendProperties(req.user.id)
  });
});

// Live leads with intent profiles for sellers (agencies & owners).
router.get('/leads', requireAuth, (req, res) => {
  if (req.user.role === 'buyer') return res.status(403).json({ error: 'Leads are for agencies and owners' });
  res.json(leadsForSeller(req.user.id));
});

/* ---------------- Dashboard ---------------- */

router.get('/dashboard', requireAuth, (req, res) => {
  const uid = req.user.id;
  const one = (sql, ...args) => db.prepare(sql).get(...args).n;
  res.json({
    properties: one('SELECT COUNT(*) n FROM properties WHERE user_id = ?', uid),
    activeListings: one("SELECT COUNT(*) n FROM properties WHERE user_id = ? AND status IN ('For Sale','Open House','Pending')", uid),
    accounts: one("SELECT COUNT(*) n FROM social_accounts WHERE user_id = ? AND status = 'connected'", uid),
    published: one("SELECT COUNT(*) n FROM posts WHERE user_id = ? AND status IN ('published','partial')", uid),
    scheduled: one("SELECT COUNT(*) n FROM posts WHERE user_id = ? AND status = 'scheduled'", uid),
    targetsPosted: one(`SELECT COUNT(*) n FROM post_targets t JOIN posts p ON p.id = t.post_id
                        WHERE p.user_id = ? AND t.status = 'posted'`, uid),
    recentPosts: db.prepare(`
      SELECT p.*, pr.title AS property_title FROM posts p
      LEFT JOIN properties pr ON pr.id = p.property_id
      WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT 5
    `).all(uid)
  });
});

module.exports = router;
