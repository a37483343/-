import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const source = pathToFileURL(resolve('artifacts/ui-mockups/ops-landing-workbench-b4-gradient.html')).href;

const variants = [
  {
    name: 'luxury-tech',
    path: 'artifacts/ui-mockups/ops-landing-workbench-b5-luxury-tech.png',
    css: `
      :root {
        --bg: #050705;
        --surface: rgba(9, 12, 10, .72);
        --surface-2: rgba(14, 19, 15, .80);
        --line: rgba(213, 255, 118, .18);
        --line-2: rgba(205, 255, 76, .44);
        --green: #ccff38;
        --blue: #6bb7ff;
        --cyan: #5ff0d4;
        --soft: #dce7d6;
      }
      html, body {
        background:
          radial-gradient(ellipse at 18% 22%, rgba(85, 112, 72, .34), transparent 32%),
          radial-gradient(ellipse at 68% 18%, rgba(204, 255, 56, .20), transparent 28%),
          radial-gradient(ellipse at 88% 86%, rgba(95, 240, 212, .15), transparent 34%),
          linear-gradient(135deg, #151d12 0%, #050604 39%, #05080b 70%, #111b13 100%) !important;
      }
      .screen {
        background:
          radial-gradient(ellipse at 18% 22%, rgba(204,255,56,.10), transparent 31%),
          radial-gradient(ellipse at 68% 21%, rgba(204,255,56,.23), transparent 25%),
          radial-gradient(ellipse at 85% 88%, rgba(95,240,212,.14), transparent 35%),
          linear-gradient(140deg, rgba(25, 34, 20, .98) 0%, rgba(5, 7, 5, .98) 34%, rgba(5, 8, 11, .98) 68%, rgba(15, 26, 17, .98) 100%) !important;
      }
      .screen::before {
        opacity: .34 !important;
        background-size: 42px 42px !important;
      }
      .topbar {
        background: rgba(6, 9, 7, .62) !important;
        backdrop-filter: blur(22px) saturate(140%) !important;
        box-shadow: 0 1px 0 rgba(204,255,56,.13), 0 18px 70px rgba(0,0,0,.24);
      }
      .brand-mark,
      .primary {
        box-shadow: 0 0 38px rgba(204,255,56,.26);
      }
      .hero {
        background:
          radial-gradient(ellipse at 42% 40%, rgba(204,255,56,.08), transparent 36%),
          radial-gradient(ellipse at 78% 55%, rgba(95,240,212,.065), transparent 36%) !important;
      }
      .hero::before {
        border-color: rgba(204,255,56,.28) !important;
        box-shadow: inset 0 0 80px rgba(204,255,56,.045), 0 0 90px rgba(204,255,56,.08);
      }
      .hero::after {
        width: 96px !important;
        height: 96px !important;
        box-shadow: 0 0 0 1px rgba(204,255,56,.34), 0 0 86px rgba(204,255,56,.38) !important;
      }
      .decor-line {
        opacity: .92 !important;
        height: 1px !important;
        background: linear-gradient(90deg, transparent, rgba(204,255,56,.68), rgba(95,240,212,.36), transparent) !important;
      }
      .decor-dot {
        box-shadow: 0 0 34px rgba(204,255,56,.72) !important;
      }
      .ops-console {
        border-color: rgba(204,255,56,.54) !important;
        background:
          radial-gradient(ellipse at 20% 12%, rgba(204,255,56,.12), transparent 38%),
          radial-gradient(ellipse at 90% 80%, rgba(95,240,212,.10), transparent 36%),
          linear-gradient(135deg, rgba(28, 38, 22, .88), rgba(7, 10, 8, .86) 52%, rgba(13, 19, 16, .91)) !important;
        box-shadow:
          0 40px 110px rgba(0,0,0,.48),
          0 0 0 1px rgba(204,255,56,.12) inset,
          0 0 120px rgba(204,255,56,.14),
          0 0 90px rgba(95,240,212,.08) !important;
      }
      .ops-console::before {
        background: linear-gradient(90deg, transparent, rgba(204,255,56,.72), rgba(95,240,212,.42), transparent) !important;
      }
      .ops-console::after {
        border-color: rgba(204,255,56,.22) !important;
        box-shadow: 0 0 64px rgba(204,255,56,.12);
      }
      .hero-tool {
        background:
          radial-gradient(ellipse at 13% 42%, rgba(204,255,56,.18), transparent 38%),
          linear-gradient(90deg, rgba(204,255,56,.14), rgba(8,12,8,.42) 72%) !important;
      }
      .tool-visual {
        filter: saturate(1.15) contrast(1.04);
        box-shadow: 0 0 36px rgba(204,255,56,.12);
      }
      .proof,
      .panel,
      .tool-item {
        background: rgba(7, 10, 8, .64) !important;
        border-color: rgba(215,234,205,.16) !important;
        box-shadow: 0 20px 70px rgba(0,0,0,.18);
      }
      .canvas-preview {
        background:
          radial-gradient(ellipse at 60% 40%, rgba(204,255,56,.055), transparent 36%),
          linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px),
          linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px),
          rgba(5,7,6,.78) !important;
        background-size: auto, 24px 24px, 24px 24px, auto !important;
      }
    `,
  },
  {
    name: 'apple-restraint',
    path: 'artifacts/ui-mockups/ops-landing-workbench-b5-apple-restraint.png',
    css: `
      :root {
        --bg: #111310;
        --surface: rgba(16, 18, 16, .72);
        --surface-2: rgba(20, 23, 20, .76);
        --line: rgba(232, 238, 229, .12);
        --line-2: rgba(232, 238, 229, .18);
        --green: #bfff45;
        --text: #f7f8f3;
        --muted: #a5aea1;
        --soft: #d9ded5;
      }
      html, body {
        background:
          radial-gradient(ellipse at 24% 8%, rgba(232,238,229,.07), transparent 34%),
          radial-gradient(ellipse at 76% 10%, rgba(191,255,69,.08), transparent 30%),
          linear-gradient(145deg, #171a16 0%, #0b0d0b 46%, #101113 100%) !important;
      }
      .screen {
        background:
          radial-gradient(ellipse at 24% 12%, rgba(232,238,229,.055), transparent 33%),
          radial-gradient(ellipse at 72% 18%, rgba(191,255,69,.075), transparent 28%),
          linear-gradient(145deg, rgba(22,25,22,.97) 0%, rgba(9,11,10,.97) 44%, rgba(13,14,16,.97) 100%) !important;
      }
      .screen::before {
        opacity: .10 !important;
        background-size: 64px 64px !important;
      }
      .topbar {
        background: rgba(12, 14, 12, .62) !important;
        backdrop-filter: blur(22px) saturate(115%) !important;
      }
      .topbar::after {
        opacity: .38 !important;
      }
      .brand-mark,
      .ghost,
      .primary,
      .ops-console,
      .panel,
      .proof,
      .tool-item,
      .tool-visual,
      .canvas-node,
      .handoff-note {
        border-radius: 8px !important;
      }
      .hero {
        background: linear-gradient(180deg, rgba(255,255,255,.018), transparent 44%) !important;
      }
      .hero::before {
        opacity: .28 !important;
        border-color: rgba(232,238,229,.10) !important;
        box-shadow: none !important;
      }
      .hero::after {
        opacity: .72 !important;
        width: 74px !important;
        height: 74px !important;
        box-shadow: 0 0 48px rgba(191,255,69,.16) !important;
      }
      .decor-line {
        opacity: .28 !important;
        background: linear-gradient(90deg, transparent, rgba(232,238,229,.28), transparent) !important;
      }
      .decor-dot {
        opacity: .38 !important;
        box-shadow: none !important;
      }
      .corner-code {
        opacity: .42 !important;
      }
      .hero h1 {
        color: #fbfcf7 !important;
        text-shadow: none !important;
      }
      .proof {
        background: rgba(15, 17, 15, .58) !important;
        border-color: rgba(232,238,229,.13) !important;
      }
      .ops-console {
        border-color: rgba(232,238,229,.16) !important;
        background:
          linear-gradient(180deg, rgba(255,255,255,.055), rgba(255,255,255,.015) 34%, rgba(9,10,9,.72)),
          rgba(13, 15, 13, .72) !important;
        box-shadow:
          0 34px 90px rgba(0,0,0,.30),
          0 0 0 1px rgba(255,255,255,.025) inset !important;
      }
      .ops-console::before {
        opacity: .45 !important;
        background: linear-gradient(90deg, transparent, rgba(232,238,229,.26), transparent) !important;
      }
      .ops-console::after {
        display: none !important;
      }
      .hero-tool {
        background:
          linear-gradient(90deg, rgba(191,255,69,.075), rgba(13,15,13,.48) 72%) !important;
      }
      .tool-visual {
        filter: saturate(.94) contrast(.98);
        box-shadow: none !important;
      }
      .tool-item {
        background: rgba(10, 12, 10, .48) !important;
      }
      .panel {
        background: rgba(13, 15, 13, .56) !important;
        border-color: rgba(232,238,229,.12) !important;
        box-shadow: 0 18px 54px rgba(0,0,0,.20) !important;
      }
      .canvas-preview {
        background:
          linear-gradient(rgba(255,255,255,.03) 1px, transparent 1px),
          linear-gradient(90deg, rgba(255,255,255,.025) 1px, transparent 1px),
          rgba(7,8,7,.52) !important;
        background-size: 28px 28px, 28px 28px, auto !important;
      }
      .primary {
        box-shadow: none !important;
      }
    `,
  },
];

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});

for (const variant of variants) {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  await page.goto(source);
  await page.addStyleTag({ content: variant.css });
  await page.screenshot({ path: resolve(variant.path), timeout: 90000 });
  await page.close();
}

await browser.close();
