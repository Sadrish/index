const express = require('express');
const db = require('./db');
const { createSession, destroySession, userFromRequest, requireAuth,
        hashPassword, checkPassword } = require('./auth');
const { TEMPLATES, PLATFORMS, buildAllCaptions } = require('./templates');
const { publishPost, platformMode } = require('./social');

const router = express.Router();

/* ---------------- Auth ---------------- */

router.post('/auth/signup', (req, res) => {
  const { name, email, password, company } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: 'Name, email and password are required' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (existing) return res.status(409).json({ error: 'An account with that email already exists' });
  const id = db.prepare('INSERT INTO users (name, email, password_hash, company) VALUES (?, ?, ?, ?)')
    .run(name, email.toLowerCase(), hashPassword(password), company || '').lastInsertRowid;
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
  res.json(db.prepare('SELECT * FROM properties WHERE id = ?').get(id));
});

router.put('/properties/:id', requireAuth, (req, res) => {
  const prop = db.prepare('SELECT * FROM properties WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!prop) return res.status(404).json({ error: 'Property not found' });
  const b = req.body || {};
  db.prepare(`UPDATE properties SET ${PROP_FIELDS.map(f => `${f} = ?`).join(', ')} WHERE id = ?`)
    .run(...PROP_FIELDS.map(f => b[f] ?? prop[f]), prop.id);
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

router.post('/posts', requireAuth, async (req, res) => {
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

  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  post.targets = db.prepare('SELECT * FROM post_targets WHERE post_id = ?').all(postId);
  res.json(post);
});

router.post('/posts/:id/publish', requireAuth, async (req, res) => {
  const post = db.prepare('SELECT * FROM posts WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });
  await publishPost(post.id);
  const fresh = db.prepare('SELECT * FROM posts WHERE id = ?').get(post.id);
  fresh.targets = db.prepare('SELECT * FROM post_targets WHERE post_id = ?').all(post.id);
  res.json(fresh);
});

router.delete('/posts/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM posts WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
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
