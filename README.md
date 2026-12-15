# Multi-Stream Dashboard

One screen that shows every live stream (Twitch, YouTube, Kick, TikTok) with live viewers, followers/subscribers, likes and members.

| Folder | What it is |
| --- | --- |
| [`dashboard/`](dashboard/) | The Node.js web dashboard (server + browser UI). See its [README](dashboard/README.md) to run it. |
| [`windows-app/`](windows-app/) | Electron wrapper that packages the dashboard as a Windows installer and portable .exe. See its [README](windows-app/README.md). |

## Quick start

```
cd dashboard
npm install
npm start
```

API keys you enter in Settings are saved to a local `config.json`, which is git-ignored and never committed.
