#!/usr/bin/env node
// Offline check of lib/client.js against a simulated DSH client:
//   - DOM + CSS shaped like the real host (composer seat / stack / card / overlay anchor,
//     with the host's real stacking rules copied from InputBar.module.css and
//     ConversationRoot.module.css), one session composer and one blank-session composer;
//   - a fake window.__ModuleLoader__ and a minimal React (createElement / useRef /
//     useState / useEffect) with a tiny DOM renderer, so slot entries really render;
//   - a fake ctx.slots and a fake contextMenus service.
// Usage: node scripts/test-bundle.mjs [--browser <path>]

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

// ---- the simulated host -------------------------------------------------
// CSS: the rules that matter for layering, copied from the host's CSS modules
// (class names are kept as-is; a real build hashes them).
const HOST_CSS = `
:root{--dsw-alias-label-primary:#e7eaf0;--dsw-alias-bg-layer-1:#1f232b;--dsw-alias-bg-layer-2:#262b35;--dsw-alias-bg-layer-3:#3a4150;
  --dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-interactive-bg-hover:rgba(255,255,255,.08);--dsw-alias-label-caption:#8b93a3;
  --dsw-alias-state-business-primary:#4c7dff;--dsw-radius-panel:28px}
html,body{margin:0;height:100%;background:#0f1115;color:var(--dsw-alias-label-primary);font:14px/24px system-ui,-apple-system,"Segoe UI",sans-serif}
.root{position:relative;display:flex;flex-direction:column;height:100%;min-width:0;background:#0f1115}
.root[data-phase='hero']{isolation:isolate}
.body{position:relative;display:flex;flex:1;flex-direction:column;min-height:0;--dsh-chat-content-width:968px;
  --dsh-composer-card-max-width:calc(var(--dsh-chat-content-width) + 32px);--dsh-composer-side-clearance:16px}
.scrollBody{display:flex;flex:1;flex-direction:column;min-height:0;margin-right:2px;overflow-y:auto;scrollbar-gutter:stable}
.filler{flex:1 0 auto;min-height:40px}
.composerStack{--dsh-composer-stack-gap:6px;display:flex;flex-direction:column;gap:var(--dsh-composer-stack-gap)}
.composerHero{align-self:center;gap:8px;padding-bottom:32px;width:min(calc(var(--dsh-composer-card-max-width) + 2 * var(--dsh-composer-side-clearance)),100%);z-index:1}
.composerSeat{display:flex;flex:none;flex-direction:column;--dsh-composer-text-max-height:336px}
.root[data-phase='active']{overflow:hidden}
.root[data-phase='active'] .composerSeat{position:sticky;bottom:0;margin-top:auto;z-index:9;will-change:transform;overflow-anchor:none;
  background:linear-gradient(180deg,color-mix(in srgb,#0f1115 0%,transparent) 0px,#0f1115 36px)}
.root[data-phase='hero'] .scrollBody{justify-content:center;overflow-y:auto}
.dockPanel{height:72px;margin:0 16px;border-radius:12px;background:#2a2f3a;display:grid;place-items:center;color:#cfd6e4}
.ibroot{display:flex;flex-direction:column;align-items:center;padding:0 var(--dsh-composer-side-clearance) 4px}
.card{box-sizing:border-box;position:relative;display:flex;flex-direction:column;gap:12px;width:100%;max-width:var(--dsh-composer-card-max-width);
  padding-top:8px;border:0;border-radius:var(--dsw-radius-panel);background:#1a1e26;box-shadow:0 0 0 1px var(--dsw-alias-border-l2),0 8px 24px rgba(0,0,0,.35);font-size:14px;line-height:24px}
.overlayAnchor{position:absolute;inset:0 0 auto;height:0}
.scroll{max-height:var(--dsh-composer-text-max-height);overflow-y:auto;margin-right:4px}
.grow{position:relative}
.input{box-sizing:border-box;min-height:36px;padding:4px 8px 0 14px;color:var(--dsw-alias-label-primary);outline:none;white-space:pre-wrap}
.row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:2px 8px 6px;min-width:0;container-type:inline-size}
.tools,.modes,.trailing{display:flex;align-items:center;min-width:0;gap:12px}
.trailing{flex:none;margin-left:auto}
.add{display:grid;place-items:center;flex:none;width:28px;height:28px;border:none;border-radius:999px;background:#3a4150;color:#fff}
.primary{display:grid;place-items:center;flex:none;width:34px;height:34px;border:none;border-radius:999px;background:#3964FE;color:#fff;transform:translateY(-2px)}
`;

const composerHtml = (opts) => `
<div class="root" data-phase="${opts.phase}" style="height:${opts.height}px">
  <div class="body">
    <div class="scrollBody">
      <div class="filler"></div>
      <div class="composerSeat" data-composer-seat>
        <div class="composerStack${opts.phase === 'hero' ? ' composerHero' : ''}">
          ${opts.dock ? '<div class="dockPanel">queue dock</div>' : ''}
          <div class="ibroot">
            <div class="card" data-composer-card tabindex="-1">
              ${opts.session ? '<div class="overlayAnchor" data-composer-overlay><div data-slot="conversation.input.overlay" style="display:contents"></div></div>' : ''}
              <div class="scroll"><div class="grow"><div class="input" data-composer-input contenteditable="true" role="textbox">${opts.text}</div></div></div>
              <div class="row"><div class="tools"><button class="add">+</button><span>Plan</span></div><div class="trailing"><button class="primary">send</button></div></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>`;

const PAGE_SETUP = `(() => {
  const style = document.createElement('style');
  style.textContent = ${JSON.stringify(HOST_CSS)};
  document.head.appendChild(style);
  document.body.innerHTML =
    ${JSON.stringify(composerHtml({ phase: 'active', height: 380, dock: true, session: true, text: '' }))} +
    ${JSON.stringify(composerHtml({ phase: 'hero', height: 300, dock: false, session: false, text: '' }))};

  // about:blank 没有 localStorage（会抛 SecurityError），用一个内存版顶替。
  const store = new Map();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
      clear: () => store.clear(),
    },
  });
  window.__ModuleLoader__ = { registrations: [], load(reg) { this.registrations.push(reg); } };
  window.__slots = { items: [] };
  window.__effects = [];
  window.__menus = {
    registrations: [],
    opens: [],
    register(contribution) {
      this.registrations.push(contribution);
      return () => { this.registrations = this.registrations.filter((c) => c !== contribution); };
    },
    open(target, point) { this.opens.push({ target, point }); },
  };
  window.__input = { draft: '' };

  // ---- minimal React with a tiny DOM renderer ----
  // 真实 React 重渲染时会复用 DOM 节点（只改变化的属性），引擎握着的节点因此一直有效；
  // 这里的 diff 做同一件事：同位置、同标签就复用旧节点，否则新建。它也只清理自己建过的节点，
  // 不碰引擎往按钮里塞的文字（React 同样不会动它不认识的子节点）。
  let current = null;
  const React = {
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat(Infinity) };
    },
    useRef(initial) {
      const h = current.hooks[current.index] ??= {};
      current.index += 1;
      h.ref ??= { current: initial };
      return h.ref;
    },
    useState(initial) {
      const h = current.hooks[current.index] ??= {};
      current.index += 1;
      if (!('state' in h)) h.state = typeof initial === 'function' ? initial() : initial;
      const set = (value) => {
        h.state = typeof value === 'function' ? value(h.state) : value;
        // 单独渲染的组件（设置页）没有 root，它自己的定时器晚到一步时不该抛异常
        if (h.root) h.root.rerender();
      };
      return [h.state, set];
    },
    useEffect(fn, deps) {
      const h = current.hooks[current.index] ??= {};
      current.index += 1;
      h.effect = fn;
      h.deps = deps;
    },
  };
  function setProps(el, props) {
    el.__handlers ??= {};
    for (const [key, value] of Object.entries(props)) {
      if (key === 'ref') {
        if (typeof value === 'function') value(el);
        else if (value) value.current = el;
      } else if (key === 'style' && value && typeof value === 'object') {
        Object.assign(el.style, value);
      } else if (key.startsWith('on') && typeof value === 'function') {
        const type = key.slice(2).toLowerCase();
        if (el.__handlers[type]) el.removeEventListener(type, el.__handlers[type]);
        el.__handlers[type] = value;
        el.addEventListener(type, value);
      } else if (key === 'className') {
        el.className = value;
      } else if (value !== undefined && value !== null && value !== false) {
        el.setAttribute(key, value === true ? '' : String(value));
      }
    }
  }
  function diff(old, node) {
    if (node === null || node === undefined || typeof node === 'boolean') return null;
    if (typeof node === 'string' || typeof node === 'number') {
      const text = String(node);
      if (old && old.nodeType === 3 && old.__vnode) {
        if (old.nodeValue !== text) old.nodeValue = text;
        return old;
      }
      const created = document.createTextNode(text);
      created.__vnode = true;
      return created;
    }
    if (Array.isArray(node)) {
      const frag = document.createDocumentFragment();
      for (const child of node) {
        const built = diff(null, child);
        if (built) frag.appendChild(built);
      }
      return frag;
    }
    if (typeof node.type === 'function') return diff(old, node.type(Object.assign({}, node.props, { children: node.children })));
    const tag = String(node.type).toUpperCase();
    let el;
    if (old && old.nodeType === 1 && old.tagName === tag && old.__vnode) {
      el = old;
    } else {
      el = document.createElement(node.type);
      el.__vnode = true;
    }
    setProps(el, node.props);
    const oldKids = [...el.childNodes];
    const next = [];
    node.children.forEach((child, i) => {
      const built = diff(oldKids[i] || null, child);
      if (built) next.push(built);
    });
    for (const kid of next) el.appendChild(kid);
    for (let i = next.length; i < oldKids.length; i++) if (oldKids[i].__vnode && oldKids[i].parentNode === el) el.removeChild(oldKids[i]);
    return el;
  }
  function render(Component, container, props) {
    const instance = { hooks: [], props, container, node: null };
    const runEffects = () => {
      for (const h of instance.hooks) {
        if (!h.effect) continue;
        const deps = h.deps;
        const same = h.ran && deps && h.prevDeps && deps.length === h.prevDeps.length && deps.every((d, i) => Object.is(d, h.prevDeps[i]));
        if (same) continue;
        if (h.cleanup) h.cleanup();
        h.cleanup = h.effect() || null;
        h.prevDeps = deps;
        h.ran = true;
      }
    };
    instance.rerender = (nextProps) => {
      if (nextProps) instance.props = nextProps;
      current = { hooks: instance.hooks, index: 0 };
      const element = Component(instance.props);
      current = null;
      const node = diff(instance.node, element);
      if (node !== instance.node) {
        if (instance.node && instance.node.parentNode) instance.node.parentNode.removeChild(instance.node);
        container.appendChild(node);
        instance.node = node;
      }
      runEffects();
    };
    instance.unmount = () => {
      for (const h of instance.hooks) if (h.cleanup) h.cleanup();
      if (instance.node && instance.node.parentNode) instance.node.parentNode.removeChild(instance.node);
      instance.node = null;
    };
    for (const h of instance.hooks) h.root = instance;
    instance.rerender();
    return instance;
  }
  window.__ReactStub = React;
  window.__render = render;

  // 官方标准 props 的替身
  window.__stdProps = (sessionId) => ({
    sessionId,
    useInput: (selector) => selector(window.__input),
    useContextMenu: () => ({
      getTriggerProps: (target, handlers = {}) => ({
        ...handlers,
        onContextMenu(event) {
          handlers.onContextMenu?.(event);
          if (event.defaultPrevented) return;
          event.preventDefault();
          event.stopPropagation();
          window.__menus.open(target, { x: event.clientX, y: event.clientY });
        },
        onKeyDown() {},
      }),
    }),
  });
  return true;
})()`;

let cdp;
try {
  cdp = await new Cdp(await endpoint()).connect();
  const page = (await cdp.targets()).find((t) => t.type === 'page');
  const s = await cdp.attach(page.targetId);
  await s.send('Runtime.enable');
  const errors = [];
  cdp.on('Runtime.exceptionThrown', (p) => errors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception'));
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 700, deviceScaleFactor: 2, mobile: false });

  await s.eval(PAGE_SETUP);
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
      get(name) { return name === 'contextMenus' ? window.__menus : undefined; },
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
    window.__mod.apply(ctx, { season: 'winter', theme: 'auto', intensity: 1, above: 101, settingsButton: true });
    return {
      effects: window.__effects.length,
      slots: window.__slots.items.map((i) => ({ name: i.name, id: i.def && i.def.id, key: i.def && i.def.key })),
      menus: window.__menus.registrations.map((c) => ({ id: c.id, target: c.target })),
    };
  })()`);
  log(applied.slots.some((x) => x.name === 'settings.section' && x.id === 'seasonal-touches'), 'registers a settings.section page', JSON.stringify(applied.slots));
  log(applied.slots.some((x) => x.name === 'conversation.input.overlay' && x.id === 'seasonal-touches'), 'registers into conversation.input.overlay', JSON.stringify(applied.slots));
  log(applied.slots.some((x) => x.name === 'contextMenu.icon' && x.key === 'seasonal-touches.check'), 'registers the context-menu check icon', JSON.stringify(applied.slots));
  log(applied.menus.some((m) => m.target === 'seasonal-touches'), 'registers a contextMenus contribution', JSON.stringify(applied.menus));

  // The blank-session composer gets the DOM fallback; the session composer must stay untouched.
  await sleep(400);
  const fallback = await s.eval(`(() => ({
    mounted: (window.__dshSeasonalTouches || []).length,
    skies: document.querySelectorAll('.st-st-sky').length,
    onHeroSeat: document.querySelectorAll('.root[data-phase="hero"] [data-composer-seat] > .st-st-sky').length,
    onSessionSeat: document.querySelectorAll('.root[data-phase="active"] [data-composer-seat] > .st-st-sky').length,
    frostInHeroCard: document.querySelectorAll('.root[data-phase="hero"] [data-composer-card] > .st-st-card').length,
    frostInSessionCard: document.querySelectorAll('.root[data-phase="active"] [data-composer-card] > .st-st-card').length,
  }))()`);
  log(
    fallback.mounted === 1 && fallback.skies === 1 && fallback.onHeroSeat === 1 && fallback.onSessionSeat === 0 && fallback.frostInHeroCard === 1 && fallback.frostInSessionCard === 0,
    'fallback mounts on the blank-session composer only (session card untouched)',
    JSON.stringify(fallback),
  );

  // Render the slot entry the way the host would.
  const slot = await s.eval(`(() => {
    const entry = window.__slots.items.find((i) => i.name === 'conversation.input.overlay');
    const outlet = document.querySelector('[data-composer-overlay] [data-slot="conversation.input.overlay"]');
    window.__slotRoot = window.__render(entry.component, outlet, window.__stdProps('sess-1'));
    return { rendered: !!window.__slotRoot.node };
  })()`);
  log(slot.rendered, 'the overlay entry renders into the card overlay anchor');

  await sleep(500);
  const session = await s.eval(`(() => {
    const card = document.querySelector('.root[data-phase="active"] [data-composer-card]');
    const anchor = card.querySelector('[data-composer-overlay]');
    const sky = anchor.querySelector('.st-st-sky');
    const skyCanvas = sky && sky.querySelector('canvas');
    const frost = anchor.querySelector('.st-st-card');
    const frostCanvas = frost && frost.querySelector('canvas');
    const btn = anchor.querySelector('.st-st-hide');
    const gear = anchor.querySelector('.st-st-gear');
    const hit = anchor.querySelector('.st-st-ridge-hit');
    const r = (el) => { const b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
    const cardRect = r(card), skyRect = r(skyCanvas), frostRect = r(frost);
    const seat = card.closest('[data-composer-seat]');
    const fx = window.__dshSeasonalTouches[window.__dshSeasonalTouches.length - 1];
    return {
      mounted: (window.__dshSeasonalTouches || []).length,
      skiesOnSeat: seat.querySelectorAll(':scope > .st-st-sky').length,
      skyZ: getComputedStyle(sky).zIndex,
      frostZ: getComputedStyle(frost).zIndex,
      cardIsolation: getComputedStyle(card).isolation,
      cardInlineStyle: card.getAttribute('style'),
      seatInlineStyle: seat.getAttribute('style'),
      card: cardRect,
      sky: skyRect,
      skyAboveCard: cardRect[1] - skyRect[1],
      frost: frostRect,
      frostMatchesCard: frostRect[0] === cardRect[0] && frostRect[1] === cardRect[1] && frostRect[2] === cardRect[2] && frostRect[3] === cardRect[3],
      engineOwnsNodes: fx.cardWrap === frost && fx.cardEl === frostCanvas && fx.sky === sky && fx.skyEl === skyCanvas && fx.btn === btn && fx.gear === gear,
      hasHit: !!hit,
      state: window.__dshSeasonalTouches.map((f) => f.state.season),
      theme: window.__dshSeasonalTouches.map((f) => f.state.theme),
    };
  })()`);
  log(session.mounted === 2 && session.skiesOnSeat === 0, 'the session effect comes from the slot (nothing mounted on the seat)', JSON.stringify({ mounted: session.mounted, skiesOnSeat: session.skiesOnSeat }));
  log(session.engineOwnsNodes, 'the engine draws into the nodes React rendered');
  log(session.skyZ === '-1' && session.frostZ === 'auto', 'sky is at z-index -1, frost has no z-index', JSON.stringify({ skyZ: session.skyZ, frostZ: session.frostZ }));
  log(session.skyAboveCard === 101, 'the sky canvas sits 101px above the card top edge', JSON.stringify({ card: session.card, sky: session.sky }));
  log(session.frostMatchesCard, 'the frost layer covers the card exactly', JSON.stringify(session.frost));
  log(session.cardIsolation === 'auto' && !session.cardInlineStyle && !session.seatInlineStyle, 'the host card and seat are not styled by the plugin', JSON.stringify({ isolation: session.cardIsolation, card: session.cardInlineStyle, seat: session.seatInlineStyle }));
  log(session.hasHit, 'the right-click strip is rendered by the entry');
  log(session.state.length === 2 && session.state.every((x) => x === 'winter'), 'both instances run the configured season', JSON.stringify(session.state));
  log(session.theme.every((x) => x === 'dark'), 'theme is resolved from the --dsw-* variables (dark probe)', JSON.stringify(session.theme));

  // Paint order on the session card: the frost must sit above the card background and
  // below the draft text and the toolbar row.
  const order = await s.eval(`(() => {
    const card = document.querySelector('.root[data-phase="active"] [data-composer-card]');
    const wrap = card.querySelector('.st-st-card');
    const b = card.getBoundingClientRect();
    wrap.style.pointerEvents = 'auto';
    const at = (x, y) => document.elementsFromPoint(x, y).map((el) => el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ').join('.') : ''));
    const out = { text: at(b.left + b.width / 2, b.top + 20), toolbar: at(b.left + 60, b.bottom - 20) };
    wrap.style.pointerEvents = '';
    return out;
  })()`);
  const above = (list, needle, below) => list.indexOf(needle) >= 0 && list.indexOf(below) >= 0 && list.indexOf(needle) < list.indexOf(below);
  log(
    above(order.text, 'div.st-st-card', 'div.card') && above(order.text, 'div.input', 'div.st-st-card') && above(order.toolbar, 'div.row', 'div.st-st-card'),
    'frost paints above the card background and below the text and the toolbar',
    JSON.stringify(order),
  );

  // Hover: only the effect area above the card reveals the pills.
  // Mounting reveals them for a few seconds on purpose (so the control is discoverable),
  // so wait that window out before testing hover.
  await sleep(4400);
  const hover = await s.eval(`(() => {
    const card = document.querySelector('.root[data-phase="active"] [data-composer-card]');
    const b = card.getBoundingClientRect();
    const btn = card.querySelector('.st-st-hide');
    const gear = card.querySelector('.st-st-gear');
    const move = (x, y) => window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, buttons: 0 }));
    move(b.left + b.width / 2, b.top - 40);
    const above = [btn.dataset.show, gear.dataset.show];
    move(b.left + b.width / 2, b.top + 30);
    const inside = [btn.dataset.show, gear.dataset.show];
    return { above, inside, label: btn.textContent };
  })()`);
  log(hover.above[0] === '1' && hover.above[1] === '1' && hover.inside[0] === '0' && hover.inside[1] === '0', 'pills show only while hovering the effect area above the card', JSON.stringify(hover));

  const gearOff = await s.eval(`(() => {
    const gear = document.querySelector('.root[data-phase="active"] .st-st-gear');
    const before = getComputedStyle(gear).display;
    window.__dshSeasonalTouchesConfig.set({ settingsButton: false });
    const off = getComputedStyle(gear).display;
    window.__dshSeasonalTouchesConfig.set({ settingsButton: true });
    return { before, off, on: getComputedStyle(gear).display };
  })()`);
  log(gearOff.before !== 'none' && gearOff.off === 'none' && gearOff.on !== 'none', 'the gear follows the settings toggle', JSON.stringify(gearOff));

  // Typing: the draft length comes from useInput. Re-rendering must not detach the
  // nodes the engine holds on to.
  const typed = await s.eval(`(() => {
    const fx = window.__dshSeasonalTouches[window.__dshSeasonalTouches.length - 1];
    const before = { len: fx.state.textLength, grow: fx.state.growTarget };
    window.__input.draft = 'hello world';
    window.__slotRoot.rerender();
    const after = { len: fx.state.textLength, grow: fx.state.growTarget };
    const attached = fx.cardEl.isConnected && fx.skyEl.isConnected && fx.btn.isConnected;
    window.__input.draft = '';
    window.__slotRoot.rerender();
    return { before, after, attached, cleared: { len: fx.state.textLength, grow: fx.state.growTarget }, label: fx.btn.textContent };
  })()`);
  log(typed.before.len === 0 && typed.after.len === 11 && typed.after.grow < typed.before.grow && typed.cleared.len === 0 && typed.cleared.grow === 1, 'typing melts the frost through useInput, clearing restores it', JSON.stringify(typed));
  log(typed.attached && typed.label.startsWith('Hide '), 'a re-render keeps the engine nodes and the pill label', JSON.stringify({ attached: typed.attached, label: typed.label }));

  // ---- 清空 / 发送：一阵风从左到右把积雪吹飞 ----
  // 先停掉实时循环，改成手动按 1/30 秒逐帧推进：结果可复现，也能逐帧取样、逐帧截图。
  const gustSetup = await s.eval(`(async () => {
    const fx = window.__dshSeasonalTouches[window.__dshSeasonalTouches.length - 1];
    fx._pause();
    const sum = () => { let total = 0; for (let i = 0; i < fx.h.length; i++) total += fx.h[i]; return total; };
    // 前面那次清空已经把雪脊吹掉了，这里重新铺满，再让雪下 8 秒堆起来。
    fx._resetScene();
    for (let i = 0; i < 240; i++) fx._step(1 / 30, i / 30);
    const before = sum();
    // 打字雪尘有 90ms 的节流，等它过去再打字。
    await new Promise((resolve) => setTimeout(resolve, 150));
    const puffsBefore = fx.state.stats.puffs;
    // 打字：手感不变 —— 整条雪脊一帧内乘 0.74，抛 5 颗雪尘。
    window.__input.draft = 'abc';
    window.__slotRoot.rerender();
    fx._pause();
    const typed = { sum: +sum().toFixed(1), puffs: fx.state.puffs, puffsTriggered: fx.state.stats.puffs - puffsBefore };
    // 清空：触发一阵风。
    window.__input.draft = '';
    window.__slotRoot.rerender();
    fx._pause();
    const start = { sum: +sum().toFixed(1), puffs: fx.state.puffs, gusts: fx.state.gusts };
    const gust = { fx, sum, frame: 0, t: 0 };
    window.__gustStep = () => {
      gust.frame += 1;
      gust.t = gust.frame / 30;
      gust.fx._step(1 / 30, 10 + gust.t);
      gust.fx._draw();
      return { t: +gust.t.toFixed(3), sum: +gust.sum().toFixed(1), puffs: gust.fx.state.puffs, gusts: gust.fx.state.gusts };
    };
    window.__gustT = () => gust.t;
    return { before: +before.toFixed(1), typed, start };
  })()`);

  const outDir = path.join(root, 'docs', 'screenshots');
  fs.mkdirSync(outDir, { recursive: true });
  // 截帧时先把模拟宿主里的任务面板藏起来：天空层在面板下面（这是插件的层级选择），
  // 面板在的话雪尘会被它挡住，看不出观感。截完再放回去。
  const frameRect = await s.eval(`(() => {
    const dock = document.querySelector('.root[data-phase="active"] .dockPanel');
    dock.style.display = 'none';
    const b = document.querySelector('.root[data-phase="active"] [data-composer-card]').getBoundingClientRect();
    return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)];
  })()`);
  await sleep(200);
  const clip = { x: frameRect[0] - 30, y: frameRect[1] - 130, width: frameRect[2] + 60, height: frameRect[3] + 160, scale: 1 };
  const frames = [];
  for (const mark of [0.1, 0.25, 0.4, 0.6, 0.7, 2.0, 2.5]) {
    const chunk = await s.eval(`(() => { const out = []; while (window.__gustT() < ${mark} - 1e-6) out.push(window.__gustStep()); return out; })()`);
    frames.push(...chunk);
    if (mark <= 2.0) {
      const { data } = await s.send('Page.captureScreenshot', { format: 'png', clip });
      fs.writeFileSync(path.join(outDir, `gust-${String(mark).replace('.', '_')}.png`), Buffer.from(data, 'base64'));
    }
  }
  const at = (t) => frames.find((f) => f.t >= t - 1e-6);
  const f01 = at(0.1), f025 = at(0.25), f04 = at(0.4), f06 = at(0.6), f07 = at(0.7), f20 = at(2.0);
  const peak = Math.max(...frames.map((f) => f.puffs));
  const peakT = frames.find((f) => f.puffs === peak).t;
  const maxDrop = Math.max(...frames.slice(0, 20).map((f, i) => (i ? frames[i - 1].sum - f.sum : 0))) / gustSetup.typed.sum;
  const ratio = (v) => +(v / gustSetup.typed.sum).toFixed(3);
  log(gustSetup.typed.sum > 0.6 * gustSetup.before && gustSetup.typed.sum < 0.85 * gustSetup.before && gustSetup.typed.puffs === 5 && gustSetup.typed.puffsTriggered === 1, 'typing still shrinks the whole ridge at once and throws 5 dust particles', JSON.stringify(gustSetup));
  log(gustSetup.start.gusts === 1 && gustSetup.start.sum > 0.95 * gustSetup.typed.sum, 'clearing starts a gust; the ridge does not collapse in that frame', JSON.stringify(gustSetup.start));
  log(maxDrop < 0.35 && f01.sum < gustSetup.typed.sum && f025.sum < f01.sum && f04.sum < f025.sum, 'the ridge falls column by column as the front sweeps', JSON.stringify({ at01: ratio(f01.sum), at025: ratio(f025.sum), at04: ratio(f04.sum), maxDropPerFrame: +maxDrop.toFixed(3) }));
  log(f06.gusts === 0 && ratio(f06.sum) < 0.15 && ratio(f07.sum) < 0.15, 'after gustDuration the ridge is down to about 4%', JSON.stringify({ at06: ratio(f06.sum), at07: ratio(f07.sum) }));
  log(peak >= 150 && peak <= 200 && peakT > 0.2 && peakT < 0.7 && f20.puffs === 0 && frames[frames.length - 1].puffs === 0, 'dust rises to 150-200 particles, then fades to none within 2 seconds', JSON.stringify({ peak, peakT, at20: f20.puffs, last: frames[frames.length - 1] }));
  await s.eval(`(() => { document.querySelector('.root[data-phase="active"] .dockPanel').style.display = ''; return true; })()`);

  // Right click: the official context menu opens for our target kind.
  const menu = await s.eval(`(() => {
    const hit = document.querySelector('.root[data-phase="active"] .st-st-ridge-hit');
    hit.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 320, clientY: 300 }));
    const contribution = window.__menus.registrations.find((c) => c.target === 'seasonal-touches');
    const actions = contribution ? contribution.resolve({ kind: 'seasonal-touches', value: { sessionId: 'sess-1' } }, new AbortController().signal) : [];
    const season = actions.find((a) => a.id === 'season');
    const winter = season && season.children.find((c) => c.id === 'season.winter');
    const spring = season && season.children.find((c) => c.id === 'season.spring');
    return {
      opens: window.__menus.opens.length,
      target: window.__menus.opens[0] && window.__menus.opens[0].target,
      ids: actions.map((a) => a.id),
      winterIcon: winter && winter.icon,
      springIcon: spring && spring.icon,
      hasWinter: !!winter,
    };
  })()`);
  log(menu.opens === 1 && menu.target && menu.target.kind === 'seasonal-touches' && menu.target.value.sessionId === 'sess-1', 'right click opens the host context menu for our target', JSON.stringify(menu.target));
  log(menu.ids.join(',') === 'hide,season,theme,intensity,layer' && menu.hasWinter && !!menu.winterIcon && !menu.springIcon, 'the menu lists our actions and marks the current season', JSON.stringify(menu.ids));

  const switched = await s.eval(`(() => {
    const contribution = window.__menus.registrations.find((c) => c.target === 'seasonal-touches');
    const actions = contribution.resolve({ kind: 'seasonal-touches', value: {} }, new AbortController().signal);
    actions.find((a) => a.id === 'season').children.find((c) => c.id === 'season.spring').run();
    return { seasons: window.__dshSeasonalTouches.map((fx) => fx.state.season), stored: JSON.parse(localStorage.getItem('seasonal-touches.dsh.config')).season };
  })()`);
  log(switched.seasons.length === 2 && switched.seasons.every((x) => x === 'spring') && switched.stored === 'spring', 'a menu action reaches every instance and the stored config', JSON.stringify(switched));

  // Settings page renders and its controls still work.
  const pageCheck = await s.eval(`(() => {
    const item = window.__slots.items.find((i) => i.name === 'settings.section');
    if (!item) return { ok: false };
    const host = document.createElement('div');
    const root = window.__render(item.component, host, {});
    const buttons = [...host.querySelectorAll('button')].map((b) => b.textContent);
    return { ok: !!root.node, buttons };
  })()`);
  log(pageCheck.ok && pageCheck.buttons.includes('冬') && pageCheck.buttons.includes('春') && pageCheck.buttons.includes('自动'), 'settings page renders the season controls', JSON.stringify(pageCheck.buttons));

  // ---- 狂点特效区域：只能把雪打掉，不能让雪越下越多 ----
  // 引擎循环保持暂停，手动按 1/30 秒逐帧推进（可复现）；两次点击之间真实等待 140ms，让爆雪间隔生效。
  // 先跑一遍「不点击」的对照组，再从同一个起点跑「每 100ms 点一次、连点 40 次」。
  const burst = await s.eval(`(async () => {
    const fx = window.__dshSeasonalTouches[window.__dshSeasonalTouches.length - 1];
    fx._pause();
    let t = 0;
    const settle = (frames) => { for (let i = 0; i < frames; i++) fx._step(1 / 30, (t += 1 / 30)); };
    const ridge = () => { let mx = 0, sum = 0; for (const v of fx.h) { mx = Math.max(mx, v); sum += v; } return { max: +mx.toFixed(2), mean: +(sum / fx.h.length).toFixed(3) }; };
    const count = () => ({ all: fx.parts.length, oneShot: fx.parts.filter((p) => p.burst).length });
    fx._resetScene();
    settle(240);
    settle(210);
    const control = ridge();
    fx._resetScene();
    settle(240);
    const before = { ...ridge(), ...count() };
    const want = fx._wantParticles();
    const g = fx.geom;
    let peakOneShot = 0, peakAll = 0;
    for (let i = 0; i < 40; i++) {
      fx.burst(g.cssW / 2, g.groundY - 40);
      fx._pause();
      settle(3);
      const c = count();
      peakOneShot = Math.max(peakOneShot, c.oneShot);
      peakAll = Math.max(peakAll, c.all);
      await new Promise((resolve) => setTimeout(resolve, 140));
    }
    settle(90);
    const after = { ...ridge(), ...count() };
    return { want, before, control, peakOneShot, peakAll, after, bursts: fx.state.stats.bursts };
  })()`);
  log(burst.before.all <= burst.want + 2 && burst.peakOneShot <= Math.round(burst.want * 0.5) && burst.peakAll <= Math.round(burst.want * 1.5) + 2, 'hammering the area keeps the one-shot flakes within half the regular count', JSON.stringify({ want: burst.want, before: burst.before.all, peakOneShot: burst.peakOneShot, peakAll: burst.peakAll, clicks: burst.bursts }));
  log(burst.after.oneShot === 0 && Math.abs(burst.after.all - burst.want) <= 4, 'a few seconds later the snowfall is back to the regular count', JSON.stringify(burst.after));
  log(burst.after.max <= burst.control.max + 0.3 && burst.after.mean <= burst.control.mean + 0.02, 'clicking dents the ridge but never feeds it (same as not clicking)', JSON.stringify({ control: burst.control, after: { max: burst.after.max, mean: burst.after.mean } }));

  await s.eval('(window.__dshSeasonalTouches.forEach((fx) => fx.warmup(8)), window.__dshSeasonalTouches.forEach((fx) => fx.setSeason("winter")), true)');
  await sleep(400);
  const shot = path.join(outDir, 'dsh-bundle-sim.png');
  await s.screenshot(shot);
  console.log(`      screenshot -> ${path.relative(root, shot)}`);

  // Unmount the slot entry, then every effect: nothing may be left behind.
  const cleanup = await s.eval(`(() => {
    window.__slotRoot.unmount();
    const afterSlot = { mounted: (window.__dshSeasonalTouches || []).length, skies: document.querySelectorAll('.st-st-sky').length, frost: document.querySelectorAll('.st-st-card').length };
    for (const fn of window.__effects) if (typeof fn === 'function') fn();
    return {
      afterSlot,
      skies: document.querySelectorAll('.st-st-sky, .st-st-card, .st-st-hide').length,
      slots: window.__slots.items.length,
      menus: window.__menus.registrations.length,
      style: !!document.getElementById('st-seasonal-touches-dsh-style'),
      engineStyle: !!document.getElementById('st-seasonal-touches-style'),
      cardStyle: document.querySelector('.root[data-phase="active"] [data-composer-card]').getAttribute('style'),
    };
  })()`);
  log(cleanup.afterSlot.mounted === 1 && cleanup.afterSlot.skies === 1 && cleanup.afterSlot.frost === 1, 'unmounting the slot entry removes only its own effect', JSON.stringify(cleanup.afterSlot));
  log(cleanup.skies === 0 && cleanup.slots === 0 && cleanup.menus === 0 && !cleanup.style && !cleanup.engineStyle && !cleanup.cardStyle, 'disposing every effect cleans everything up', JSON.stringify(cleanup));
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
