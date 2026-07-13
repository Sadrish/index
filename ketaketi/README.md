# Ketaketi

Nepali children's books & toys storefront, unbundled from the Claude-generated
single-file export into a normal project layout.

```
ketaketi/
├── index.html      entry point + page markup
├── css/
│   ├── fonts.css    @font-face declarations (Fredoka, Nunito)
│   └── style.css    base page styles
├── js/
│   └── dc-runtime.js   the app's rendering runtime (loads React/ReactDOM from unpkg at runtime)
└── fonts/           self-hosted woff2 font files
```

## Preview locally

The app loads React/ReactDOM from a CDN at runtime, so open it through a local
server (not `file://`):

```
cd ketaketi
python3 -m http.server 8080
# then open http://localhost:8080
```

## Deploy

It's a static site — upload the `ketaketi/` folder as-is to any static host
(GitHub Pages, Netlify, Vercel, S3, etc.). No build step required.
