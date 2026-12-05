#!/usr/bin/env node
// Offline check of lib/client.js against a simulated DSH client:
// a fake window.__ModuleLoader__, a minimal React (createElement/useRef/useState/useEffect),
// a fake ctx.slots implementation and a DSH-shaped composer DOM.
// Usage: node scripts/test-dsh-bundle.mjs [--browser <path>]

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

const bundle = fs.readFileSync(path.join(root, 'lib', 'client.js'), 'utf8');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'st-dsh-'));
const proc = spawn(browserPath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1100,700', '--disable-gpu', '--no-sandbox', 'about:blank'], { stdio: 'ignore' });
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

let failed = 0;
const log = (ok, name, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};

let cdp;
try {
  cdp = await new Cdp(await endpoint()).connect();
  const page = (await cdp.targets()).find((t) => t.type === 'page');
  const s = await cdp.attach(page.targetId);
  await s.send('Runtime.enable');
  const errors = [];
  cdp.on('Runtime.exceptionThrown', (p) => errors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception'));
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 700, deviceScaleFactor: 2, mobile: false });

  const cardHtml = (label) =>
    `<div data-composer-seat style="padding:0 24px 24px"><div data-composer-card tabindex="-1" style="position:relative;max-width:720px;margin:0 auto;border-radius:22px;background:#1a1e26;border:1px solid rgba(255,255,255,.14);padding:14px 16px 10px"><div data-composer-input contenteditable="true" role="textbox" style="min-height:44px;outline:none">${label}</div><div data-composer-dock style="display:flex;gap:8px;padding-top:8px;color:#8b93a3;font-size:12px"><span>model</span></div></div></div>`;

  await s.eval(`(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    document.body.style.cssText = 'margin:0;min-height:100vh;display:flex;flex-direction:column;justify-content:flex-end;gap:40px;background:#0f1115;color:#e7eaf0;font:14px system-ui';
    document.body.innerHTML = ${JSON.stringify(cardHtml('session composer'))};
    window.__ModuleLoader__ = { registrations: [], load(reg) { this.registrations.push(reg); } };
    window.__slots = { items: [] };
    window.__effects = [];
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
  const reg = await s.eval(`(() => {
    const r = window.__ModuleLoader__.registrations[0];
    if (!r) return null;
    const require = (id) => {
      if (id === 'react') return window.__ReactStub;
      throw new Error('unexpected require: ' + id);
    };
    const mod = r.factory(require);
    window.__mod = mod;
    return { id: r.id, inject: mod.inject, hasApply: typeof mod.apply === 'function' };
  })()`);
  log(!!reg && reg.id === 'dsh-seasonal-touches', 'bundle registers with the package name as id', JSON.stringify(reg));
  log(!!reg && Array.isArray(reg.inject) && reg.inject.includes('slots'), 'exports inject: ["slots"]', JSON.stringify(reg && reg.inject));

  const applied = await s.eval(`(() => {
    const ctx = {
      effect(fn) { const dispose = fn(); window.__effects.push(dispose); return dispose; },
      slots: {
        inject(name, factory) {
          const created = factory();
          const entry = { name, ...created };
          window.__slots.items.push(entry);
          return () => { window.__slots.items = window.__slots.items.filter((i) => i !== entry); };
        },
        register(def, component) { return { def, component }; },
      },
    };
    window.__mod.apply(ctx, { season: 'winter', theme: 'auto', intensity: 1, above: 101 });
    return { effects: window.__effects.length, slots: window.__slots.items.map((i) => ({ name: i.name, id: i.def && i.def.id, label: i.def && i.def.label })) };
  })()`);
  log(applied.effects === 2, 'apply() registers two effects (cards + settings)', `effects=${applied.effects}`);
  log(applied.slots.some((x) => x.name === 'settings.section' && x.id === 'seasonal-touches'), 'registers a settings.section page', JSON.stringify(applied.slots));

  await sleep(500);
  const first = await s.eval(`(() => ({
    mounted: (window.__dshSeasonalTouches || []).length,
    sky: document.querySelectorAll('.st-st-sky').length,
    onSeat: !!document.querySelector('[data-composer-seat] .st-st-sky'),
    zIndex: getComputedStyle(document.querySelector('.st-st-sky')).zIndex,
    frost: document.querySelectorAll('[data-composer-card] .st-st-card').length,
    state: window.__dshSeasonalTouches && window.__dshSeasonalTouches[0] ? window.__dshSeasonalTouches[0].state : null,
  }))()`);
  log(first.mounted === 1 && first.onSeat && first.frost === 1 && first.zIndex === '-1', 'sky mounts on the card parent (z-index -1) and frost inside the card', JSON.stringify({ ...first, state: undefined }));

  // A second composer appears (the "new session" hero) — the watcher must pick it up.
  await s.eval(`(() => { const d = document.createElement('div'); d.innerHTML = ${JSON.stringify(cardHtml('hero composer'))}; document.body.insertBefore(d.firstElementChild, document.body.firstElementChild); return true; })()`);
  await sleep(1800);
  const second = await s.eval(`(() => ({
    mounted: (window.__dshSeasonalTouches || []).length,
    sky: document.querySelectorAll('.st-st-sky').length,
    onBoth: document.querySelectorAll('[data-composer-seat] .st-st-sky').length,
  }))()`);
  log(second.mounted === 2 && second.onBoth === 2, 'a newly added composer is picked up too', JSON.stringify(second));

  // Settings page renders and switching season reaches the engine.
  const pageCheck = await s.eval(`(() => {
    const item = window.__slots.items.find((i) => i.name === 'settings.section');
    if (!item) return { ok: false };
    const React = window.__ReactStub;
    React.__resetStates();
    const el = item.component({});
    const out = typeof el.type === 'function' ? el.type(el.props) : el;
    React.__runEffects();
    const buttons = [];
    const walk = (node) => {
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (!node || typeof node !== 'object') return;
      if (node.type === 'button') {
        const kids = node.children || (node.props && node.props.children) || [];
        buttons.push((Array.isArray(kids) ? kids : [kids]).filter((k) => typeof k === 'string').join(''));
      }
      (node.children || []).forEach(walk);
      if (node.props && node.props.children) (Array.isArray(node.props.children) ? node.props.children : [node.props.children]).forEach(walk);
    };
    walk(out);
    return { ok: !!out, buttons };
  })()`);
  log(pageCheck.ok && pageCheck.buttons.includes('冬') && pageCheck.buttons.includes('春'), 'settings page renders the season controls', JSON.stringify(pageCheck.buttons));

  await s.eval(`(() => { window.__dshSeasonalTouchesConfig.set({ season: 'spring' }); return true; })()`);
  await sleep(300);
  const switched = await s.eval(`(() => (window.__dshSeasonalTouches || []).map((fx) => fx.state.season))()`);
  log(switched.length > 0 && switched.every((x) => x === 'spring'), 'config change reaches every mounted effect', JSON.stringify(switched));

  const outDir = path.join(root, 'docs', 'screenshots');
  fs.mkdirSync(outDir, { recursive: true });
  await s.eval('(window.__dshSeasonalTouches.forEach((fx) => fx.warmup(8)), true)');
  await sleep(300);
  const shot = path.join(outDir, 'dsh-bundle-sim.png');
  await s.screenshot(shot);
  console.log(`      screenshot -> ${path.relative(root, shot)}`);

  const cleanup = await s.eval(`(() => {
    const before = document.querySelectorAll('.st-st-sky, .st-st-card, .st-st-hide').length;
    for (const fn of window.__effects) if (typeof fn === 'function') fn();
    const after = document.querySelectorAll('.st-st-sky, .st-st-card, .st-st-hide').length;
    return { before, after, slots: window.__slots.items.length };
  })()`);
  log(cleanup.before > 0 && cleanup.after === 0, 'unmounting cleans everything up', JSON.stringify(cleanup));
  log(errors.length === 0, 'no exceptions', errors.slice(0, 2).join(' | '));
} catch (e) {
  log(false, 'script completed', e.message);
} finally {
  if (cdp) cdp.close();
  proc.kill();
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {}
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
