# Post.at Enhanced Tracker

A Chrome extension (Manifest V3) that adds extra information to the parcel tracking page of
Austrian Post (`post.at/s/sendungsdetails`).

## Features

- **Delivery time estimate** based on the tracking events.
- **Route map** of the parcel's journey, drawn with [Leaflet](https://leafletjs.com/) and
  OpenStreetMap, with a choice of street, satellite or topographic style.
- **AI analysis (optional):** an AI model reads your shipment events and gives an assessment.
  Pick a provider in the popup: Gemini 2.5 Flash, Groq / Llama 3.1 or OpenRouter / Llama 4
  (these three have free tiers), or Claude Haiku or GPT-4o mini (paid). You bring your own
  API key.
- German and English UI. Each panel can be switched on or off.

## Install

### From a release (recommended)

1. Download `post-at-enhanced-tracker-vX.Y.zip` from the [Releases](../../releases) page and unzip it.
2. Open `chrome://extensions` in Chrome (or any Chromium browser).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the unzipped folder.
5. Open a tracking page on post.at. The new panels appear on the page.
6. Click the extension icon to change language, map style, AI provider and API key.

### From source

Clone this repo and load the folder with **Load unpacked**. There is no build step.

## Privacy

- Settings and API keys are stored in `chrome.storage` on your device. There is no server of ours
  and no account.
- The extension contacts `api.post.at` (tracking data), `nominatim.openstreetmap.org`
  (geocoding for the map) and, only if you enable AI analysis, the provider you chose
  (`generativelanguage.googleapis.com`, `api.groq.com`, `openrouter.ai`, `api.anthropic.com` or
  `api.openai.com`). The shipment events are sent to that provider.

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | Extension manifest |
| `content.js`, `content.css` | Runs on the tracking page: estimate, map, AI panel |
| `popup.html`, `popup.js`, `popup.css` | Settings |
| `leaflet/` | Leaflet (BSD-2-Clause) |

## Disclaimer

Unofficial project, not affiliated with or endorsed by Österreichische Post AG. Delivery
estimates and AI assessments are guesses, not promises. Use at your own risk.

## License

[MIT](LICENSE)
