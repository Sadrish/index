# Ketaketi

Nepali children's books & toys storefront. A plain, multi-page static site —
one real HTML file per URL, no client framework, no build step. Built so it's
crawlable (each product/category/story has its own indexable page) and
editable by any CMS or by hand.

```
ketaketi/
├── index.html                     Home
├── books/
│   ├── index.html                 All books
│   ├── nepali-book/ …              4 category pages
│   └── the-yak-who-loved-momos/…  10 individual book pages
├── toys/
│   ├── index.html                 All toys
│   ├── stem/ …                     8 category pages
│   └── kitchen-volcano-lab/ …     16 individual toy pages
├── bundles/                       index + 3 bundle pages
├── box/                           Ketaketi Box subscription page
├── stories/
│   ├── index.html                 All stories
│   ├── tag/…                      3 tag pages
│   └── why-we-.../                6 individual story pages
├── about/, terms/, privacy/, refund/, shipping/
├── cart/                          basket page (see below)
├── css/                           fonts.css, style.css
├── js/cart.js                     small localStorage cart (optional)
├── fonts/                         self-hosted woff2 files
├── sitemap.xml, robots.txt
└── README.md
```

Every page is server-rendered HTML with its own `<title>`, meta description,
canonical URL and Open Graph tags — no JavaScript required to read any of the
content, which is what makes it SEO-friendly and safe to hand to a CMS
(import each page's content into your CMS of choice, or just edit the HTML
directly).

## The basket

`js/cart.js` is a small, optional layer: "Add to basket" buttons write to
`localStorage` and the `/cart/` page reads from it client-side. It's a demo
(no real checkout) — every other page works identically with JavaScript on
or off. Wire up real checkout/payment whenever you're ready; nothing else
needs to change.

## Preview locally

```
cd ketaketi
python3 -m http.server 8080
# open http://localhost:8080
```

## Deploy

Static site, folder-per-page with clean URLs (`/books/`, not `/books.html`).
Works as-is on GitHub Pages, Netlify, Vercel, S3+CloudFront, or any host that
serves `index.html` for a directory.

Before going live:
- Update `SITE_URL` (currently the placeholder `https://www.ketaketi.com`)
  wherever it's used — `sitemap.xml`, `robots.txt`, and each page's canonical
  / Open Graph tags — to your real domain, then regenerate (see below).
- Swap in real product photos if you want them — the current design uses
  CSS-drawn placeholders (colored shapes + emoji), no images at all.

## Regenerating

The whole site is generated from `_src/` — edit the content there and rerun
the script rather than hand-editing generated HTML if you're adding or
changing products in bulk:

```
_src/
├── build.py             the generator (plain Python, stdlib only)
├── style.css             source for css/style.css
├── cart.js.tmpl          source for js/cart.js
├── data/
│   ├── products.json      all books & toys
│   ├── bundles.json       the 3 story bundles
│   ├── info.json          about/terms/privacy/refund/shipping copy
│   └── stories.json       blog posts
└── assets/               fonts + fonts.css (copied through as-is)
```

To add a product: add an entry to `_src/data/products.json` (same shape as
its neighbors), then:

```
python3 _src/build.py
```

This regenerates every page, `css/style.css`, `js/cart.js`, `sitemap.xml`
and `robots.txt` from scratch. It only touches the top-level entries it
owns (`index.html`, `books/`, `toys/`, `css/`, etc.) — `_src/` and
`README.md` are left alone.

If you'd rather manage content through an actual CMS, `_src/data/*.json` is
the natural place to point it at — have the CMS write to those files and
run `build.py` (e.g. in a CI step) on every save.
