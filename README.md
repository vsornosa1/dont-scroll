# ⌛ Stop scrolling browser extension

[Español](README.es.md)

A Chrome extension that counts the posts you scroll past, closes the tab when you hit your limit, and keeps you from reopening the site for a while.

Works with X, LinkedIn, Instagram, Facebook, TikTok, YouTube, Reddit and Threads. X and LinkedIn are on by default.

<img src="docs/options.png" alt="Settings: networks, minutes and post limit" width="560">

## How it works

- A small counter shows `7/15 posts` as you scroll. You choose the limit, from 1 to 50. All open tabs of the same network share one counter. On Reddit and Facebook, opening a post to read it doesn't count.
- At the limit, a popup explains why it appeared, how many posts and minutes you spent, and when you can come back. The tab closes 20 seconds later.
- Each network has its own wait (30 minutes by default), counted from when you open it. Come back sooner and the tab closes.
- Reloading, or opening a post in another tab while you are still there, does not count as reopening.
- Messages and notifications stay open, and so do individual YouTube videos.
- `Alt+S` marks a post as worth it and resets the counter; `Alt+N` marks it as not. After five of each, a small on-device classifier starts recognising similar posts.

<img src="docs/popup.png" alt="Popup: limit reached on X, 15 posts and 12 minutes, with the time you can come back" width="560">

It is a nudge, not a lock: you can always turn the extension off. It does not affect mobile apps.

## Install

1. Download this repository (Code → Download ZIP) and unzip it.
2. Open `chrome://extensions` and turn on Developer mode.
3. Click "Load unpacked" and choose the `extension` folder.
4. Read and accept the privacy notice in the tab that opens.

Needs Chrome 123 or later, or another Chromium browser of the same version.

## Privacy

No servers, no analytics, no network requests. Everything stays in your browser, and the extension does nothing until you accept its privacy notice. Details in the [privacy policy](PRIVACY.md).

## Development

There is no build step. After a change, reload the extension in `chrome://extensions` and reload the site's tab.

```bash
npm install
npx playwright install chromium
npm test
```

The tests use simulated pages, so they cannot tell you when a network changes its HTML. If a counter stops moving, fix that network's selectors in [`extension/sites.js`](extension/sites.js).

To add a network, add an entry there, add its domains to `extension/manifest.json`, and add a sample feed to `tests/e2e.test.js`.

## License

[MIT](LICENSE)
