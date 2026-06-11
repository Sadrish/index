// Social platform adapters + simultaneous publisher.
//
// Each adapter implements: publish({ caption, imageUrl, link }) -> { url }
//
// Adapters run in REAL mode when their API credentials are present in the
// environment, otherwise they run in DEMO mode which simulates network
// latency and returns realistic fake post URLs. This lets the whole app work
// end-to-end out of the box, while real publishing only requires env vars.
//
// Real-mode credentials:
//   Facebook:  FB_PAGE_ID, FB_PAGE_TOKEN          (Graph API page photo/feed post)
//   Instagram: IG_USER_ID, IG_ACCESS_TOKEN        (Graph API container -> publish)
//   Twitter/X: TWITTER_BEARER_TOKEN               (OAuth2 user-context, POST /2/tweets)
//   LinkedIn:  LINKEDIN_ACCESS_TOKEN, LINKEDIN_AUTHOR_URN  (ugcPosts)

const db = require('./db');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const rid = () => Math.random().toString(36).slice(2, 12);

async function demoPublish(platform, handle) {
  await sleep(300 + Math.random() * 900); // simulate network latency
  const id = Date.now().toString().slice(-8) + rid();
  const urls = {
    facebook: `https://facebook.com/${handle}/posts/${id}`,
    instagram: `https://instagram.com/p/${rid().toUpperCase()}/`,
    twitter: `https://x.com/${handle}/status/17${id}`,
    linkedin: `https://linkedin.com/feed/update/urn:li:share:${id}`
  };
  return { url: urls[platform] || `https://${platform}.com/${id}` };
}

const adapters = {
  facebook: {
    isReal: () => !!(process.env.FB_PAGE_ID && process.env.FB_PAGE_TOKEN),
    async publish({ caption, imageUrl, handle }) {
      if (!this.isReal()) return demoPublish('facebook', handle);
      const pageId = process.env.FB_PAGE_ID;
      const token = process.env.FB_PAGE_TOKEN;
      const endpoint = imageUrl
        ? `https://graph.facebook.com/v19.0/${pageId}/photos`
        : `https://graph.facebook.com/v19.0/${pageId}/feed`;
      const body = imageUrl
        ? { url: imageUrl, caption, access_token: token }
        : { message: caption, access_token: token };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `Facebook API ${res.status}`);
      const postId = data.post_id || data.id;
      return { url: `https://facebook.com/${postId}` };
    }
  },

  instagram: {
    isReal: () => !!(process.env.IG_USER_ID && process.env.IG_ACCESS_TOKEN),
    async publish({ caption, imageUrl, handle }) {
      if (!this.isReal()) return demoPublish('instagram', handle);
      if (!imageUrl) throw new Error('Instagram requires an image');
      const userId = process.env.IG_USER_ID;
      const token = process.env.IG_ACCESS_TOKEN;
      // Step 1: create media container
      let res = await fetch(`https://graph.facebook.com/v19.0/${userId}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_url: imageUrl, caption, access_token: token })
      });
      let data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `Instagram API ${res.status}`);
      // Step 2: publish container
      res = await fetch(`https://graph.facebook.com/v19.0/${userId}/media_publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creation_id: data.id, access_token: token })
      });
      data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `Instagram publish ${res.status}`);
      return { url: `https://instagram.com/p/${data.id}/` };
    }
  },

  twitter: {
    isReal: () => !!process.env.TWITTER_BEARER_TOKEN,
    async publish({ caption, handle }) {
      if (!this.isReal()) return demoPublish('twitter', handle);
      const res = await fetch('https://api.twitter.com/2/tweets', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.TWITTER_BEARER_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ text: caption })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.title || `Twitter API ${res.status}`);
      return { url: `https://x.com/${handle}/status/${data.data.id}` };
    }
  },

  linkedin: {
    isReal: () => !!(process.env.LINKEDIN_ACCESS_TOKEN && process.env.LINKEDIN_AUTHOR_URN),
    async publish({ caption, handle }) {
      if (!this.isReal()) return demoPublish('linkedin', handle);
      const res = await fetch('https://api.linkedin.com/v2/ugcPosts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.LINKEDIN_ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
          'X-Restli-Protocol-Version': '2.0.0'
        },
        body: JSON.stringify({
          author: process.env.LINKEDIN_AUTHOR_URN,
          lifecycleState: 'PUBLISHED',
          specificContent: {
            'com.linkedin.ugc.ShareContent': {
              shareCommentary: { text: caption },
              shareMediaCategory: 'NONE'
            }
          },
          visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' }
        })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || `LinkedIn API ${res.status}`);
      }
      const id = res.headers.get('x-restli-id');
      return { url: `https://linkedin.com/feed/update/${id}` };
    }
  }
};

function platformMode(platform) {
  const a = adapters[platform];
  return a && a.isReal() ? 'live' : 'demo';
}

// Publish a post to ALL of its target platforms simultaneously.
// Updates each post_target row and the post's aggregate status.
async function publishPost(postId) {
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  if (!post) throw new Error('Post not found');
  const property = post.property_id
    ? db.prepare('SELECT * FROM properties WHERE id = ?').get(post.property_id)
    : null;
  const targets = db.prepare("SELECT * FROM post_targets WHERE post_id = ? AND status != 'posted'").all(postId);

  db.prepare('UPDATE posts SET status = ? WHERE id = ?').run('publishing', postId);

  const markTarget = db.prepare(
    "UPDATE post_targets SET status = ?, external_url = ?, error = ?, posted_at = ? WHERE id = ?");

  // All platforms fire at the same time.
  await Promise.all(targets.map(async target => {
    const account = db.prepare(
      'SELECT * FROM social_accounts WHERE user_id = ? AND platform = ?'
    ).get(post.user_id, target.platform);
    try {
      if (!account || account.status !== 'connected') {
        throw new Error(`No connected ${target.platform} account`);
      }
      const adapter = adapters[target.platform];
      if (!adapter) throw new Error(`Unsupported platform: ${target.platform}`);
      const result = await adapter.publish({
        caption: target.caption,
        imageUrl: property ? property.image_url : '',
        handle: account.handle
      });
      markTarget.run('posted', result.url, '', new Date().toISOString(), target.id);
    } catch (err) {
      markTarget.run('failed', '', String(err.message || err), null, target.id);
    }
  }));

  const all = db.prepare('SELECT status FROM post_targets WHERE post_id = ?').all(postId);
  const posted = all.filter(t => t.status === 'posted').length;
  const status = posted === all.length ? 'published' : posted > 0 ? 'partial' : 'failed';
  db.prepare('UPDATE posts SET status = ? WHERE id = ?').run(status, postId);
  return status;
}

module.exports = { adapters, platformMode, publishPost };
