// Background scheduler: publishes posts whose scheduled time has arrived.
const db = require('./db');
const { publishPost } = require('./social');

const TICK_MS = 15_000;

async function tick() {
  const due = db.prepare(`
    SELECT id FROM posts
    WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ?
  `).all(new Date().toISOString());
  for (const row of due) {
    try {
      await publishPost(row.id);
      console.log(`[scheduler] published post #${row.id}`);
    } catch (err) {
      console.error(`[scheduler] post #${row.id} failed:`, err.message);
      db.prepare('UPDATE posts SET status = ? WHERE id = ?').run('failed', row.id);
    }
  }
}

function startScheduler() {
  setInterval(() => tick().catch(err => console.error('[scheduler]', err)), TICK_MS);
  console.log(`[scheduler] running (every ${TICK_MS / 1000}s)`);
}

module.exports = { startScheduler };
