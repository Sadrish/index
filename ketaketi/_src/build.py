#!/usr/bin/env python3
"""Static multi-page generator for the Ketaketi site.
Reads the extracted product/bundle/info/story data and emits a folder-per-page
static site: real HTML per book/toy/story/bundle, category pages, and the
usual policy pages. No client framework — plain HTML/CSS + a small
localStorage-based cart script as progressive enhancement.
"""
import json, os, re, shutil

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(SCRIPT_DIR, "data")
ASSETS_DIR = os.path.join(SCRIPT_DIR, "assets")
OUT = os.path.dirname(SCRIPT_DIR)  # the `ketaketi/` folder this script lives under
SITE_URL = "https://www.ketaketi.com"  # placeholder — update once a real domain is chosen

# Top-level output entries this script owns and regenerates. Only these are
# wiped before a rebuild — OUT is `ketaketi/`, which also contains `_src/`
# (this script) and other files a full `rmtree(OUT)` would destroy.
GENERATED_TOP_LEVEL = [
    "index.html", "books", "toys", "bundles", "box", "stories", "friends",
    "about", "terms", "privacy", "refund", "shipping", "cart",
    "css", "js", "fonts", "sitemap.xml", "robots.txt",
]

products = json.load(open(f"{DATA_DIR}/products.json"))
bundles = json.load(open(f"{DATA_DIR}/bundles.json"))
info_pages = json.load(open(f"{DATA_DIR}/info.json"))
stories = json.load(open(f"{DATA_DIR}/stories.json"))
characters = json.load(open(f"{DATA_DIR}/characters.json"))

FREE_SHIP_THRESHOLD = 3000
BOX_PRICE = 2499

CAT_LABELS = {
    'nepali-book': 'Nepali Book', 'nepali-learning': 'Nepali Learning',
    'learning-book': 'Learning Book', 'coloring': 'Coloring Book',
    'stem': 'STEM Kit', 'science': 'Science Kit', 'montessori': 'Montessori',
    'puzzle': 'Puzzle', 'action': 'Action Figure', 'vehicle': 'Vehicle', 'fun': 'Fun Toy',
    'bundle': 'Bundle',
}

BOOK_CAT_DEFS = [
    {"key": "all", "label": "All books", "bg": "#2E2A59", "dark": True,
     "intro": "Nepali story books, learning books, coloring books and alphabet books. Our Nepali titles are bilingual (English + नेपाली), and many carry a QR code for audio narration."},
    {"key": "nepali-book", "label": "Nepali story books", "bg": "#FF6B5E", "dark": True,
     "intro": "Bilingual Nepali storybooks — English and नेपाली side by side, many with QR audio narration."},
    {"key": "learning-book", "label": "Learning books", "bg": "#B79CED", "dark": False,
     "intro": "Non-fiction and habit-building books that turn curiosity about how the world works into a good bedtime read."},
    {"key": "coloring", "label": "Coloring books", "bg": "#FF90C2", "dark": False,
     "intro": "Colouring books full of Himalayan wildlife and Nepali festivals — quiet-time activities with a local flavour."},
    {"key": "nepali-learning", "label": "Alphabet & numbers", "bg": "#FFC53D", "dark": False,
     "intro": "Books that teach the Nepali alphabet and numbers alongside English, from क to ज्ञ and 1 to 100."},
]

TOY_CAT_DEFS = [
    {"key": "all", "label": "All toys", "bg": "#2E2A59", "dark": True, "title": "Toys that teach",
     "intro": "Educational toys, STEM kits, Montessori boards, puzzles and plain fun. Every toy on this shelf helps your child learn something on the way."},
    {"key": "stem", "label": "STEM kits", "bg": "#B79CED", "dark": False, "title": "STEM kits",
     "intro": "Circuits, robots and real building. Kits that show how things work, one project at a time."},
    {"key": "science", "label": "Science kits", "bg": "#6BC5F2", "dark": False, "title": "Science experiment kits",
     "intro": "Safe experiments with things from your own kitchen. Hypothesis, test, result, mess."},
    {"key": "montessori", "label": "Montessori", "bg": "#1FB6A6", "dark": True, "title": "Montessori toys",
     "intro": "Real skills, real materials. Toys that build independence and fine-motor control."},
    {"key": "puzzle", "label": "Puzzles", "bg": "#FF90C2", "dark": False, "title": "Puzzle games",
     "intro": "From chunky province pieces to 100-piece jigsaws. Patience and geography included."},
    {"key": "nepali-learning", "label": "Alphabet & numbers", "bg": "#FFC53D", "dark": False, "title": "Nepali alphabet & numbers",
     "intro": "Blocks and boards that teach क to ज्ञ and 1 to 100, with English alongside."},
    {"key": "action", "label": "Action figures", "bg": "#B79CED", "dark": False, "title": "Action figures",
     "intro": "Poseable heroes, rescue teams and companions. Pretend play that builds stories, language and empathy."},
    {"key": "vehicle", "label": "Vehicles", "bg": "#6BC5F2", "dark": False, "title": "Vehicle toys",
     "intro": "Buses, diggers and planes with parts that really move. No batteries, all imagination."},
    {"key": "fun", "label": "Fun toys", "bg": "#FF6B5E", "dark": True, "title": "Fun toys",
     "intro": "No lesson, no agenda. Just plush friends and fast cars that get loved to bits."},
]

STORY_TAG_DEFS = [
    {"key": "all", "label": "All stories", "bg": "#2E2A59", "dark": True},
    {"key": "Parent stories", "label": "Parent stories", "bg": "#FFC53D", "dark": False},
    {"key": "Play ideas", "label": "Play ideas", "bg": "#1FB6A6", "dark": True},
    {"key": "Updates", "label": "Updates", "bg": "#FF90C2", "dark": False},
]

SLUG_OVERRIDES = {
    "akshara": "nepali-alphabet-ka-to-gya",
    "numbers": "1-to-100-counting-board",
}


def slugify(text, fallback):
    s = text.lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    s = re.sub(r"-{2,}", "-", s)
    if len(s) < 3:
        s = fallback
    return s


def npr(n):
    n = int(n)
    s = str(n)
    if len(s) <= 3:
        return "Rs. " + s
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return "Rs. " + ",".join(parts) + "," + tail


def slug_for(p):
    return SLUG_OVERRIDES.get(p["id"], slugify(p["name"], p["id"]))


PRODUCT_SLUGS = {p["id"]: slug_for(p) for p in products}
BUNDLE_SLUGS = {b["id"]: slugify(b["name"], b["id"]) for b in bundles}
STORY_SLUGS = {s["id"]: slugify(s["title"], s["id"]) for s in stories}

BOOK_URL = lambda p: f"/books/{PRODUCT_SLUGS[p['id']]}/"
TOY_URL = lambda p: f"/toys/{PRODUCT_SLUGS[p['id']]}/"
PRODUCT_URL = lambda p: BOOK_URL(p) if p["type"] == "book" else TOY_URL(p)
BUNDLE_URL = lambda b: f"/bundles/{BUNDLE_SLUGS[b['id']]}/"
STORY_URL = lambda s: f"/stories/{STORY_SLUGS[s['id']]}/"
CHARACTER_URL = lambda c: f"/friends/{c['id']}/"

print(f"{len(products)} products, {len(bundles)} bundles, {len(stories)} stories, {len(characters)} characters")

# ---------------------------------------------------------------------------
# HTML fragment helpers
# ---------------------------------------------------------------------------

def esc(s):
    return (str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;"))


def crumbs(*trail):
    """trail: (label, href) tuples; pass href=None for the current (unlinked) page."""
    parts = ['<a href="/" class="hov-link">Home</a>']
    for label, href in trail:
        parts.append('<span class="crumb-sep">/</span>')
        if href:
            parts.append(f'<a href="{href}" class="hov-link">{esc(label)}</a>')
        else:
            parts.append(f'<span class="crumb-current">{esc(label)}</span>')
    return f'<nav class="crumbs" aria-label="Breadcrumb">{"".join(parts)}</nav>'


def product_card(p, prefix_pages_up="../"):
    cat_label = CAT_LABELS.get(p["cat"], "Toy")
    type_color = "#FF6B5E" if p["type"] == "book" else "#1FB6A6"
    age_label = f'{p["ageMin"]}–{p["ageMax"]}'
    price_label = npr(p["price"])
    url = PRODUCT_URL(p)
    badge_html = ""
    if p.get("badge"):
        badge_html = f'<span class="badge-tag">{esc(p["badge"])}</span>'
    if p["type"] == "book":
        thumb = f'''<div class="card-thumb" style="background:{p['bg']}">
            <span class="book-spine-wrap">
              <span class="book-spine" style="background:{p['accent']}"></span>
              <span class="book-spine-title">{esc(p['name'])}</span>
            </span>
            <span class="badge-age">{age_label}</span>
            {badge_html}
          </div>'''
    else:
        initial = p.get("initial") or p["name"].replace("The ", "")[0]
        thumb = f'''<div class="card-thumb" style="background:{p['bg']}">
            <span class="toy-blob" style="background:{p['accent']};border-radius:{p['blob']}">{esc(initial)}</span>
            <span class="badge-age">{age_label}</span>
            {badge_html}
          </div>'''
    return f'''<a class="card hov-card" href="{url}">
          {thumb}
          <div class="card-body">
            <span class="card-kicker" style="color:{type_color}">{esc(cat_label)}</span>
            <h3 class="card-title">{esc(p['name'])}</h3>
            <div class="card-foot">
              <span class="card-price">{price_label}</span>
              <button type="button" class="btn btn-sm btn-add hov-btn-sm" data-add-id="{p['id']}" onclick="event.preventDefault();event.stopPropagation();addToCart('{p['id']}')">+ Add</button>
            </div>
          </div>
        </a>'''


def bundle_card(b, linked=True):
    price_label = npr(b["price"])
    was_label = npr(b["was"])
    save_label = npr(b["was"] - b["price"])
    contents = "".join(f'<span class="bundle-item"><span class="dot"></span>{esc(c)}</span>' for c in b["contents"])
    inner = f'''<span class="save-badge">SAVE {save_label}</span>
      <h3 class="bundle-title">{esc(b['name'])}</h3>
      <div class="bundle-contents">{contents}</div>
      <div class="card-foot">
        <span class="bundle-price">{price_label} <span class="bundle-was">{was_label}</span></span>
        <button type="button" class="btn btn-sm btn-dark hov-btn-sm" data-add-id="{b['id']}" onclick="event.preventDefault();event.stopPropagation();addToCart('{b['id']}')">+ Add bundle</button>
      </div>'''
    if linked:
        return f'<a class="bundle-card hov-card" href="{BUNDLE_URL(b)}" style="background:{b["bg"]}">{inner}</a>'
    return f'<div class="bundle-card hov-card" style="background:{b["bg"]}">{inner}</div>'


def story_card(s):
    return f'''<a class="story-card hov-card" href="{STORY_URL(s)}">
        <div class="story-head" style="background:{s['accent']}"><span class="badge-tag light">{esc(s['tag'])}</span></div>
        <div class="card-body">
          <h3 class="story-title">{esc(s['title'])}</h3>
          <p class="story-excerpt">{esc(s['excerpt'])}</p>
          <div class="card-foot">
            <span class="story-date">{esc(s['date'])}</span>
            <span class="read-more">Read &rarr;</span>
          </div>
        </div>
      </a>'''


def chip_row(defs, active_key, url_for):
    chips = []
    for d in defs:
        active = d["key"] == active_key
        bg = d["bg"] if active else "#fff"
        color = "#fff" if (active and d.get("dark")) else "#2E2A59"
        shadow = "4px 4px 0 #2E2A59" if active else "2px 2px 0 #2E2A59"
        chips.append(f'<a class="chip hov-chip" href="{url_for(d["key"])}" style="background:{bg};color:{color};box-shadow:{shadow}">{esc(d["label"])}</a>')
    return f'<div class="chip-row">{"".join(chips)}</div>'


def content_blocks(blocks):
    return "".join(
        f'<div class="info-block"><h2>{esc(b["h"])}</h2><p>{esc(b["body"])}</p></div>' for b in blocks
    )


NAV_ITEMS = [
    ("/books/", "Books"), ("/toys/", "Toys"), ("/bundles/", "Bundles"),
    ("/box/", "Ketaketi Box"), ("/stories/", "Stories"), ("/friends/", "Friends"),
]

# Icons lifted from the original Claude-generated artifact's topbar.
SOCIAL_ICONS = {
    "Facebook": '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.7c0-.9.3-1.6 1.6-1.6h1.7V4.2c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.4H7.4V14h2.7v8h3.4z"/></svg>',
    "Instagram": '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" stroke="none"/></svg>',
    "TikTok": '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.6 3c.4 2.1 1.8 3.6 3.9 3.9v3.1c-1.5 0-2.8-.4-3.9-1.2v5.9c0 4-2.8 6.3-6 6.3-3 0-5.6-2.2-5.6-5.5 0-3.5 3-5.9 6.4-5.4v3.2c-1.6-.4-3.2.6-3.2 2.2 0 1.4 1.1 2.4 2.4 2.4 1.5 0 2.7-1.1 2.7-3.2V3h3.3z"/></svg>',
    "YouTube": '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22 12c0-2.2-.2-3.7-.5-4.6-.3-.8-.9-1.4-1.7-1.6C18.4 5.4 15.7 5.3 12 5.3s-6.4.1-7.8.5c-.8.2-1.4.8-1.7 1.6C2.2 8.3 2 9.8 2 12s.2 3.7.5 4.6c.3.8.9 1.4 1.7 1.6 1.4.4 4.1.5 7.8.5s6.4-.1 7.8-.5c.8-.2 1.4-.8 1.7-1.6.3-.9.5-2.4.5-4.6zM10 8.8l6 3.2-6 3.2V8.8z"/></svg>',
}


def header_html():
    nav = "".join(f'<a href="{href}" class="hov-link">{label}</a>' for href, label in NAV_ITEMS)
    social = "".join(
        f'<a href="#" title="{name}" aria-label="{name}">{svg}</a>' for name, svg in SOCIAL_ICONS.items()
    )
    return f'''<div class="topbar">
    <span>Free shipping over Rs. {FREE_SHIP_THRESHOLD:,} across Nepal &nbsp;&middot;&nbsp; Gift wrap on every order</span>
    <span class="social">{social}</span>
  </div>
  <header class="site-header">
    <input type="checkbox" id="nav-toggle" class="nav-toggle-input">
    <a href="/" class="logo"><span class="logo-mark">क</span><span class="logo-word">ketaketi</span></a>
    <label for="nav-toggle" class="nav-toggle-btn" aria-label="Toggle menu"><span></span><span></span><span></span></label>
    <a href="/cart/" class="btn btn-basket"><svg class="basket-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l-1.2 11a2 2 0 0 1-2 1.8H9.2a2 2 0 0 1-2-1.8L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg><span class="btn-basket-label">Basket</span><span class="basket-badge" id="basket-badge" hidden>0</span></a>
    <nav class="nav">{nav}</nav>
  </header>'''


def footer_html():
    return '''<footer class="site-footer">
    <div class="footer-inner">
      <div class="footer-grid">
        <div>
          <div class="footer-brand"><span class="logo-mark small">क</span><span class="logo-word">ketaketi</span></div>
          <p class="footer-blurb">Books and toys that help Nepali kids learn, in both their languages. Kathmandu, Nepal.</p>
        </div>
        <div>
          <span class="footer-h">Shop</span>
          <a href="/books/" class="hov-link-gold">Nepali books</a>
          <a href="/toys/" class="hov-link-gold">Educational toys</a>
          <a href="/bundles/" class="hov-link-gold">Story bundles</a>
          <a href="/box/" class="hov-link-gold">Ketaketi Box</a>
          <a href="/stories/" class="hov-link-gold">Stories</a>
        </div>
        <div>
          <span class="footer-h">Company</span>
          <a href="/about/" class="hov-link-gold">About us</a>
          <a href="/friends/" class="hov-link-gold">Meet the friends</a>
          <a href="/shipping/" class="hov-link-gold">Shipping policy</a>
          <a href="/refund/" class="hov-link-gold">Refund policy</a>
        </div>
        <div>
          <span class="footer-h">Legal</span>
          <a href="/terms/" class="hov-link-gold">Terms &amp; conditions</a>
          <a href="/privacy/" class="hov-link-gold">Privacy policy</a>
        </div>
      </div>
      <div class="footer-bottom">
        <span>&copy; 2026 Ketaketi Pvt. Ltd. &middot; All prices in Nepali Rupees (NPR)</span>
        <span>Made for curious kids.</span>
      </div>
    </div>
  </footer>
  <div id="toast" class="toast"></div>'''


PAGE = '''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <meta name="description" content="{description}">
  <link rel="canonical" href="{canonical}">
  <meta property="og:title" content="{og_title}">
  <meta property="og:description" content="{description}">
  <meta property="og:type" content="{og_type}">
  <meta property="og:url" content="{canonical}">
  <link rel="stylesheet" href="{root}css/fonts.css">
  <link rel="stylesheet" href="{root}css/style.css">
</head>
<body>
{header}
  <main>
{content}
  </main>
{footer}
  <script src="{root}js/cart.js" defer></script>
</body>
</html>
'''


def page(path, title, description, content, og_type="website"):
    """path like '/books/' or '/' — writes OUT + path + index.html"""
    depth = path.strip("/").count("/") + (0 if path == "/" else 1)
    root = "../" * depth if path != "/" else ""
    canonical = SITE_URL.rstrip("/") + path
    html = PAGE.format(
        title=esc(title), description=esc(description), canonical=canonical,
        og_title=esc(title), og_type=og_type, root=root,
        header=header_html(), footer=footer_html(), content=content,
    )
    dest_dir = os.path.join(OUT, path.strip("/"))
    os.makedirs(dest_dir, exist_ok=True)
    with open(os.path.join(dest_dir, "index.html"), "w") as f:
        f.write(html)
    all_urls.append(path)
    return path


all_urls = []

# ---------------------------------------------------------------------------
# Home
# ---------------------------------------------------------------------------

def build_home():
    shelf = products[:8]
    shelf_html = "".join(product_card(p) for p in shelf)
    bundles_html = "".join(bundle_card(b) for b in bundles)
    content = f'''
    <section class="hero">
      <div>
        <span class="eyebrow">किताब र खेलौना &middot; books and toys &middot; ages 0&ndash;12</span>
        <h1 class="hero-title">Play that teaches.<br>Stories that stay.</h1>
        <p class="hero-sub">Nepali storybooks with modern illustrations, bilingual reading, and toys that sneak in STEM, Montessori skills and the Nepali alphabet. Every rupee helps your child learn.</p>
        <div class="hero-actions">
          <a href="#kk-shelf" class="btn btn-primary hov-btn">Browse the shelf</a>
          <a href="/box/" class="btn btn-outline hov-btn">Monthly box</a>
        </div>
      </div>
      <div class="hero-art" aria-hidden="true">
        <span class="hero-ring"></span>
        <div class="hero-chip hero-chip-a"><span class="hero-chip-icon">क</span><span class="hero-chip-label">Nepali Alphabet Blocks</span></div>
        <div class="hero-chip hero-chip-b"><span class="hero-chip-icon" style="color:#2E2A59">य</span><span class="hero-chip-label" style="color:#2E2A59">The Yak Who Loved Momos</span></div>
        <div class="hero-chip hero-chip-c"><span class="hero-chip-icon dark">&#128300;</span><span class="hero-chip-label" style="color:#2E2A59">Kitchen Volcano Lab</span></div>
      </div>
    </section>

    <section class="value-grid">
      <div class="value-card"><span class="value-h">Bilingual books</span><span class="value-b">English + नेपाली on every page, so reading time works in both languages.</span></div>
      <div class="value-card"><span class="value-h">QR audio narration</span><span class="value-b">Scan the code inside and the story reads itself aloud in both languages.</span></div>
      <div class="value-card"><span class="value-h">Learning first</span><span class="value-b">STEM, Montessori and puzzle picks reviewed by teachers, not just toy fans.</span></div>
      <div class="value-card"><span class="value-h">Rooted in Nepal</span><span class="value-b">Stories full of festivals, wildlife and values kids see themselves in.</span></div>
    </section>

    <section id="kk-shelf" class="section">
      <div class="section-head"><h2>The shelf</h2><span class="section-sub">{len(products)} things to explore</span></div>
      <div class="grid">{shelf_html}</div>
      <div class="section-more"><a href="/books/" class="hov-link">All books &rarr;</a> &nbsp; <a href="/toys/" class="hov-link">All toys &rarr;</a></div>
    </section>

    <section class="section section-dark">
      <div class="section-inner">
        <h2 class="light">Story bundles</h2>
        <p class="section-lead light">Don't just give a book. Give the whole experience. Each bundle packs a storybook, the hero as a plush toy, a coloring book, stickers and activity cards.</p>
        <div class="grid grid-3">{bundles_html}</div>
      </div>
    </section>

    <section class="section box-teaser">
      <div>
        <span class="eyebrow eyebrow-purple">Monthly subscription</span>
        <h2>The Ketaketi Box</h2>
        <p class="section-lead">A surprise of learning at your door every month, matched to your child's age. Cancel anytime, skip any month.</p>
        <ul class="bullet-list">
          <li><span class="dot" style="background:#FFC53D"></span>2 storybooks, including one bilingual Nepali title</li>
          <li><span class="dot" style="background:#1FB6A6"></span>1 educational toy: STEM, Montessori or puzzle</li>
          <li><span class="dot" style="background:#FF90C2"></span>Activity sheets tied to the month's theme</li>
          <li><span class="dot" style="background:#6BC5F2"></span>Parent guide with tips for each item</li>
        </ul>
        <div class="hero-actions">
          <a href="/box/" class="btn btn-purple hov-btn">Subscribe for {npr(BOX_PRICE)}/month</a>
          <span class="fine-print">Free delivery included</span>
        </div>
      </div>
    </section>
    '''
    page("/", "ketaketi — Nepali children's books & toys", "Bilingual Nepali storybooks and educational toys for ages 0–12. STEM kits, Montessori toys, puzzles and stories rooted in Nepal.", content)


# ---------------------------------------------------------------------------
# Books
# ---------------------------------------------------------------------------

def build_books():
    for d in BOOK_CAT_DEFS:
        key = d["key"]
        items = [p for p in products if p["type"] == "book" and (key == "all" or p["cat"] == key)]
        url_for = lambda k: "/books/" if k == "all" else f"/books/{k}/"
        path = "/books/" if key == "all" else f"/books/{key}/"
        title = "Children's books" if key == "all" else d["label"]
        crumb = crumbs(("Books", None)) if key == "all" else crumbs(("Books", "/books/"), (d["label"], None))
        content = f'''
    {crumb}
    <h1 class="page-title">{esc(title)}</h1>
    <p class="page-lead">{esc(d["intro"])}</p>
    {chip_row(BOOK_CAT_DEFS, key, url_for)}
    <div class="grid">{"".join(product_card(p) for p in items)}</div>
    '''
        page(path, f"{title} — ketaketi", d["intro"], content)


def build_book_details():
    for p in products:
        if p["type"] != "book":
            continue
        build_product_detail(p)


# ---------------------------------------------------------------------------
# Toys
# ---------------------------------------------------------------------------

def build_toys():
    for d in TOY_CAT_DEFS:
        key = d["key"]
        items = [p for p in products if p["type"] == "toy" and (key == "all" or p["cat"] == key)]
        url_for = lambda k: "/toys/" if k == "all" else f"/toys/{k}/"
        path = "/toys/" if key == "all" else f"/toys/{key}/"
        crumb = crumbs(("Toys", None)) if key == "all" else crumbs(("Toys", "/toys/"), (d["label"], None))
        content = f'''
    {crumb}
    <h1 class="page-title">{esc(d["title"])}</h1>
    <p class="page-lead">{esc(d["intro"])}</p>
    {chip_row(TOY_CAT_DEFS, key, url_for)}
    <div class="grid">{"".join(product_card(p) for p in items)}</div>
    '''
        page(path, f"{d['title']} — ketaketi", d["intro"], content)


def build_toy_details():
    for p in products:
        if p["type"] != "toy":
            continue
        build_product_detail(p)


def build_product_detail(p):
    url = PRODUCT_URL(p)
    cat_label = CAT_LABELS.get(p["cat"], "Toy")
    age_label = f'{p["ageMin"]}–{p["ageMax"]}'
    price_label = npr(p["price"])
    badge_html = f'<span class="badge-pill dark">{esc(p["badge"])}</span>' if p.get("badge") else ""
    if p["type"] == "book":
        media = f'''<span class="detail-book-wrap">
            <span class="detail-book-spine" style="background:{p['accent']}"></span>
            <span class="detail-book-title">{esc(p['name'])}</span>
          </span>'''
    else:
        initial = p.get("initial") or p["name"].replace("The ", "")[0]
        media = f'<span class="detail-toy-blob" style="background:{p["accent"]};border-radius:{p["blob"]}">{esc(initial)}</span>'
    bullets = "".join(f'<div class="bullet-row"><span class="dot" style="background:{p["accent"]}"></span><span>{esc(b)}</span></div>' for b in p["bullets"])

    related = [x for x in products if x["id"] != p["id"] and x["ageMin"] <= p["ageMax"] and x["ageMax"] >= p["ageMin"]][:3]
    related_html = "".join(
        f'''<a class="mini-card hov-card" href="{PRODUCT_URL(r)}">
          <div class="mini-thumb" style="background:{r['bg']}"><span class="mini-blob" style="background:{r['accent']};border-radius:{r.get('blob','50%')}">{esc((r.get('initial') or r['name'].replace('The ','')[0]))}</span></div>
          <div class="mini-body"><span>{esc(r['name'])}</span><span>{npr(r['price'])}</span></div>
        </a>''' for r in related
    )

    back_href = "/books/" if p["type"] == "book" else "/toys/"
    content = f'''
    <a href="{back_href}" class="btn btn-back hov-btn-sm">&larr; Back to the shelf</a>
    <div class="detail-grid">
      <div class="detail-media" style="background:{p['bg']}">{media}</div>
      <div>
        <div class="badge-row">
          <span class="badge-pill">{esc(cat_label)}</span>
          <span class="badge-pill gold">Ages {age_label}</span>
          {badge_html}
        </div>
        <h1 class="page-title">{esc(p['name'])}</h1>
        <div class="detail-price">{price_label}</div>
        <p class="page-lead">{esc(p['blurb'])}</p>
        <div class="info-card">
          <span class="info-card-h">Why it earns its place</span>
          {bullets}
        </div>
        <div class="detail-actions">
          <button type="button" class="btn btn-primary hov-btn" onclick="addToCart('{p['id']}')">Add to basket</button>
        </div>
        <p class="fine-print">Free shipping over {npr(FREE_SHIP_THRESHOLD)} &middot; gift wrap included &middot; 7-day returns</p>
      </div>
    </div>
    <div class="section">
      <h2>Goes great with</h2>
      <div class="grid grid-3">{related_html}</div>
    </div>
    '''
    page(url, f"{p['name']} — ketaketi", p["blurb"][:155], content, og_type="product")


# ---------------------------------------------------------------------------
# Bundles
# ---------------------------------------------------------------------------

def build_bundles():
    content = f'''
    {crumbs(("Bundles", None))}
    <h1 class="page-title">Story bundles</h1>
    <p class="page-lead">Don't just give a book. Give the whole experience. Each bundle is built around one story, so the reading, the playing and the coloring all connect.</p>
    <div class="info-card">
      <span class="info-card-h">Every bundle includes</span>
      <div class="tag-row">
        <span class="tag" style="background:#FFC53D">Storybook</span>
        <span class="tag" style="background:#FF90C2">Plush toy of the main character</span>
        <span class="tag dark" style="background:#1FB6A6">Coloring book</span>
        <span class="tag" style="background:#6BC5F2">Stickers</span>
        <span class="tag" style="background:#B79CED">Activity cards</span>
      </div>
    </div>
    <div class="grid grid-3">{"".join(bundle_card(b) for b in bundles)}</div>
    '''
    page("/bundles/", "Story bundles — ketaketi", "Storybook + plush toy + coloring book + stickers + activity cards, bundled together and discounted.", content)

    for b in bundles:
        save_label = npr(b["was"] - b["price"])
        contents = "".join(f'<div class="bullet-row"><span class="dot" style="background:#2E2A59"></span><span>{esc(c)}</span></div>' for c in b["contents"])
        content = f'''
    <a href="/bundles/" class="btn btn-back hov-btn-sm">&larr; Back to bundles</a>
    <div class="detail-grid">
      <div class="detail-media" style="background:{b['bg']}"><span class="detail-toy-blob" style="background:#fff;border-radius:30%">&#127873;</span></div>
      <div>
        <span class="badge-pill dark">SAVE {save_label}</span>
        <h1 class="page-title">{esc(b['name'])}</h1>
        <div class="detail-price">{npr(b['price'])} <span class="bundle-was">{npr(b['was'])}</span></div>
        <div class="info-card">
          <span class="info-card-h">What's inside</span>
          {contents}
        </div>
        <div class="detail-actions">
          <button type="button" class="btn btn-primary hov-btn" onclick="addToCart('{b['id']}')">Add bundle to basket</button>
        </div>
      </div>
    </div>
    '''
        page(BUNDLE_URL(b), f"{b['name']} — ketaketi bundle", f"{b['name']}: " + ", ".join(b["contents"][:3]), content, og_type="product")


# ---------------------------------------------------------------------------
# Ketaketi Box (subscription)
# ---------------------------------------------------------------------------

def build_box():
    content = f'''
    {crumbs(("Ketaketi Box", None))}
    <div class="hero">
      <div>
        <span class="eyebrow eyebrow-purple">Monthly subscription</span>
        <h1 class="hero-title small">The Ketaketi Box</h1>
        <p class="hero-sub">A surprise of learning at your door every month, matched to your child's age. Cancel anytime, skip any month.</p>
        <ul class="bullet-list">
          <li><span class="dot" style="background:#FFC53D"></span>2 storybooks, including one bilingual Nepali title</li>
          <li><span class="dot" style="background:#1FB6A6"></span>1 educational toy: STEM, Montessori or puzzle</li>
          <li><span class="dot" style="background:#FF90C2"></span>Activity sheets tied to the month's theme</li>
          <li><span class="dot" style="background:#6BC5F2"></span>Parent guide with tips for each item</li>
        </ul>
        <div class="hero-actions">
          <button type="button" class="btn btn-purple hov-btn" onclick="addToCart('box-subscription')">Subscribe for {npr(BOX_PRICE)}/month</button>
          <span class="fine-print">Free delivery included</span>
        </div>
      </div>
      <div class="box-preview">
        <span class="box-preview-h">This month's box</span>
        <div class="box-preview-grid">
          <span>&#128214; Tihar Lights</span>
          <span>&#128214; Red Panda's Big Day</span>
          <span>&#129513; Nepal Map Puzzle</span>
          <span>&#9999;&#65039; Activity + guide</span>
        </div>
      </div>
    </div>
    '''
    page("/box/", "The Ketaketi Box — monthly subscription", f"A monthly box of Nepali storybooks and educational toys for {npr(BOX_PRICE)}/month. Cancel anytime.", content)


# ---------------------------------------------------------------------------
# Stories
# ---------------------------------------------------------------------------

def build_stories():
    for d in STORY_TAG_DEFS:
        key = d["key"]
        items = [s for s in stories if key == "all" or s["tag"] == key]
        url_for = lambda k: "/stories/" if k == "all" else f"/stories/tag/{slugify(k, k)}/"
        path = "/stories/" if key == "all" else f"/stories/tag/{slugify(key, key)}/"
        title = "Stories" if key == "all" else d["label"]
        crumb = crumbs(("Stories", None)) if key == "all" else crumbs(("Stories", "/stories/"), (d["label"], None))
        content = f'''
    {crumb}
    <h1 class="page-title">{esc(title)}</h1>
    <p class="page-lead">Parent stories, play ideas and updates from the Ketaketi shelf.</p>
    {chip_row(STORY_TAG_DEFS, key, url_for)}
    <div class="grid grid-3">{"".join(story_card(s) for s in items)}</div>
    '''
        page(path, f"{title} — ketaketi", "Parent stories, play ideas and updates from the Ketaketi shelf.", content, og_type="blog")

    for s in stories:
        blocks = content_blocks(s["blocks"])
        content = f'''
    <a href="/stories/" class="btn btn-back hov-btn-sm">&larr; All stories</a>
    <span class="badge-pill" style="background:{s['accent']}">{esc(s['tag'])}</span>
    <h1 class="page-title">{esc(s['title'])}</h1>
    <p class="fine-print byline">{esc(s['date'])} &middot; by {esc(s['author'])}</p>
    <div class="block-stack">{blocks}</div>
    '''
        page(STORY_URL(s), f"{s['title']} — ketaketi", s["excerpt"][:155], content, og_type="article")


# ---------------------------------------------------------------------------
# Friends (character mascots)
# ---------------------------------------------------------------------------

def friend_card(c):
    return f'''<a class="card hov-card friend-card" href="{CHARACTER_URL(c)}">
      <div class="card-thumb friend-thumb" style="background:{c['bg']}"><span class="friend-emoji">{c['emoji']}</span></div>
      <div class="card-body">
        <span class="card-kicker" style="color:var(--navy)">{esc(c['role'])}</span>
        <h3 class="card-title">{esc(c['name'])} <span class="friend-species">{esc(c['species'])}</span></h3>
      </div>
    </a>'''


def build_friends():
    cards = "".join(friend_card(c) for c in characters)
    content = f'''
    {crumbs(("Friends", None))}
    <h1 class="page-title">Meet the Ketaketi friends</h1>
    <p class="page-lead">Seven friends who host every story, video and Ketaketi Box — say hello, then follow their adventures on social media.</p>
    <div class="grid grid-friends">{cards}</div>
    '''
    page("/friends/", "Meet the friends — ketaketi", "Meet Bholu, Doko, Tiki, Keta, Lilo, Luna and Momo — the seven character friends behind Ketaketi.", content)

    ids = [c["id"] for c in characters]
    for i, c in enumerate(characters):
        other = [characters[(i + j) % len(characters)] for j in (1, 2, 3)]
        traits = "".join(f'<span class="tag" style="background:{c["bg"]}">{esc(t)}</span>' for t in c["traits"])
        others_html = "".join(friend_card(o) for o in other)
        content = f'''
    <a href="/friends/" class="btn btn-back hov-btn-sm">&larr; All friends</a>
    <div class="detail-grid">
      <div class="detail-media friend-detail-media" style="background:{c['bg']}"><span class="friend-emoji large">{c['emoji']}</span></div>
      <div>
        <span class="badge-pill gold">{esc(c['role'])}</span>
        <h1 class="page-title">{esc(c['name'])} <span class="friend-species">{esc(c['species'])}</span></h1>
        <p class="page-lead">{esc(c['blurb'])}</p>
        <div class="tag-row">{traits}</div>
      </div>
    </div>
    <div class="section">
      <h2>More friends</h2>
      <div class="grid grid-3">{others_html}</div>
    </div>
    '''
        page(CHARACTER_URL(c), f"{c['name']} {c['species']} — ketaketi", c["blurb"][:155], content, og_type="profile")


# ---------------------------------------------------------------------------
# Info pages
# ---------------------------------------------------------------------------

def build_info():
    for key, data in info_pages.items():
        blocks = content_blocks(data["blocks"])
        content = f'''
    <a href="/" class="btn btn-back hov-btn-sm">&larr; Back to the shop</a>
    <span class="badge-pill gold">{esc(data['kicker'])}</span>
    <h1 class="page-title">{esc(data['title'])}</h1>
    <p class="fine-print byline">{esc(data['meta'])}</p>
    <div class="block-stack">{blocks}</div>
    '''
        page(f"/{key}/", f"{data['title']} — ketaketi", data["title"], content)


# ---------------------------------------------------------------------------
# Cart (client-rendered from localStorage — nothing to index here)
# ---------------------------------------------------------------------------

def build_cart():
    content = '''
    <h1 class="page-title">Your basket</h1>
    <div id="cart-root">
      <p class="page-lead">Loading your basket&hellip;</p>
    </div>
    <template id="cart-line-template">
      <div class="cart-line">
        <span class="cart-line-icon"></span>
        <div class="cart-line-info"><div class="cart-line-name"></div><div class="cart-line-meta"></div></div>
        <div class="qty-stepper">
          <button type="button" class="qty-dec" aria-label="Decrease quantity">&minus;</button>
          <span class="qty-val"></span>
          <button type="button" class="qty-inc" aria-label="Increase quantity">+</button>
        </div>
        <span class="cart-line-total"></span>
        <button type="button" class="cart-line-remove" aria-label="Remove">&#10005;</button>
      </div>
    </template>
    '''
    page("/cart/", "Your basket — ketaketi", "Review the items in your Ketaketi basket.", content)


# ---------------------------------------------------------------------------
# Assets: css, js, sitemap, robots
# ---------------------------------------------------------------------------

def build_cart_items_json():
    items = {}
    for p in products:
        initial = p.get("initial") or p["name"].replace("The ", "")[0]
        items[p["id"]] = {
            "name": p["name"], "price": p["price"], "bg": p["bg"],
            "initial": initial if p["type"] == "toy" else "📚",
            "catLabel": CAT_LABELS.get(p["cat"], "Toy"),
            "ageLabel": f'{p["ageMin"]}–{p["ageMax"]}',
        }
    for b in bundles:
        items[b["id"]] = {
            "name": b["name"], "price": b["price"], "bg": b["bg"], "initial": "🎁",
            "catLabel": "Bundle", "ageLabel": "3–8",
        }
    items["box-subscription"] = {
        "name": "Ketaketi Box (monthly)", "price": BOX_PRICE, "bg": "#B79CED", "initial": "🎁",
        "catLabel": "Subscription", "ageLabel": "0–12",
    }
    return json.dumps(items, ensure_ascii=False)


def build_assets():
    os.makedirs(f"{OUT}/css", exist_ok=True)
    os.makedirs(f"{OUT}/js", exist_ok=True)
    shutil.copy(f"{SCRIPT_DIR}/style.css", f"{OUT}/css/style.css")
    shutil.copy(f"{ASSETS_DIR}/fonts.css", f"{OUT}/css/fonts.css")
    shutil.copytree(f"{ASSETS_DIR}/fonts", f"{OUT}/fonts", dirs_exist_ok=True)

    tmpl = open(f"{SCRIPT_DIR}/cart.js.tmpl").read()
    tmpl = tmpl.replace("__FREE_SHIP_THRESHOLD__", str(FREE_SHIP_THRESHOLD))
    tmpl = tmpl.replace("__ITEMS_JSON__", build_cart_items_json())
    with open(f"{OUT}/js/cart.js", "w") as f:
        f.write(tmpl)


def build_seo_files():
    urls = sorted(set(all_urls))
    entries = "\n".join(
        f"  <url><loc>{SITE_URL.rstrip('/')}{u}</loc></url>" for u in urls
    )
    sitemap = f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{entries}\n</urlset>\n'
    with open(f"{OUT}/sitemap.xml", "w") as f:
        f.write(sitemap)
    robots = f"User-agent: *\nAllow: /\n\nSitemap: {SITE_URL.rstrip('/')}/sitemap.xml\n"
    with open(f"{OUT}/robots.txt", "w") as f:
        f.write(robots)


if __name__ == "__main__":
    for entry in GENERATED_TOP_LEVEL:
        p = os.path.join(OUT, entry)
        if os.path.isdir(p):
            shutil.rmtree(p)
        elif os.path.exists(p):
            os.remove(p)
    os.makedirs(OUT, exist_ok=True)
    build_home()
    build_books()
    build_book_details()
    build_toys()
    build_toy_details()
    build_bundles()
    build_box()
    build_stories()
    build_friends()
    build_info()
    build_cart()
    build_assets()
    build_seo_files()
    print(f"\nGenerated {len(all_urls)} pages under {OUT}")
