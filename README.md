# Visual Tests Exploration

A tiny React + TypeScript component package with Storybook, intended as a starting point for experimenting with free/open-source visual screenshot testing.

## Stack

- React 19
- Storybook 10 with the Vite framework
- TypeScript 6
- Vite 8 library build

## Scripts

```bash
npm run storybook                    # start Storybook on http://localhost:6006
npm run build-storybook              # build static Storybook output to storybook-static/
npm run screenshot-stories           # build Storybook and save story screenshots to screenshots/
npm run screenshot-stories:existing  # screenshot an already-built storybook-static/
npm run playwright:install           # install Playwright's Chromium browser
npm run typecheck                    # run TypeScript checks
npm run build                        # build package output to dist/
```

## Components

- `Button`
- `Badge`
- `Card`

## Story screenshots

The MVP screenshot script uses Playwright to serve `storybook-static/`, open each story's `iframe.html` URL, and save a PNG of `#storybook-root`.

```bash
npm run playwright:install # first time only, if Chromium is not already installed
npm run screenshot-stories
```

Images are written to `screenshots/`, along with a `manifest.json` mapping story IDs to files.

By default the script captures stories in parallel using up to 4 Playwright pages. You can tune that with environment variables:

```bash
SCREENSHOT_CONCURRENCY=8 npm run screenshot-stories
SCREENSHOT_WIDTH=1440 SCREENSHOT_HEIGHT=900 npm run screenshot-stories
```
