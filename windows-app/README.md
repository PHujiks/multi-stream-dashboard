# Multi-Stream Dashboard for Windows

## Install
1. Run `MultiStreamDashboard-Setup-1.0.1.exe`. No admin rights needed; it installs for your Windows user only.
2. Windows SmartScreen may say "Windows protected your PC" because the app isn't code-signed yet. Click **More info → Run anyway**.
3. Open **Multi-Stream Dashboard** from the desktop or Start menu.

No installer wanted? `MultiStreamDashboard-Portable-1.0.1.exe` runs straight from any folder or USB stick.

## Where your stuff is kept
- API keys and window size: `%APPDATA%\Multi-Stream Dashboard\` (menu **App → Open data folder**). Uninstalling keeps them.
- Saved channel links stay in the app between launches.

## Shortcuts
- F5 reloads the window, Ctrl + / Ctrl - zoom, F11 full screen.
- Links to Twitch/YouTube/Kick/TikTok open in your normal browser.

## Rebuilding after dashboard changes (for developers)
This folder holds the Electron shell. With Node 18+:
```
cd windows-app
npm install
set DASHBOARD_DIR=..\dashboard
npm run dist:win:onwindows     # on Windows: installer + portable via electron-builder
```
On Linux, `npm run dist:win` builds the portable .exe plus the installer from `build/installer.nsi` (needs `makensis`).
