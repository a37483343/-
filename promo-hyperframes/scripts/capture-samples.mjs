import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'renders', 'samples');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CACHE_NODE_MODULES =
  'C:\\Users\\Anze33443\\AppData\\Local\\npm-cache\\_npx\\3771cf7c99de5a04\\node_modules';

const requireFromCache = createRequire(path.join(CACHE_NODE_MODULES, 'package.json'));
const puppeteer = requireFromCache('puppeteer-core');
const sharp = requireFromCache('sharp');

const samples = [
  { time: 1.2, name: '01-logo-entry' },
  { time: 8.8, name: '02-idea-prompt' },
  { time: 17.8, name: '03-model-generate' },
  { time: 25.8, name: '04-context' },
  { time: 34.8, name: '05-wide-network' },
  { time: 39.6, name: '06-final-lockup' },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

await fs.mkdir(OUT_DIR, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME_PATH,
  headless: 'new',
  args: ['--allow-file-access-from-files', '--disable-web-security'],
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.join(ROOT, 'index.html')).href, { waitUntil: 'load', timeout: 15_000 });
  await page.waitForFunction(() => Boolean(window.gsap && window.__timelines && window.__timelines.main), {
    timeout: 10_000,
  });

  const screenshots = [];

  for (const sample of samples) {
    await page.evaluate((time) => {
      const timeline = window.__timelines.main;
      timeline.pause();
      timeline.time(time, false);
      window.gsap.ticker.tick();
    }, sample.time);
    await sleep(120);
    const filePath = path.join(OUT_DIR, `${sample.name}.png`);
    await page.screenshot({ path: filePath });
    screenshots.push({ ...sample, filePath });
  }

  const thumbWidth = 640;
  const thumbHeight = 360;
  const labelHeight = 46;
  const contactWidth = thumbWidth * 3;
  const contactHeight = (thumbHeight + labelHeight) * 2;
  const composites = [];

  for (let index = 0; index < screenshots.length; index += 1) {
    const row = Math.floor(index / 3);
    const col = index % 3;
    const left = col * thumbWidth;
    const top = row * (thumbHeight + labelHeight);
    const thumb = await sharp(screenshots[index].filePath).resize(thumbWidth, thumbHeight).png().toBuffer();
    const labelSvg = Buffer.from(`
      <svg width="${thumbWidth}" height="${labelHeight}" xmlns="http://www.w3.org/2000/svg">
        <rect width="100%" height="100%" fill="#07110c"/>
        <text x="18" y="30" fill="#d8ffc2" font-size="22" font-family="Arial, sans-serif">
          ${screenshots[index].time.toFixed(1)}s - ${screenshots[index].name}
        </text>
      </svg>
    `);
    composites.push({ input: thumb, left, top });
    composites.push({ input: labelSvg, left, top: top + thumbHeight });
  }

  const contactPath = path.join(OUT_DIR, 'contact-sheet.png');
  await sharp({
    create: {
      width: contactWidth,
      height: contactHeight,
      channels: 4,
      background: '#050806',
    },
  })
    .composite(composites)
    .png()
    .toFile(contactPath);

  console.log(`created ${path.relative(ROOT, contactPath)}`);
} finally {
  await browser.close();
}
