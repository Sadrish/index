/* PropFlow SPA */

const $ = sel => document.querySelector(sel);
const $$ = sel => [...document.querySelectorAll(sel)];

const esc = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '$' + Number(n || 0).toLocaleString('en-US');

const PLATFORM_META = {
  facebook:  { name: 'Facebook',  ico: 'f',  color: '#1877f2', limit: 63206 },
  instagram: { name: 'Instagram', ico: '📷', color: '#e1306c', limit: 2200 },
  twitter:   { name: 'X / Twitter', ico: '𝕏', color: '#0f172a', limit: 280 },
  linkedin:  { name: 'LinkedIn',  ico: 'in', color: '#0a66c2', limit: 3000 }
};

const ROLE_META = {
  agency: { label: 'Agency', icon: '🏢' },
  owner: { label: 'Owner', icon: '🔑' },
  buyer: { label: 'Buyer', icon: '🔍' }
};
const TEMP_ICON = { hot: '🔥', warm: '🌤', cool: '🧊', cold: '❄️' };
const SIGNAL_LABEL = {
  view_property: 'Property views', repeat_view: 'Repeat views', dwell: 'Time on listings',
  search: 'Searches', filter_search: 'Filtered searches', favorite: 'Favorites',
  inquiry: 'Inquiries', view_market: 'Market browsing', create_property: 'Listed properties',
  update_property: 'Listing updates', social_post: 'Social posts', connect_account: 'Account setup'
};

const STATUS_BADGE = {
  'For Sale': 'badge-sale', 'Open House': 'badge-open',
  'Pending': 'badge-pending', 'Sold': 'badge-sold'
};

const state = {
  user: null, properties: [], templates: [], accounts: [], posts: [], dashboard: null,
  composer: { propertyId: null, templateId: null, captions: {}, tab: 'facebook', platforms: new Set(), when: 'now', scheduleAt: '' }
};

/* ---------------- API ---------------- */

async function api(path, method = 'GET', body) {
  const res = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin'
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/* ---------------- Toasts & modal ---------------- */

function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  $('#toast-container').appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function openModal(html) {
  $('#modal-root').innerHTML = `<div class="modal-backdrop"><div class="modal">${html}</div></div>`;
  $('.modal-backdrop').addEventListener('click', e => {
    if (e.target.classList.contains('modal-backdrop')) closeModal();
  });
}
function closeModal() { $('#modal-root').innerHTML = ''; }

/* ---------------- Listing card renderer (templates) ---------------- */

function listingCard(p, t) {
  const grad = `linear-gradient(135deg, ${t.accent}, ${t.accent2})`;
  const oh = t.id === 'open-house' && p.open_house
    ? `<div class="lc-openhouse" style="color:${t.accent}">📅 ${esc(p.open_house)} — see you there!</div>` : '';
  return `
  <div class="listing-card tpl-${t.id}">
    <div class="lc-img" style="background-image:url('${esc(p.image_url)}')">
      <span class="lc-badge" style="background:${grad}">${esc(t.badge)}</span>
      <span class="lc-price-tag" style="background:${t.id === 'luxury' ? '#b8860b' : t.accent}">${money(p.price)}</span>
    </div>
    <div class="lc-bar" style="background:${grad}"></div>
    <div class="lc-body">
      <div class="lc-title">${esc(p.title)}</div>
      <div class="lc-addr">${esc(p.address)}, ${esc(p.city)}, ${esc(p.state)} ${esc(p.zip)}</div>
      <div class="lc-meta">
        ${p.beds ? `<span>🛏 ${p.beds} bd</span>` : ''}
        ${p.baths ? `<span>🛁 ${p.baths} ba</span>` : ''}
        ${p.sqft ? `<span>📐 ${Number(p.sqft).toLocaleString()} sqft</span>` : ''}
      </div>
      ${oh}
    </div>
  </div>`;
}

/* ---------------- Auth screen ---------------- */

function showAuth() {
  $('#auth-screen').classList.remove('hidden');
  $('#app-shell').classList.add('hidden');
}

function showApp() {
  $('#auth-screen').classList.add('hidden');
  $('#app-shell').classList.remove('hidden');
  const rm = ROLE_META[state.user.role] || ROLE_META.agency;
  $('#user-chip').innerHTML = `<strong>${esc(state.user.name)}</strong>
    <small>${rm.icon} ${rm.label} · ${esc(state.user.company || state.user.email)}</small>`;
  $$('.sidebar-nav a').forEach(a => {
    const roles = (a.dataset.roles || '').split(',');
    a.classList.toggle('hidden', !roles.includes(state.user.role));
  });
  route();
}

function authError(msg) {
  const el = $('#auth-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}

function wireAuth() {
  $('#tab-login').onclick = () => {
    $('#tab-login').classList.add('active'); $('#tab-signup').classList.remove('active');
    $('#login-form').classList.remove('hidden'); $('#signup-form').classList.add('hidden');
    $('#auth-error').classList.add('hidden');
  };
  $('#tab-signup').onclick = () => {
    $('#tab-signup').classList.add('active'); $('#tab-login').classList.remove('active');
    $('#signup-form').classList.remove('hidden'); $('#login-form').classList.add('hidden');
    $('#auth-error').classList.add('hidden');
  };
  $('#login-form').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api('/auth/login', 'POST', { email: f.get('email'), password: f.get('password') });
      await boot();
    } catch (err) { authError(err.message); }
  };
  $$('#role-picker .role-opt').forEach(el => el.onclick = () => {
    $$('#role-picker .role-opt').forEach(x => x.classList.toggle('selected', x === el));
    $('#role-input').value = el.dataset.role;
  });
  $('#signup-form').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api('/auth/signup', 'POST', {
        name: f.get('name'), company: f.get('company'), role: f.get('role'),
        email: f.get('email'), password: f.get('password')
      });
      await boot();
    } catch (err) { authError(err.message); }
  };
  $('#logout-btn').onclick = async () => {
    await api('/auth/logout', 'POST', {});
    state.user = null;
    showAuth();
  };
}

/* ---------------- Router ---------------- */

const routes = {
  dashboard: renderDashboard,
  properties: renderProperties,
  composer: renderComposer,
  templates: renderTemplates,
  accounts: renderAccounts,
  posts: renderPosts,
  market: renderMarket,
  favorites: renderFavorites,
  insights: renderInsights,
  leads: renderLeads
};

const ROLE_ROUTES = {
  agency: ['dashboard', 'properties', 'composer', 'templates', 'accounts', 'posts', 'market', 'insights', 'leads'],
  owner: ['dashboard', 'properties', 'composer', 'templates', 'accounts', 'posts', 'market', 'insights', 'leads'],
  buyer: ['market', 'favorites', 'insights']
};

function defaultRoute() {
  return state.user && state.user.role === 'buyer' ? 'market' : 'dashboard';
}

function currentRoute() {
  const r = (location.hash || '').replace('#/', '').split('?')[0] || defaultRoute();
  const allowed = ROLE_ROUTES[state.user.role] || ROLE_ROUTES.agency;
  return routes[r] && allowed.includes(r) ? r : defaultRoute();
}

let leadsTimer = null;

async function route() {
  if (!state.user) return;
  if (leadsTimer) { clearInterval(leadsTimer); leadsTimer = null; }
  const r = currentRoute();
  $$('.sidebar-nav a').forEach(a => a.classList.toggle('active', a.dataset.route === r));
  $('#main').innerHTML = '<div class="empty">Loading…</div>';
  try { await routes[r](); } catch (err) { $('#main').innerHTML = `<div class="empty">⚠️ ${esc(err.message)}</div>`; }
}

window.addEventListener('hashchange', route);

/* ---------------- Dashboard ---------------- */

async function renderDashboard() {
  const d = await api('/dashboard');
  state.dashboard = d;
  const rows = d.recentPosts.map(p => `
    <tr>
      <td>${esc(p.property_title || '(deleted property)')}</td>
      <td><code>${esc(p.template_id)}</code></td>
      <td><span class="status-pill st-${esc(p.status)}">${esc(p.status)}</span></td>
      <td>${esc((p.created_at || '').slice(0, 16))}</td>
    </tr>`).join('');
  $('#main').innerHTML = `
    <div class="page-head">
      <div><h1>Dashboard</h1><p>Welcome back, ${esc(state.user.name.split(' ')[0])} 👋</p></div>
      <a class="btn btn-primary" href="#/composer">🚀 New post</a>
    </div>
    <div class="stat-grid">
      <div class="stat"><div class="ico">🏠</div><div class="num">${d.properties}</div><div class="lbl">Properties</div></div>
      <div class="stat"><div class="ico">🟢</div><div class="num">${d.activeListings}</div><div class="lbl">Active listings</div></div>
      <div class="stat"><div class="ico">🔗</div><div class="num">${d.accounts}</div><div class="lbl">Connected accounts</div></div>
      <div class="stat"><div class="ico">📣</div><div class="num">${d.published}</div><div class="lbl">Posts published</div></div>
      <div class="stat"><div class="ico">🕓</div><div class="num">${d.scheduled}</div><div class="lbl">Scheduled</div></div>
      <div class="stat"><div class="ico">📈</div><div class="num">${d.targetsPosted}</div><div class="lbl">Platform publishes</div></div>
    </div>
    <h2 style="font-size:17px;margin-bottom:12px">Recent activity</h2>
    ${d.recentPosts.length ? `
      <table class="table">
        <thead><tr><th>Property</th><th>Template</th><th>Status</th><th>Created</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>` : `
      <div class="empty"><div class="big">📣</div>No posts yet.<br><a href="#/composer">Compose your first post</a> — it goes to every platform at once.</div>`}
  `;
}

/* ---------------- Properties ---------------- */

async function renderProperties() {
  state.properties = await api('/properties');
  const cards = state.properties.map(p => `
    <div class="prop-card">
      <img src="${esc(p.image_url) || 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800&q=60'}" alt="" loading="lazy">
      <div class="prop-body">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="prop-price">${money(p.price)}</span>
          <span class="badge ${STATUS_BADGE[p.status] || 'badge-sale'}">${esc(p.status)}</span>
        </div>
        <div class="prop-title">${esc(p.title)}</div>
        <div class="prop-addr">${esc(p.address)}, ${esc(p.city)}, ${esc(p.state)} ${esc(p.zip)}</div>
        <div class="prop-meta">
          <span>🛏 ${p.beds}</span><span>🛁 ${p.baths}</span><span>📐 ${Number(p.sqft).toLocaleString()} sqft</span><span>${esc(p.type)}</span>
        </div>
        <div class="prop-actions">
          <a class="btn btn-primary btn-sm" href="#/composer?property=${p.id}">🚀 Post</a>
          <button class="btn btn-sm" data-edit="${p.id}">Edit</button>
          <button class="btn btn-danger btn-sm" data-del="${p.id}">Delete</button>
        </div>
      </div>
    </div>`).join('');

  $('#main').innerHTML = `
    <div class="page-head">
      <div><h1>Properties</h1><p>Your listing inventory — post any of them in one click.</p></div>
      <button id="add-prop" class="btn btn-primary">＋ Add property</button>
    </div>
    ${state.properties.length ? `<div class="prop-grid">${cards}</div>`
      : '<div class="empty"><div class="big">🏠</div>No properties yet. Add your first listing!</div>'}
  `;

  $('#add-prop').onclick = () => propertyModal();
  $$('[data-edit]').forEach(b => b.onclick = () => propertyModal(state.properties.find(p => p.id == b.dataset.edit)));
  $$('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this property?')) return;
    await api('/properties/' + b.dataset.del, 'DELETE');
    toast('Property deleted', 'ok');
    renderProperties();
  });
}

function propertyModal(p = null) {
  const v = f => esc(p ? p[f] : '');
  openModal(`
    <h2>${p ? 'Edit property' : 'Add property'}</h2>
    <form id="prop-form">
      <label>Listing title <input name="title" required value="${v('title')}" placeholder="Stunning Modern Farmhouse"></label>
      <label>Street address <input name="address" required value="${v('address')}" placeholder="412 Willow Creek Lane"></label>
      <div class="form-row-3">
        <label>City <input name="city" required value="${v('city')}"></label>
        <label>State <input name="state" required value="${v('state')}" maxlength="2" placeholder="TX"></label>
        <label>ZIP <input name="zip" value="${v('zip')}"></label>
      </div>
      <div class="form-row">
        <label>Price ($) <input name="price" type="number" min="0" required value="${p ? p.price : ''}"></label>
        <label>Square feet <input name="sqft" type="number" min="0" value="${p ? p.sqft : ''}"></label>
      </div>
      <div class="form-row">
        <label>Beds <input name="beds" type="number" min="0" value="${p ? p.beds : ''}"></label>
        <label>Baths <input name="baths" type="number" min="0" step="0.5" value="${p ? p.baths : ''}"></label>
      </div>
      <div class="form-row">
        <label>Type
          <select name="type">${['House', 'Condo', 'Townhome', 'Land', 'Multi-family'].map(t =>
            `<option ${p && p.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
        </label>
        <label>Status
          <select name="status">${['For Sale', 'Open House', 'Pending', 'Sold'].map(s =>
            `<option ${p && p.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </label>
      </div>
      <label>Photo URL <input name="image_url" value="${v('image_url')}" placeholder="https://…/photo.jpg"></label>
      <label>Open house (date &amp; time, optional) <input name="open_house" value="${v('open_house')}" placeholder="Sat June 14, 1-4 PM"></label>
      <label>Description <textarea name="description" placeholder="What makes this home special?">${v('description')}</textarea></label>
      <label>Key features (comma separated) <input name="features" value="${v('features')}" placeholder="Pool, Chef's kitchen, 3-car garage"></label>
      <div class="modal-actions">
        <button type="button" class="btn" id="modal-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${p ? 'Save changes' : 'Add property'}</button>
      </div>
    </form>
  `);
  $('#modal-cancel').onclick = closeModal;
  $('#prop-form').onsubmit = async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target).entries());
    try {
      if (p) await api('/properties/' + p.id, 'PUT', body);
      else await api('/properties', 'POST', body);
      closeModal();
      toast(p ? 'Property updated' : 'Property added', 'ok');
      renderProperties();
    } catch (err) { toast(err.message, 'err'); }
  };
}

/* ---------------- Templates gallery ---------------- */

async function renderTemplates() {
  const [templates, properties] = await Promise.all([api('/templates'), api('/properties')]);
  state.templates = templates;
  state.properties = properties;
  const sample = properties[0] || {
    title: 'Stunning Modern Farmhouse', address: '412 Willow Creek Lane', city: 'Austin', state: 'TX',
    zip: '78704', price: 875000, beds: 4, baths: 3, sqft: 2850,
    image_url: 'https://images.unsplash.com/photo-1564013799919-ab600027ffc6?w=1200&q=80',
    open_house: 'Sat June 14, 1-4 PM'
  };
  $('#main').innerHTML = `
    <div class="page-head">
      <div><h1>Listing Templates</h1><p>Six ready-made looks. Each generates platform-tailored captions automatically${properties.length ? ' — previewing with “' + esc(sample.title) + '”' : ''}.</p></div>
    </div>
    <div class="tpl-grid">
      ${templates.map(t => `
        <div class="tpl-item" data-tpl="${t.id}">
          ${listingCard(sample, t)}
          <div class="tpl-name">${esc(t.name)}</div>
          <p class="tpl-desc">${esc(t.description)}</p>
        </div>`).join('')}
    </div>`;
  $$('[data-tpl]').forEach(el => el.onclick = () => {
    location.hash = `#/composer?template=${el.dataset.tpl}`;
  });
}

/* ---------------- Social accounts ---------------- */

async function renderAccounts() {
  state.accounts = await api('/accounts');
  const connected = Object.fromEntries(state.accounts.map(a => [a.platform, a]));
  $('#main').innerHTML = `
    <div class="page-head">
      <div><h1>Social Accounts</h1><p>Connect once — every post can hit all platforms simultaneously.</p></div>
    </div>
    <div class="acct-grid">
      ${Object.entries(PLATFORM_META).map(([key, m]) => {
        const a = connected[key];
        return `
        <div class="acct-card">
          <div class="acct-head">
            <div class="acct-ico" style="background:${m.color}">${m.ico}</div>
            <div>
              <div class="acct-name">${m.name}</div>
              <div class="acct-handle">${a ? '@' + esc(a.handle) : 'Not connected'}</div>
            </div>
          </div>
          ${a ? `
            <p style="margin-bottom:12px"><span class="status-pill st-connected">connected</span>
            <span class="status-pill ${a.mode === 'live' ? 'st-connected' : 'st-pending'}" title="Live mode posts via the real API; demo mode simulates it">${a.mode} mode</span></p>
            <button class="btn btn-danger btn-sm" data-disconnect="${a.id}">Disconnect</button>`
          : `<button class="btn btn-primary btn-sm" data-connect="${key}">Connect ${m.name}</button>`}
        </div>`;
      }).join('')}
    </div>
    <div class="card" style="margin-top:22px">
      <strong>About live mode:</strong>
      <p style="color:var(--muted);font-size:14px;margin-top:6px">
        Platforms run in <b>demo mode</b> (simulated publishing) until API credentials are set on the server
        — see the README for the environment variables (<code>FB_PAGE_TOKEN</code>, <code>IG_ACCESS_TOKEN</code>,
        <code>TWITTER_BEARER_TOKEN</code>, <code>LINKEDIN_ACCESS_TOKEN</code>). The full posting pipeline,
        scheduling and history work identically in both modes.
      </p>
    </div>`;

  $$('[data-connect]').forEach(b => b.onclick = () => {
    const platform = b.dataset.connect;
    const m = PLATFORM_META[platform];
    openModal(`
      <h2>Connect ${m.name}</h2>
      <form id="connect-form">
        <label>${m.name} handle / page name <input name="handle" required placeholder="yourbrokerage"></label>
        <div class="modal-actions">
          <button type="button" class="btn" id="modal-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Connect</button>
        </div>
      </form>`);
    $('#modal-cancel').onclick = closeModal;
    $('#connect-form').onsubmit = async e => {
      e.preventDefault();
      try {
        await api('/accounts/connect', 'POST', { platform, handle: new FormData(e.target).get('handle') });
        closeModal();
        toast(`${m.name} connected`, 'ok');
        renderAccounts();
      } catch (err) { toast(err.message, 'err'); }
    };
  });
  $$('[data-disconnect]').forEach(b => b.onclick = async () => {
    await api('/accounts/' + b.dataset.disconnect, 'DELETE');
    toast('Account disconnected', 'ok');
    renderAccounts();
  });
}

/* ---------------- Composer ---------------- */

async function renderComposer() {
  const [properties, templates, accounts] = await Promise.all([
    api('/properties'), api('/templates'), api('/accounts')
  ]);
  state.properties = properties;
  state.templates = templates;
  state.accounts = accounts;

  const params = new URLSearchParams((location.hash.split('?')[1] || ''));
  const c = state.composer;
  if (params.get('property')) c.propertyId = Number(params.get('property'));
  if (params.get('template')) c.templateId = params.get('template');
  if (!c.propertyId && properties[0]) c.propertyId = properties[0].id;
  if (!c.templateId && templates[0]) c.templateId = templates[0].id;
  if (c.platforms.size === 0) accounts.forEach(a => c.platforms.add(a.platform));

  if (!properties.length) {
    $('#main').innerHTML = `<div class="page-head"><h1>Post Composer</h1></div>
      <div class="empty"><div class="big">🏠</div>Add a property first, then come back to post it everywhere.<br><br>
      <a class="btn btn-primary" href="#/properties">Go to properties</a></div>`;
    return;
  }

  $('#main').innerHTML = `
    <div class="page-head">
      <div><h1>Post Composer</h1><p>Pick a listing &amp; template — we generate per-platform captions and publish to every network at the same time.</p></div>
    </div>
    <div class="composer-grid">
      <div>
        <div class="step">
          <h3><span class="n">1</span> Choose a property</h3>
          <div class="pick-row" id="prop-picks">
            ${properties.map(p => `
              <div class="pick ${p.id === c.propertyId ? 'selected' : ''}" data-prop="${p.id}">
                🏠 ${esc(p.title)} <small>${money(p.price)}</small>
              </div>`).join('')}
          </div>
        </div>
        <div class="step">
          <h3><span class="n">2</span> Choose a template</h3>
          <div class="pick-row" id="tpl-picks">
            ${templates.map(t => `
              <div class="pick ${t.id === c.templateId ? 'selected' : ''}" data-tplpick="${t.id}">
                <span style="width:10px;height:10px;border-radius:3px;background:${t.accent};display:inline-block"></span>
                ${esc(t.name)}
              </div>`).join('')}
          </div>
        </div>
        <div class="step">
          <h3><span class="n">3</span> Captions (auto-generated, editable per platform)</h3>
          <div class="caption-tabs" id="caption-tabs"></div>
          <div class="caption-box">
            <textarea id="caption-text"></textarea>
            <div class="char-count" id="char-count"></div>
          </div>
        </div>
        <div class="step">
          <h3><span class="n">4</span> Platforms &amp; timing</h3>
          <div class="pick-row" id="platform-picks" style="margin-bottom:16px">
            ${Object.entries(PLATFORM_META).map(([key, m]) => {
              const acct = accounts.find(a => a.platform === key);
              const dis = !acct;
              return `
              <div class="pick ${dis ? '' : c.platforms.has(key) ? 'selected' : ''}"
                   data-platform="${key}" ${dis ? 'style="opacity:.45;cursor:not-allowed"' : ''}>
                <span class="acct-ico" style="width:24px;height:24px;font-size:12px;border-radius:6px;background:${m.color}">${m.ico}</span>
                ${m.name}
                ${dis ? '<small>not connected</small>' : `<span class="mode-tag ${acct.mode}">${acct.mode}</span>`}
              </div>`;
            }).join('')}
          </div>
          <div class="schedule-row">
            <label><input type="radio" name="when" value="now" ${c.when === 'now' ? 'checked' : ''}> Post now</label>
            <label><input type="radio" name="when" value="later" ${c.when === 'later' ? 'checked' : ''}> Schedule for</label>
            <input type="datetime-local" id="schedule-at" value="${esc(c.scheduleAt)}" ${c.when === 'now' ? 'disabled' : ''}>
          </div>
        </div>
        <button id="publish-btn" class="btn btn-primary" style="font-size:16px;padding:13px 26px">
          🚀 ${c.when === 'later' ? 'Schedule post' : 'Publish to all selected platforms'}
        </button>
      </div>
      <div>
        <div class="step" style="position:sticky;top:20px">
          <h3>👁 Card preview</h3>
          <div id="card-preview"></div>
        </div>
      </div>
    </div>`;

  wireComposer();
  await regenCaptions();
}

function composerSelections() {
  const c = state.composer;
  return {
    property: state.properties.find(p => p.id === c.propertyId),
    template: state.templates.find(t => t.id === c.templateId)
  };
}

async function regenCaptions() {
  const c = state.composer;
  const { property, template } = composerSelections();
  if (!property || !template) return;
  $('#card-preview').innerHTML = listingCard(property, template);
  try {
    const { captions } = await api('/templates/preview', 'POST', {
      property_id: property.id, template_id: template.id
    });
    c.captions = captions;
    renderCaptionTabs();
  } catch (err) { toast(err.message, 'err'); }
}

function renderCaptionTabs() {
  const c = state.composer;
  if (!c.captions[c.tab]) c.tab = Object.keys(c.captions)[0];
  $('#caption-tabs').innerHTML = Object.keys(c.captions).map(p => `
    <button class="caption-tab ${p === c.tab ? 'active' : ''}" data-ctab="${p}">${PLATFORM_META[p].name}</button>
  `).join('');
  $$('[data-ctab]').forEach(b => b.onclick = () => { c.tab = b.dataset.ctab; renderCaptionTabs(); });
  const ta = $('#caption-text');
  ta.value = c.captions[c.tab] || '';
  updateCharCount();
  ta.oninput = () => { c.captions[c.tab] = ta.value; updateCharCount(); };
}

function updateCharCount() {
  const c = state.composer;
  const limit = PLATFORM_META[c.tab].limit;
  const len = ($('#caption-text').value || '').length;
  const el = $('#char-count');
  el.textContent = `${len.toLocaleString()} / ${limit.toLocaleString()} characters`;
  el.classList.toggle('over', len > limit);
}

function wireComposer() {
  const c = state.composer;
  $$('[data-prop]').forEach(el => el.onclick = async () => {
    c.propertyId = Number(el.dataset.prop);
    $$('[data-prop]').forEach(x => x.classList.toggle('selected', Number(x.dataset.prop) === c.propertyId));
    await regenCaptions();
  });
  $$('[data-tplpick]').forEach(el => el.onclick = async () => {
    c.templateId = el.dataset.tplpick;
    $$('[data-tplpick]').forEach(x => x.classList.toggle('selected', x.dataset.tplpick === c.templateId));
    await regenCaptions();
  });
  $$('[data-platform]').forEach(el => el.onclick = () => {
    const key = el.dataset.platform;
    if (!state.accounts.find(a => a.platform === key)) return toast('Connect this account first', 'err');
    if (c.platforms.has(key)) c.platforms.delete(key); else c.platforms.add(key);
    el.classList.toggle('selected', c.platforms.has(key));
  });
  $$('input[name="when"]').forEach(r => r.onchange = () => {
    c.when = r.value;
    $('#schedule-at').disabled = c.when === 'now';
    $('#publish-btn').innerHTML = '🚀 ' + (c.when === 'later' ? 'Schedule post' : 'Publish to all selected platforms');
  });
  $('#schedule-at').onchange = e => { c.scheduleAt = e.target.value; };

  $('#publish-btn').onclick = async () => {
    const { property, template } = composerSelections();
    const platforms = [...c.platforms].filter(p => state.accounts.find(a => a.platform === p));
    if (!platforms.length) return toast('Select at least one platform', 'err');
    if (c.when === 'later' && !c.scheduleAt) return toast('Pick a schedule time', 'err');

    const btn = $('#publish-btn');
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span> ${c.when === 'later' ? 'Scheduling…' : 'Publishing to ' + platforms.length + ' platforms…'}`;
    try {
      const post = await api('/posts', 'POST', {
        property_id: property.id,
        template_id: template.id,
        platforms,
        captions: c.captions,
        schedule_at: c.when === 'later' ? new Date(c.scheduleAt).toISOString() : null
      });
      if (post.status === 'scheduled') {
        toast(`Scheduled for ${new Date(post.scheduled_at).toLocaleString()} on ${platforms.length} platforms`, 'ok');
      } else {
        const ok = post.targets.filter(t => t.status === 'posted').length;
        toast(`Published to ${ok}/${post.targets.length} platforms simultaneously 🎉`,
          ok === post.targets.length ? 'ok' : 'err');
      }
      location.hash = '#/posts';
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false;
      btn.innerHTML = '🚀 Publish to all selected platforms';
    }
  };
}

/* ---------------- Post history ---------------- */

async function renderPosts() {
  state.posts = await api('/posts');
  const rows = state.posts.map(p => `
    <tr>
      <td>
        <strong>${esc(p.property_title || '(deleted property)')}</strong><br>
        <small style="color:var(--muted)">template: <code>${esc(p.template_id)}</code></small>
      </td>
      <td>
        ${p.targets.map(t => `
          <div class="target-line">
            <span class="acct-ico" style="width:20px;height:20px;font-size:10px;border-radius:5px;background:${PLATFORM_META[t.platform]?.color || '#64748b'}">${PLATFORM_META[t.platform]?.ico || '?'}</span>
            <span class="status-pill st-${esc(t.status)}">${esc(t.status)}</span>
            ${t.external_url ? `<a href="${esc(t.external_url)}" target="_blank" rel="noopener">view ↗</a>` : ''}
            ${t.error ? `<small style="color:var(--red)">${esc(t.error)}</small>` : ''}
          </div>`).join('')}
      </td>
      <td><span class="status-pill st-${esc(p.status)}">${esc(p.status)}</span></td>
      <td>${p.scheduled_at ? new Date(p.scheduled_at).toLocaleString() : '—'}</td>
      <td>${esc((p.created_at || '').slice(0, 16))}</td>
      <td>
        ${['failed', 'partial'].includes(p.status) ? `<button class="btn btn-sm" data-retry="${p.id}">Retry</button>` : ''}
        <button class="btn btn-danger btn-sm" data-delpost="${p.id}">Delete</button>
      </td>
    </tr>`).join('');

  $('#main').innerHTML = `
    <div class="page-head">
      <div><h1>Post History</h1><p>Every publish across every platform, including scheduled posts.</p></div>
      <a class="btn btn-primary" href="#/composer">🚀 New post</a>
    </div>
    ${state.posts.length ? `
      <table class="table">
        <thead><tr><th>Listing</th><th>Platforms</th><th>Status</th><th>Scheduled</th><th>Created</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>` : '<div class="empty"><div class="big">🕓</div>No posts yet.</div>'}
  `;

  $$('[data-retry]').forEach(b => b.onclick = async () => {
    b.disabled = true; b.textContent = 'Retrying…';
    try { await api(`/posts/${b.dataset.retry}/publish`, 'POST', {}); toast('Retry complete', 'ok'); }
    catch (err) { toast(err.message, 'err'); }
    renderPosts();
  });
  $$('[data-delpost]').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this post record?')) return;
    await api('/posts/' + b.dataset.delpost, 'DELETE');
    renderPosts();
  });
}

/* ---------------- Marketplace ---------------- */

function marketCard(p, opts = {}) {
  return `
    <div class="prop-card">
      <button class="fav-btn" data-fav="${p.id}" title="Save to favorites">${p.favorited ? '❤️' : '🤍'}</button>
      <img src="${esc(p.image_url) || 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800&q=60'}" alt="" loading="lazy">
      <div class="prop-body">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="prop-price">${money(p.price)}</span>
          ${opts.match != null ? `<span class="match-pill">${opts.match}% match</span>`
            : `<span class="badge ${STATUS_BADGE[p.status] || 'badge-sale'}">${esc(p.status)}</span>`}
        </div>
        <div class="prop-title">${esc(p.title)}</div>
        <div class="prop-addr">${esc(p.address)}, ${esc(p.city)}, ${esc(p.state)} ${esc(p.zip)}</div>
        <div class="prop-meta">
          <span>🛏 ${p.beds}</span><span>🛁 ${p.baths}</span><span>📐 ${Number(p.sqft).toLocaleString()} sqft</span>
        </div>
        <div class="lister-line">Listed by ${esc(p.lister_company || p.lister_name || '')}${p.lister_role === 'owner' ? ' (owner)' : ''}</div>
        <div class="prop-actions">
          <button class="btn btn-primary btn-sm" data-detail="${p.id}">View details</button>
        </div>
      </div>
    </div>`;
}

function wireMarketCards(container, propsById, refresh) {
  container.querySelectorAll('[data-fav]').forEach(b => b.onclick = async () => {
    const p = propsById[b.dataset.fav];
    try {
      if (p.favorited) { await api('/favorites/' + p.id, 'DELETE'); p.favorited = 0; }
      else { await api('/favorites/' + p.id, 'POST', {}); p.favorited = 1; toast('Saved to favorites ❤️', 'ok'); }
      b.textContent = p.favorited ? '❤️' : '🤍';
      if (refresh) refresh();
    } catch (err) { toast(err.message, 'err'); }
  });
  container.querySelectorAll('[data-detail]').forEach(b => b.onclick = () =>
    propertyDetailModal(propsById[b.dataset.detail]));
}

async function renderMarket(filters = {}) {
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== '' && v != null));
  const listings = await api('/market' + (qs.toString() ? '?' + qs : ''));
  const byId = Object.fromEntries(listings.map(p => [p.id, p]));

  $('#main').innerHTML = `
    <div class="page-head">
      <div><h1>Marketplace</h1><p>Every active listing from agencies and owners. Your activity here powers your personal recommendations.</p></div>
    </div>
    <form class="market-filters" id="market-filters">
      <input name="q" placeholder="🔍 Search city, address, title…" value="${esc(filters.q || '')}">
      <input name="min_price" type="number" placeholder="Min $" value="${esc(filters.min_price || '')}" style="width:110px">
      <input name="max_price" type="number" placeholder="Max $" value="${esc(filters.max_price || '')}" style="width:110px">
      <select name="beds" style="width:110px">
        <option value="">Any beds</option>
        ${[1,2,3,4,5].map(n => `<option value="${n}" ${filters.beds == n ? 'selected' : ''}>${n}+ beds</option>`).join('')}
      </select>
      <select name="type" style="width:130px">
        <option value="">Any type</option>
        ${['House','Condo','Townhome','Land','Multi-family'].map(t =>
          `<option ${filters.type === t ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
      <button class="btn btn-primary" type="submit">Search</button>
    </form>
    ${listings.length ? `<div class="prop-grid" id="market-grid">${listings.map(p => marketCard(p)).join('')}</div>`
      : '<div class="empty"><div class="big">🛒</div>No listings match your search.</div>'}
  `;

  $('#market-filters').onsubmit = e => {
    e.preventDefault();
    renderMarket(Object.fromEntries(new FormData(e.target).entries()));
  };
  const grid = $('#market-grid');
  if (grid) wireMarketCards(grid, byId);
}

function propertyDetailModal(p) {
  // Real-time intent signals: record the view now, and dwell time on close.
  api('/events', 'POST', { type: 'view_property', property_id: p.id }).catch(() => {});
  const openedAt = Date.now();
  let dwellSent = false;
  const sendDwell = () => {
    if (dwellSent) return;
    dwellSent = true;
    const seconds = Math.round((Date.now() - openedAt) / 1000);
    if (seconds >= 2) api('/events', 'POST', { type: 'dwell', property_id: p.id, metadata: { seconds } }).catch(() => {});
  };

  openModal(`
    <img src="${esc(p.image_url)}" alt="" style="width:100%;height:260px;object-fit:cover;border-radius:10px;margin-bottom:14px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
      <h2 style="margin:0">${esc(p.title)}</h2>
      <span class="prop-price">${money(p.price)}</span>
    </div>
    <p class="prop-addr" style="margin:4px 0 10px">${esc(p.address)}, ${esc(p.city)}, ${esc(p.state)} ${esc(p.zip)}</p>
    <div class="prop-meta" style="margin-bottom:12px">
      <span>🛏 ${p.beds} beds</span><span>🛁 ${p.baths} baths</span>
      <span>📐 ${Number(p.sqft).toLocaleString()} sqft</span><span>${esc(p.type)}</span>
    </div>
    ${p.open_house ? `<p style="color:var(--green);font-weight:700;margin-bottom:10px">📅 Open house: ${esc(p.open_house)}</p>` : ''}
    <p style="font-size:14px;line-height:1.6;margin-bottom:12px">${esc(p.description)}</p>
    ${p.features ? `<p style="font-size:13px;color:var(--muted);margin-bottom:14px"><b>Features:</b> ${esc(p.features)}</p>` : ''}
    <p class="lister-line" style="margin-bottom:16px">Listed by <b>${esc(p.lister_company || p.lister_name || '')}</b></p>
    <form id="inquiry-form">
      <label>Send an inquiry
        <textarea name="message" placeholder="Hi! I'm interested in this property. Is it still available?" required></textarea>
      </label>
      <div class="modal-actions">
        <button type="button" class="btn" id="modal-close-btn">Close</button>
        <button type="submit" class="btn btn-primary">📨 Send inquiry</button>
      </div>
    </form>
  `);
  const finish = () => { sendDwell(); closeModal(); };
  $('#modal-close-btn').onclick = finish;
  $('.modal-backdrop').addEventListener('click', e => {
    if (e.target.classList.contains('modal-backdrop')) sendDwell();
  });
  $('#inquiry-form').onsubmit = async e => {
    e.preventDefault();
    try {
      await api(`/market/${p.id}/inquire`, 'POST', { message: new FormData(e.target).get('message') });
      toast('Inquiry sent! The lister will get back to you.', 'ok');
      finish();
    } catch (err) { toast(err.message, 'err'); }
  };
}

/* ---------------- Favorites ---------------- */

async function renderFavorites() {
  const favs = await api('/favorites');
  const byId = Object.fromEntries(favs.map(p => [p.id, p]));
  $('#main').innerHTML = `
    <div class="page-head">
      <div><h1>Favorites</h1><p>Properties you've saved.</p></div>
      <a class="btn btn-primary" href="#/market">🛒 Browse marketplace</a>
    </div>
    ${favs.length ? `<div class="prop-grid" id="fav-grid">${favs.map(p => marketCard(p)).join('')}</div>`
      : '<div class="empty"><div class="big">❤️</div>Nothing saved yet — tap the heart on any listing.</div>'}
  `;
  const grid = $('#fav-grid');
  if (grid) wireMarketCards(grid, byId, renderFavorites);
}

/* ---------------- Insights (live intent profile) ---------------- */

function intentPanel(intent, title = 'Live intent profile') {
  const i = intent;
  const pred = i.predictions;
  const maxSig = Math.max(...i.signals.map(s => s.weight), 1);
  return `
    <div class="intent-grid">
      <div class="card gauge-wrap">
        <h3 style="font-size:15px">${esc(title)}</h3>
        <div class="gauge" style="background:conic-gradient(var(--brand) ${i.score * 3.6}deg, var(--line) 0deg)">
          <div class="gauge-inner">
            <span class="num temp-${i.temperature}">${i.score}</span>
            <small>INTENT SCORE</small>
          </div>
        </div>
        <p style="font-size:18px;font-weight:800" class="temp-${i.temperature}">
          ${TEMP_ICON[i.temperature]} ${i.temperature.toUpperCase()}</p>
        <p style="color:var(--muted);font-size:13px;margin-top:4px">
          Intent: <b>${esc(i.classification)}</b> · confidence ${Math.round(i.confidence * 100)}%<br>
          ${i.eventCount} signals in the last 30 days</p>
      </div>
      <div class="card">
        <h3 style="font-size:15px;margin-bottom:12px">🔮 Predictions</h3>
        <div class="pred-list">
          <div class="pred"><div class="k">Predicted budget</div>
            <div class="v">${pred.budget ? money(pred.budget.low) + ' – ' + money(pred.budget.high) : 'Gathering data…'}</div></div>
          <div class="pred"><div class="k">Preferred areas</div>
            <div class="v">${pred.preferredCities.length ? pred.preferredCities.map(esc).join(', ') : '—'}</div></div>
          <div class="pred"><div class="k">Property types</div>
            <div class="v">${pred.preferredTypes.length ? pred.preferredTypes.map(esc).join(', ') : '—'}</div></div>
          <div class="pred"><div class="k">Predicted timeframe</div><div class="v">${esc(pred.timeframe)}</div></div>
          <div class="pred"><div class="k">Conversion likelihood</div><div class="v">${pred.conversionLikelihood}%</div></div>
          <div class="pred"><div class="k">Preferred beds</div><div class="v">${pred.preferredBeds ? pred.preferredBeds + '+' : '—'}</div></div>
        </div>
        <div class="nba">💡 <b>Next best action:</b> ${esc(pred.nextBestAction)}</div>
        ${i.signals.length ? `
          <h3 style="font-size:14px;margin:16px 0 6px">Top signals driving this score</h3>
          ${i.signals.map(s => `
            <div class="signal-row">
              <span style="width:140px">${esc(SIGNAL_LABEL[s.type] || s.type)}</span>
              <span class="signal-bar-track"><span class="signal-bar" style="width:${Math.round(s.weight / maxSig * 100)}%;display:block"></span></span>
              <b>${s.weight}</b>
            </div>`).join('')}` : ''}
      </div>
    </div>`;
}

async function renderInsights() {
  const { intent, recommendations } = await api('/intent/me');
  const byId = Object.fromEntries(recommendations.map(p => [p.id, p]));
  $('#main').innerHTML = `
    <div class="page-head">
      <div><h1>My Insights</h1>
      <p><span class="live-dot"></span>Analyzed in real time from your activity — every view, search, favorite and inquiry updates it instantly.</p></div>
    </div>
    ${intentPanel(intent)}
    <h2 style="font-size:17px;margin-bottom:12px">🎯 Recommended for you</h2>
    ${recommendations.length ? `<div class="prop-grid" id="rec-grid">
        ${recommendations.map(p => marketCard(p, { match: p.match })).join('')}</div>`
      : '<div class="empty"><div class="big">🎯</div>Browse the marketplace and recommendations will appear here.</div>'}
  `;
  const grid = $('#rec-grid');
  if (grid) wireMarketCards(grid, byId);
}

/* ---------------- Live leads (agencies & owners) ---------------- */

async function renderLeads() {
  const [leads, inquiries] = await Promise.all([api('/leads'), api('/inquiries')]);

  const leadRows = leads.map(l => `
    <tr>
      <td><strong>${esc(l.user.name)}</strong><br>
        <small style="color:var(--muted)">${ROLE_META[l.user.role]?.icon || ''} ${esc(l.user.role)} · ${esc(l.user.email)}</small></td>
      <td><span class="lead-temp">${TEMP_ICON[l.temperature]}</span>
        <b class="temp-${l.temperature}">${l.score}</b> <small>${esc(l.temperature)}</small></td>
      <td>${esc(l.classification)}</td>
      <td>${l.predictions.budget ? money(l.predictions.budget.low) + '–' + money(l.predictions.budget.high) : '—'}</td>
      <td>${l.predictions.conversionLikelihood}% · ${esc(l.predictions.timeframe)}</td>
      <td><small>👁 ${l.engagement.views || 0} · ❤️ ${l.engagement.favorites || 0} · 📨 ${l.engagement.inquiries || 0}</small></td>
      <td style="max-width:240px"><small>${esc(l.predictions.nextBestAction)}</small></td>
    </tr>`).join('');

  const inqRows = inquiries.received.map(i => `
    <tr>
      <td><strong>${esc(i.buyer_name)}</strong><br><small style="color:var(--muted)">${esc(i.buyer_email)}</small></td>
      <td>${esc(i.property_title)}</td>
      <td style="max-width:320px">${esc(i.message)}</td>
      <td>${esc((i.created_at || '').slice(0, 16))}</td>
    </tr>`).join('');

  $('#main').innerHTML = `
    <div class="page-head">
      <div><h1>Live Leads</h1>
      <p><span class="live-dot"></span>Real-time intent analysis of everyone engaging with your listings. Refreshes automatically.</p></div>
    </div>
    ${leads.length ? `
      <table class="table" style="margin-bottom:26px">
        <thead><tr><th>Lead</th><th>Intent score</th><th>Intent</th><th>Predicted budget</th>
          <th>Conversion · timeframe</th><th>Engagement</th><th>Next best action</th></tr></thead>
        <tbody>${leadRows}</tbody>
      </table>`
      : '<div class="empty" style="margin-bottom:26px"><div class="big">🔥</div>No leads yet — when buyers view, save or inquire about your listings they appear here with live intent scores.</div>'}
    <h2 style="font-size:17px;margin-bottom:12px">📨 Inquiries received</h2>
    ${inquiries.received.length ? `
      <table class="table">
        <thead><tr><th>From</th><th>Property</th><th>Message</th><th>When</th></tr></thead>
        <tbody>${inqRows}</tbody>
      </table>` : '<div class="empty">No inquiries yet.</div>'}
  `;

  // Live refresh while this view is open (route() clears the timer on navigation).
  if (leadsTimer) clearInterval(leadsTimer);
  leadsTimer = setInterval(() => {
    if (currentRoute() !== 'leads') { clearInterval(leadsTimer); leadsTimer = null; return; }
    renderLeads().catch(() => {});
  }, 10000);
}

/* ---------------- Boot ---------------- */

async function boot() {
  try {
    state.user = await api('/auth/me');
    showApp();
  } catch {
    showAuth();
  }
}

wireAuth();
boot();
