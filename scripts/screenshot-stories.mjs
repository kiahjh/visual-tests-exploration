import { createReadStream } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { cpus } from 'node:os';
import { extname, join, normalize, relative, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const storybookDir = resolve(process.env.STORYBOOK_DIR ?? 'storybook-static');
const outputDir = resolve(process.env.SCREENSHOT_DIR ?? 'screenshots');
const host = process.env.STORYBOOK_HOST ?? '127.0.0.1';
const port = Number(process.env.STORYBOOK_PORT ?? 0);
function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const viewport = {
  width: positiveInteger(process.env.SCREENSHOT_WIDTH, 1024),
  height: positiveInteger(process.env.SCREENSHOT_HEIGHT, 768),
};
const defaultConcurrency = Math.min(Math.max(cpus().length - 1, 1), 4);
const concurrency = positiveInteger(process.env.SCREENSHOT_CONCURRENCY, defaultConcurrency);

const mimeTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.gif', 'image/gif'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml; charset=utf-8'],
  ['.webp', 'image/webp'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
]);

function safeJoin(root, urlPathname) {
  const decodedPath = decodeURIComponent(urlPathname);
  const relativePath = normalize(decodedPath).replace(/^[/\\]+/, '');
  const filePath = join(root, relativePath || 'index.html');

  if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) {
    return null;
  }

  return filePath;
}

async function fileExists(filePath) {
  try {
    const fileStat = await stat(filePath);
    return fileStat.isFile();
  } catch {
    return false;
  }
}

function serveStatic(root) {
  const server = createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? '/', `http://${host}`);
      let filePath = safeJoin(root, requestUrl.pathname);

      if (!filePath) {
        response.writeHead(403);
        response.end('Forbidden');
        return;
      }

      if (!(await fileExists(filePath))) {
        response.writeHead(404);
        response.end('Not found');
        return;
      }

      response.writeHead(200, {
        'Content-Type': mimeTypes.get(extname(filePath)) ?? 'application/octet-stream',
      });
      createReadStream(filePath).pipe(response);
    } catch (error) {
      response.writeHead(500);
      response.end(error instanceof Error ? error.message : 'Internal server error');
    }
  });

  return new Promise((resolveServer, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolveServer(server);
    });
  });
}

async function readStoryIndex() {
  const indexPath = join(storybookDir, 'index.json');
  let parsed;

  try {
    parsed = JSON.parse(await readFile(indexPath, 'utf8'));
  } catch (error) {
    throw new Error(
      `Could not read ${indexPath}. Run \`npm run build-storybook\` first, or use \`npm run screenshot-stories\` to build and capture.`,
      { cause: error },
    );
  }

  const entries = Object.values(parsed.entries ?? {})
    .filter((entry) => entry?.type === 'story')
    .sort((a, b) => a.id.localeCompare(b.id));

  if (entries.length === 0) {
    throw new Error(`No story entries found in ${indexPath}.`);
  }

  return entries;
}

async function waitForStoryToSettle(page) {
  await page.waitForSelector('#storybook-root', { state: 'attached' });
  await page.waitForFunction(() => document.querySelector('#storybook-root')?.childNodes.length > 0);
  await page.evaluate(async () => {
    await document.fonts?.ready;
    await Promise.all(
      Array.from(document.images, (image) => {
        if (image.complete) return undefined;
        return new Promise((resolve) => {
          image.addEventListener('load', resolve, { once: true });
          image.addEventListener('error', resolve, { once: true });
        });
      }),
    );
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

function storyFileName(storyId) {
  return `${storyId.replace(/[^a-z0-9_-]+/gi, '-')}.png`;
}

const disableAnimationsCss = `
  *, *::before, *::after {
    animation-delay: 0s !important;
    animation-duration: 0s !important;
    caret-color: transparent !important;
    transition-delay: 0s !important;
    transition-duration: 0s !important;
  }
`;

async function captureStory(page, story, baseUrl) {
  const iframePath = `/iframe.html?id=${encodeURIComponent(story.id)}&viewMode=story`;
  const url = `${baseUrl}${iframePath}`;
  const fileName = storyFileName(story.id);
  const outputPath = join(outputDir, fileName);

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: disableAnimationsCss });
    await waitForStoryToSettle(page);

    await page.locator('#storybook-root').screenshot({
      animations: 'disabled',
      caret: 'hide',
      path: outputPath,
    });

    console.log(`Captured ${story.id} -> ${outputPath}`);
    return {
      id: story.id,
      title: story.title,
      name: story.name,
      path: relative(process.cwd(), outputPath),
      iframePath,
    };
  } catch (error) {
    throw new Error(`Failed to capture ${story.id}`, { cause: error });
  }
}

async function main() {
  const stories = await readStoryIndex();
  await rm(outputDir, { recursive: true, force: true });
  await mkdir(outputDir, { recursive: true });

  const server = await serveStatic(storybookDir);
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  const baseUrl = `http://${host}:${actualPort}`;

  let browser;
  const manifest = new Array(stories.length);
  const workerCount = Math.min(concurrency, stories.length);
  let nextStoryIndex = 0;

  try {
    browser = await chromium.launch();
    const context = await browser.newContext({
      colorScheme: 'light',
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      viewport,
    });

    console.log(`Capturing ${stories.length} stories with ${workerCount} parallel workers...`);

    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        const page = await context.newPage();

        try {
          while (true) {
            const storyIndex = nextStoryIndex;
            nextStoryIndex += 1;

            if (storyIndex >= stories.length) {
              break;
            }

            manifest[storyIndex] = await captureStory(page, stories[storyIndex], baseUrl);
          }
        } finally {
          await page.close();
        }
      }),
    );

    await writeFile(join(outputDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`\nCaptured ${stories.length} stories in ${outputDir}`);
  } finally {
    await browser?.close();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
