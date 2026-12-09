# StopLight GPS

A free, account-free navigation app for drivers: clear turn-by-turn directions, a one-tap safety button, and eye-saving night themes. This is the live coded prototype for COMP 331 Group Assignment 5, built from our Figma Make export.

Group: Alyssa Dsouza, Ryan Hyun, Jack Simmons, Gabriel Wissa

## Demo links

Add these to the end of the URL. The `#` links work on every host, including the Claude artifact link; the query versions also work on Vercel.

| Link | Also works as | What it opens |
| --- | --- | --- |
| `#demo` | `?demo`, `/demo` | Demo menu with one button per flow |
| `#flow-1` | (plain URL) | Flow 1, long unfamiliar drive: starts on Home |
| `#flow-2` | `?time=17:00` | Flow 2, routine: Home shows the "It's 5:00 - Work" suggestion |
| `#flow-3` | `?flow=3` | Flow 3, safety mock test: opens a drive already in progress |

Each drive is a 60-second simulation of the real trip. Safety Mode is a mock test and never calls, texts, or contacts anyone. The chosen night theme and recent searches are saved on the phone (localStorage), with no account.

## Settings, quick places and car display

- **Quick places:** Home (green), Work (yellow) and School (red) buttons sit on the Home Screen just above the search bar (samples to start). Tap one for directions; hold it to rename, recolor or remove it. In Search, hold any result to save it as a quick place with a title (Home, Work, School, Gym or your own) and a stoplight color. After three trips to the same place, StopLight offers to add it on arrival.
- **Colors:** Dark, Light or My colors, kept on every screen and after reloads. My colors has a bright and a dark version. Settings picks Auto (follows the phone's light or dark appearance, which phones can switch at sunset; browsers can't read screen brightness), Light or Dark.
- **Settings** (gear, bottom left of the Home Screen): Colors, My colors brightness, show/hide the StopLight logo, car display mode, show/hide the Safety button, crash detection (mock), offline map downloads (Wi-Fi only, Wi-Fi and cellular, or never), and credits for the map, search and routing services.
- **Car display:** Settings > Car display mode, or add `?display=car` to the URL. A 1280 x 720 infotainment layout with everything you touch on the driver's side, large targets, the full turn banner and trip bar, and Safety at the top of the driver's panel. Typing is offered only while parked.

## Run it locally

Requires Node.js 22 and pnpm (`corepack enable` turns pnpm on).

```bash
pnpm install
pnpm dev        # http://localhost:8443, also reachable from a phone on the same Wi-Fi
pnpm build      # production build in dist/
pnpm preview    # serve the production build
```

## Deploy on Vercel

1. Push this folder to a GitHub repo.
2. On vercel.com, choose **Add New > Project** and import the repo.
3. Vercel detects Vite. Keep the defaults (build `pnpm build`, output `dist`) and click **Deploy**.

`vercel.json` makes the `/demo` path work. The build uses relative paths, so the `dist/` folder also works on any static host or sub-path.

## Install on a phone

Open the deployed link, then use **Share > Add to Home Screen** on iPhone or **Install app** on Android. It opens full screen with the StopLight icon.

## What we changed from the Figma Make export

The Make export already had working screens, real typing, the drive simulation, Safety Mode, and the night themes. Vibe coding turned it into a standalone app:

- **Runs outside Figma:** relative build paths, a real page title and StopLight icons in place of Make's defaults, and a Vercel config.
- **Installable:** web app manifest, home-screen icons, and full-screen mode.
- **Real phones and projectors:** on phones the app fills the screen and uses the phone's own status bar instead of a fake one. On laptops the phone frame scales to fit any screen height instead of stretching to full width.
- **Remembers settings:** the night theme and the last three searched places persist between visits.
- **Brief gaps closed:** Route preview shows the arrival time, Back returns to wherever you came from, the turn arrow matches the instruction (left, straight, or arrival), Enter in search picks the top result, discovery prompts show only once per visit, and Escape closes Safety Mode and sheets.
- **Font:** Roboto is bundled with the app, so it shows correctly on iPhones and offline.
- **Demo menu:** works at `#demo`, `?demo` or `/demo`, wherever the app is hosted, and switches flows without reloading.

The `.figma/` folder is kept so the project can be imported back into Figma Make.
