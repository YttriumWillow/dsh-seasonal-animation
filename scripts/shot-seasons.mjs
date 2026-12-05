#!/usr/bin/env node
// Render every season from the real client bundle in a DSH-shaped host and save
// one screenshot per season to docs/seasons-sim/ (git-ignored; docs/seasons/ holds real DSH captures).
// Usage: node scripts/shot-seasons.mjs [--browser <path>]

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Cdp } from '../tools/cdp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const browserPath =
  opt('browser', '') ||
  [
    process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ].find((p) => p && fs.existsSync(p));
if (!browserPath) {
  console.error('No Chromium browser found. Pass --browser <path>.');
  process.exit(2);
}

const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
const bundle = fs.readFileSync(path.join(root, 'lib', 'client.js'), 'utf8');
const outDir = path.join(root, 'docs', 'seasons-sim');
fs.mkdirSync(outDir, { recursive: true });

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-shots-'));
const proc = spawn(
  browserPath,
  ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1100,480', '--disable-gpu', '--no-sandbox', 'about:blank'],
  { stdio: 'ignore' },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function endpoint() {
  const file = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 120; i++) {
    if (fs.existsSync(file)) {
      const [p, w] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
      if (p && w) return `ws://127.0.0.1:${p}${w}`;
    }
    await sleep(150);
  }
  throw new Error('no DevTools endpoint');
}

const cardHtml =
  '<div data-composer-seat style="padding:0 24px 24px">' +
  '<div data-composer-card tabindex="-1" style="position:relative;max-width:720px;margin:0 auto;border-radius:22px;background:#1a1e26;border:1px solid rgba(255,255,255,.14);padding:14px 16px 10px">' +
  '<div data-composer-input contenteditable="true" role="textbox" data-placeholder="描述你想要构建的内容，/ 调用指令，@ 文件或对话" style="min-height:44px;outline:none"></div>' +
  '<div data-composer-dock style="display:flex;gap:8px;padding-top:8px;color:#8b93a3;font-size:12px"><span>模型</span></div>' +
  '</div></div>';

// One fresh document per season: switching the season through the config API
// rebuilds the in-card overlay, and the frost needs time to grow back, so a
// single page would give every shot after the first an empty overlay.
async function renderSeason(s, season) {
  await s.send('Page.navigate', { url: 'about:blank' });
  await sleep(400);

  await s.eval(`(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    document.body.style.cssText = 'margin:0;min-height:100vh;display:flex;flex-direction:column;justify-content:flex-end;background:#0f1115;color:#e7eaf0;font:14px system-ui';
    document.body.innerHTML = ${JSON.stringify(cardHtml)};
    const ph = document.createElement('style');
    ph.textContent = '[data-composer-input]:empty::before{content:attr(data-placeholder);color:#6b7385}';
    document.head.appendChild(ph);
    window.__ModuleLoader__ = { registrations: [], load(reg) { this.registrations.push(reg); } };
    window.__slots = { items: [] };
    window.__ReactStub = (() => {
      const hooks = [];
      const states = [];
      let stateIndex = 0;
      const React = {
        createElement(type, props, ...children) { return { type, props: props || {}, children }; },
        useRef(initial) { return { current: initial }; },
        useState(initial) {
          const i = stateIndex++;
          if (states[i] === undefined) states[i] = typeof initial === 'function' ? initial() : initial;
          return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v; }];
        },
        useEffect(fn) { hooks.push(fn); },
        __resetStates() { stateIndex = 0; },
        __runEffects() {
          const cleanups = hooks.splice(0).map((fn) => fn());
          React.__cleanups = (React.__cleanups || []).concat(cleanups.filter((c) => typeof c === 'function'));
        },
      };
      return React;
    })();
    return true;
  })()`);

  await s.eval(bundle);
  await s.eval(`(() => {
    const reg = window.__ModuleLoader__.registrations[0];
    const require = (id) => {
      if (id === 'react') return window.__ReactStub;
      throw new Error('unexpected require: ' + id);
    };
    const mod = reg.factory(require);
    mod.apply({
      effect(fn) { return fn(); },
      slots: {
        inject(name, factory) {
          const created = factory();
          window.__slots.items.push({ name, ...created });
          return () => {};
        },
        register(def, component) { return { def, component }; },
      },
    }, { season: ${JSON.stringify(season)}, theme: 'auto', intensity: 1, above: 101 });
    return true;
  })()`);

  await sleep(1200);
  await s.eval(`(() => { (window.__dshSeasonalTouches || []).forEach((fx) => fx.warmup && fx.warmup(12)); return true; })()`);
  await sleep(1200);

  const file = path.join(outDir, `${season}.png`);
  await s.screenshot(file);
  const report = await s.eval(`(() => {
    const state = (window.__dshSeasonalTouches || []).map((fx) => fx.state.season);
    const canvas = document.querySelector('.st-st-card canvas');
    let overlay = null;
    if (canvas) {
      const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let painted = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 8) painted += 1;
      overlay = { painted, w: canvas.width, h: canvas.height };
    }
    return { state, overlay };
  })()`);
  console.log(`${season}  ->  ${path.relative(root, file)}  ${JSON.stringify(report)}`);
}

let cdp;
try {
  cdp = await new Cdp(await endpoint()).connect();
  const page = (await cdp.targets()).find((t) => t.type === 'page');
  const s = await cdp.attach(page.targetId);
  await s.send('Runtime.enable');
  await s.send('Page.enable');
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 480, deviceScaleFactor: 2, mobile: false });

  for (const season of SEASONS) await renderSeason(s, season);
} catch (e) {
  console.error('failed:', e.message);
  process.exitCode = 1;
} finally {
  if (cdp) cdp.close();
  proc.kill();
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {}
}