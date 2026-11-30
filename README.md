# RBC27+

Cloudflare Worker that proxies the live Retro Bowl College site at https://rbc27.pages.dev/ and injects browser-side mods from this repository.

## Important architecture

- The original game remains hosted by its existing site.
- This Worker fetches game pages and assets from the original site on demand.
- This repository stores only the Worker, loader, configuration, and mods.
- The Worker serves project files from this repository's `main` branch through GitHub's raw content endpoint.

## Local development

```powershell
npm install
npm run dev
```

## Deploy

```powershell
npm run deploy
```

## Enable or disable mods

Edit `mods.json`. Add paths relative to the repository root under the `enabled` array, for example:

```json
{
  "enabled": [
    "mods/example.js"
  ]
}
```

The browser loads enabled scripts in the listed order.
