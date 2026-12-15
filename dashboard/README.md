# Multi-Stream Dashboard

One screen that shows every live stream (Twitch, YouTube, Kick, TikTok) with live viewers,
followers/subscribers, likes and members, updating every 10 seconds.

## Run it on Windows
1. Install Node.js LTS from https://nodejs.org (one time).
2. Double-click `start-windows.bat`. The first run installs the TikTok connector, then the dashboard opens
   in your browser at http://localhost:5177. Keep the black window open while streaming.

(Mac/Linux: `npm install` then `npm start`.)

Click **Preview with demo data** to see the dashboard without any keys.

## API keys (free, entered in the app under "API keys")
| Platform | What you need | Where |
|---|---|---|
| YouTube | Data API v3 key | console.cloud.google.com → enable "YouTube Data API v3" → Credentials → Create API key |
| Twitch | Client ID + Client Secret | dev.twitch.tv/console/apps → Register application (redirect URL `http://localhost`, category "Application Integration") |
| Kick | Client ID + Client Secret (recommended) | kick.com → Settings → Developer → Create app |
| TikTok | nothing required; optional Euler Stream key | eulerstream.com (avoids rate limits) |

Keys are saved only on this computer in `config.json` (or the `DATA_DIR` folder). They are never sent anywhere except to the platform they belong to.

## What each number means, and the limits
| | Live viewers | Followers / Subs | Likes | Members |
|---|---|---|---|---|
| **Twitch** | exact (Helix API) | exact followers | N/A (Twitch has no likes) | N/A (needs the streamer's own Twitch login) |
| **YouTube** | exact concurrent viewers | subscribers, **rounded by YouTube** (e.g. 1.23M) | exact likes on the live video | N/A (channel owner login only) |
| **Kick** | exact | exact followers (from Kick's public site endpoint) | N/A (Kick has no likes) | N/A |
| **TikTok** | real time (unofficial connector) | followers when TikTok includes it | total likes, real time | N/A |

- YouTube: the live video is found from the channel's public /live page (free). If that fails it uses the
  search API (100 of your 10,000 free daily quota units). Stats refresh about every 25 seconds to stay inside the free quota.
- TikTok has no official live API. The app uses the open-source `tiktok-live-connector`, which can break when
  TikTok changes things; `npm update tiktok-live-connector` usually fixes it.
- If a channel's live stream isn't found, paste the **live video link** on the first page instead.
- **Refresh all** (or the ↻ next to a stream) skips the cache and pulls the current numbers immediately.

## For developers / packaging
- `server.js` is an ES module exporting `start({ port = 0, dataDir })` → `{ port, url, close }`.
  It only auto-listens when run directly (`node server.js`). Binds to 127.0.0.1 only.
- `lib/` has one adapter per platform; `public/` is the plain HTML/CSS/JS front end (relative URLs only).
- Env: `PORT`, `DATA_DIR`, `NO_OPEN=1` (don't open a browser).
