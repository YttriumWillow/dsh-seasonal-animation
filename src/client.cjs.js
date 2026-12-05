/**
 * Browser half of dsh-seasonal-touches.
 *
 * Written in the shape the DSH client module system expects: `scripts/build-dsh.mjs`
 * wraps this file into
 *   window.__ModuleLoader__.load({ id, factory: (require) => { ... } })
 * with `react` left external (platform seed table) and the engine inlined.
 *
 * What it does:
 *  1. Watches the DOM for `[data-composer-card]` elements and mounts Seasonal
 *     Touches on each one — that covers both session composers and the
 *     "new session" hero composer (the `conversation.composer.dock` slot only
 *     renders when a session exists, so a slot-only plugin misses the hero).
 *  2. Registers a settings page (`settings.section`) to switch season / theme /
 *     intensity and to turn the effect on or off.
 */

const React = require('react');

const CARD = '[data-composer-card]';
const SEAT = '[data-composer-seat]';
const INPUT = '[data-composer-input]';
const CFG_KEY = 'seasonal-touches.dsh.config';
const HIDDEN_KEY = 'seasonal-touches.dsh.hidden';
const DEFAULTS = {
  season: 'auto',
  theme: 'auto',
  intensity: 1,
  above: 101,
  // Measured against DSH's own composer: 20px hugs its visible corner best
  // (the card's CSS token is --dsw-radius-panel: 28px). "自动" stays available.
  cornerRadius: 20,
  frostRadius: 20,
  frostInset: 0,
  frostAlpha: 1,
  settingsButton: false,
  zIndex: -1,
};

/* ------------------------------------------------------------------ *
 * Config store (localStorage, seeded by the bundle patch config)
 * ------------------------------------------------------------------ */

let config = Object.assign({}, DEFAULTS);
const listeners = new Set();

function readConfig(patch) {
  let stored = {};
  try {
    const raw = globalThis.localStorage && globalThis.localStorage.getItem(CFG_KEY);
    if (raw) stored = JSON.parse(raw) || {};
  } catch {
    stored = {};
  }
  return Object.assign({}, DEFAULTS, patch || {}, stored);
}

function writeConfig(next) {
  config = next;
  try {
    globalThis.localStorage && globalThis.localStorage.setItem(CFG_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  for (const fn of [...listeners]) fn(config);
}

// Console/debug handle: __dshSeasonalTouchesConfig.set({ season: 'spring' })
globalThis.__dshSeasonalTouchesConfig = { get: () => Object.assign({}, config), set: writeConfig };

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function isEnabled() {
  try {
    return !(globalThis.localStorage && globalThis.localStorage.getItem(HIDDEN_KEY) === '1');
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------ *
 * Mounting
 * ------------------------------------------------------------------ */

/** card -> effect */
const mounted = new Map();

/**
 * The card holds the frost. The sky layer is mounted on the composer *seat*
 * (the common ancestor of the card and DSH's task / takeover panels) with a
 * negative z-index, so every host panel paints above the effect instead of
 * being covered by it.
 */
function resolveSkyHost(card) {
  return card.closest(SEAT) || card.parentElement || card;
}

function mountAll() {
  for (const card of document.querySelectorAll(CARD)) {
    const existing = mounted.get(card);
    if (existing && card.isConnected) continue;
    if (existing) {
      try {
        existing.destroy();
      } catch {
        /* ignore */
      }
      mounted.delete(card);
    }
    try {
      mounted.set(
        card,
        SeasonalTouches.mount(resolveSkyHost(card), {
          card,
          ridgeBox: card,
          input: INPUT,
         zIndex: config.zIndex,
          season: config.season,
          theme: config.theme,
          intensity: config.intensity,
          above: config.above,
          cornerRadius: config.cornerRadius,
          frostRadius: config.frostRadius,
          frostInset: config.frostInset,
          frostAlpha: config.frostAlpha,
          settingsButton: config.settingsButton !== false,
          storageKey: HIDDEN_KEY,
          restoreChip: false,
          onSettingsChange: (next) => {
            writeConfig(
              Object.assign({}, config, {
                season: next.season,
                theme: next.theme,
                intensity: next.intensity,
                cornerRadius: next.cornerRadius,
                frostRadius: next.frostRadius,
                frostInset: next.frostInset,
                frostAlpha: next.frostAlpha,
                settingsButton: next.settingsButton,
                zIndex: next.zIndex,
              }),
            );
            for (const fx of mounted.values()) {
              if (next.hidden) fx.hide();
              else fx.show();
            }
          },
        }),
      );
    } catch (error) {
      console.warn('[seasonal-touches] mount failed', error);
    }
  }
  for (const [card, fx] of [...mounted]) {
    if (!card.isConnected) {
      try {
        fx.destroy();
      } catch {
        /* ignore */
      }
      mounted.delete(card);
    }
  }
  // Handy from the DevTools console: __dshSeasonalTouches[0].setSeason('spring')
  globalThis.__dshSeasonalTouches = [...mounted.values()];
}

function applyConfig() {
  for (const fx of mounted.values()) {
    fx.setSeason(config.season);
    fx.setTheme(config.theme);
    fx.setIntensity(config.intensity);
    fx.setCornerRadius(config.cornerRadius);
    fx.setFrost({ radius: config.frostRadius, inset: config.frostInset, alpha: config.frostAlpha });
    fx.setSettingsButton(config.settingsButton !== false);
    fx.setZIndex(config.zIndex);
  }
}

function setEnabled(on) {
  for (const fx of mounted.values()) {
    if (on) fx.show();
    else fx.hide();
  }
  for (const fn of [...listeners]) fn(config);
}

/* ------------------------------------------------------------------ *
 * Settings page
 * ------------------------------------------------------------------ */

const S = {
  page: {
    padding: '2px 2px 24px',
    color: 'var(--dsw-alias-label-primary, #e7eaf0)',
    font: 'var(--dsw-font-sm-14, 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif)',
  },
  title: { font: 'var(--dsw-font-md-strong-16, 600 16px/1.4 system-ui)', margin: '0 0 4px' },
  sub: { color: 'var(--dsw-alias-label-caption, #8b93a3)', fontSize: 12, margin: '0 0 18px' },
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    padding: '14px 0',
    borderTop: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.18))',
  },
  label: { fontSize: 13, fontWeight: 500 },
  desc: { fontSize: 11, color: 'var(--dsw-alias-label-caption, #8b93a3)', marginTop: 3 },
  seg: {
    display: 'inline-flex',
    padding: 2,
    gap: 2,
    borderRadius: 8,
    background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.16))',
  },
  segBtn: (active) => ({
    padding: '5px 10px',
    border: 0,
    borderRadius: 6,
    background: active ? 'var(--dsw-alias-bg-layer-1, rgba(255,255,255,.14))' : 'transparent',
    color: 'inherit',
    font: 'inherit',
    fontSize: 12,
    cursor: 'pointer',
  }),
  sw: (on) => ({
    position: 'relative',
    width: 38,
    height: 22,
    flex: 'none',
    border: 0,
    borderRadius: 999,
    background: on ? 'var(--dsw-alias-state-business-primary, #4c7dff)' : 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.4))',
    cursor: 'pointer',
    transition: 'background-color .15s ease',
  }),
  knob: (on) => ({
    position: 'absolute',
    top: 3,
    left: on ? 19 : 3,
    width: 16,
    height: 16,
    borderRadius: '50%',
    background: '#fff',
    transition: 'left .15s ease',
  }),
  range: { width: 180, accentColor: 'var(--dsw-alias-state-business-primary, #4c7dff)' },
  hint: { marginTop: 14, fontSize: 11, color: 'var(--dsw-alias-label-caption, #8b93a3)', lineHeight: 1.7 },
};

const SEASONS = [
  ['auto', '自动'],
  ['spring', '春'],
  ['summer', '夏'],
  ['autumn', '秋'],
  ['winter', '冬'],
];
const THEMES = [
  ['auto', '自动'],
  ['dark', '深色'],
  ['light', '浅色'],
];

function Row(props) {
  return React.createElement(
    'div',
    { style: S.row },
    React.createElement(
      'div',
      null,
      React.createElement('div', { style: S.label }, props.title),
      props.desc ? React.createElement('div', { style: S.desc }, props.desc) : null,
    ),
    props.children,
  );
}

function Segmented(props) {
  return React.createElement(
    'div',
    { style: S.seg, role: 'group', 'aria-label': props.label },
    props.options.map(([value, text]) =>
      React.createElement(
        'button',
        {
          key: value,
          type: 'button',
          style: S.segBtn(props.value === value),
          'aria-pressed': props.value === value,
          onClick: () => props.onChange(value),
        },
        text,
      ),
    ),
  );
}

function SettingsPage() {
  const [cfg, setCfg] = React.useState(() => Object.assign({}, config));
  const [on, setOn] = React.useState(isEnabled);

  React.useEffect(() => {
    const unsub = subscribe((next) => {
      setCfg(Object.assign({}, next));
      setOn(isEnabled());
    });
    const timer = setInterval(() => setOn(isEnabled()), 800);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, []);

  const update = (patch) => writeConfig(Object.assign({}, config, patch));

  return React.createElement(
    'div',
    { style: S.page },
    React.createElement('h2', { style: S.title }, '季节特效 Seasonal touches'),
    React.createElement('p', { style: S.sub }, '输入框上方的小季节动画：雪脊 / 花瓣 / 萤火虫 / 落叶，框内结霜，打字时融化。'),
    Row({
      title: '启用',
      desc: '关闭后效果完全隐藏（等同右上角 Hide 按钮）',
      children: React.createElement(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': on,
          'aria-label': '启用季节特效',
          style: S.sw(on),
          onClick: () => setEnabled(!on),
        },
        React.createElement('span', { style: S.knob(on) }),
      ),
    }),
    Row({
      title: '季节',
      desc: '自动 = 按月份（12–2 月为冬）',
      children: Segmented({ label: '季节', options: SEASONS, value: cfg.season, onChange: (v) => update({ season: v }) }),
    }),
    Row({
      title: '主题配色',
      desc: '自动 = 跟随 DSH 的深浅色',
      children: Segmented({ label: '主题配色', options: THEMES, value: cfg.theme, onChange: (v) => update({ theme: v }) }),
    }),
    Row({
      title: '强度',
      desc: `粒子数量倍率：${Number(cfg.intensity).toFixed(1)}`,
      children: React.createElement('input', {
        type: 'range',
        min: 0.3,
        max: 2.5,
        step: 0.1,
        value: cfg.intensity,
        style: S.range,
        'aria-label': '强度',
        onChange: (e) => update({ intensity: Number(e.target.value) }),
      }),
    }),
    Row({
      title: '雪脊圆角',
      desc:
        cfg.cornerRadius === null || cfg.cornerRadius === undefined
          ? '自动 = 读取输入框卡片的圆角'
          : `当前 ${cfg.cornerRadius}px（拖动可目测，回「自动」恢复）`,
      children: React.createElement(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: 10 } },
        React.createElement('input', {
          type: 'range',
          min: 0,
          max: 48,
          step: 1,
          value: cfg.cornerRadius === null || cfg.cornerRadius === undefined ? 24 : cfg.cornerRadius,
          style: S.range,
          'aria-label': '雪脊圆角',
          onChange: (e) => update({ cornerRadius: Number(e.target.value) }),
        }),
        React.createElement(
          'button',
          {
            type: 'button',
            style: S.segBtn(cfg.cornerRadius === null || cfg.cornerRadius === undefined),
            'aria-pressed': cfg.cornerRadius === null || cfg.cornerRadius === undefined,
            onClick: () => update({ cornerRadius: null }),
          },
          '自动',
        ),
      ),
    }),
    Row({
      title: '霜层圆角',
      desc:
        cfg.frostRadius === null || cfg.frostRadius === undefined
          ? '自动 = 输入框卡片自己的圆角（霜层在卡片内部）'
          : `当前 ${cfg.frostRadius}px（调试用）`,
      children: React.createElement(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: 10 } },
        React.createElement('input', {
          type: 'range',
          min: 0,
          max: 48,
          step: 1,
          value: cfg.frostRadius === null || cfg.frostRadius === undefined ? 24 : cfg.frostRadius,
          style: S.range,
          'aria-label': '霜层圆角',
          onChange: (e) => update({ frostRadius: Number(e.target.value) }),
        }),
        React.createElement(
          'button',
          {
            type: 'button',
            style: S.segBtn(cfg.frostRadius === null || cfg.frostRadius === undefined),
            'aria-pressed': cfg.frostRadius === null || cfg.frostRadius === undefined,
            onClick: () => update({ frostRadius: null }),
          },
          '自动',
        ),
      ),
    }),
    Row({
      title: '霜层内缩',
      desc: `把霜层整体向内收 ${cfg.frostInset || 0}px（调试用）`,
      children: React.createElement('input', {
        type: 'range',
        min: 0,
        max: 20,
        step: 1,
        value: cfg.frostInset || 0,
        style: S.range,
        'aria-label': '霜层内缩',
        onChange: (e) => update({ frostInset: Number(e.target.value) }),
      }),
    }),
    Row({
      title: '霜层透明度',
      desc: `当前 ${Number(cfg.frostAlpha ?? 1).toFixed(2)}（调试用）`,
      children: React.createElement('input', {
        type: 'range',
        min: 0,
        max: 1.5,
        step: 0.05,
        value: cfg.frostAlpha ?? 1,
        style: S.range,
        'aria-label': '霜层透明度',
        onChange: (e) => update({ frostAlpha: Number(e.target.value) }),
      }),
    }),
    Row({
      title: '显示 ⚙ 设置按钮',
      desc: '关掉后只能在这个页面里调（成品建议保留开关）',
      children: Segmented({
        label: '显示 ⚙ 设置按钮',
        options: [
          ['on', '开'],
          ['off', '关'],
        ],
        value: cfg.settingsButton === false ? 'off' : 'on',
        onChange: (v) => update({ settingsButton: v === 'on' }),
      }),
    }),
    Row({
      title: '图层优先级',
      desc: `当前 ${cfg.zIndex ?? -1}（负数 = 特效画在任务面板下面，不遮挡）`,
      children: React.createElement('input', {
        type: 'range',
        min: -2,
        max: 6,
        step: 1,
        value: cfg.zIndex ?? -1,
        style: S.range,
        'aria-label': '图层优先级',
        onChange: (e) => update({ zIndex: Number(e.target.value) }),
      }),
    }),
    React.createElement(
      'p',
      { style: S.hint },
      '提示：鼠标移到输入框上方会出现 Hide 按钮；右键雪脊可以快速切换季节；打字会让霜融化、清空输入框会吹飞积雪。',
    ),
  );
}

/* ------------------------------------------------------------------ *
 * Plugin entry
 * ------------------------------------------------------------------ */

function apply(ctx, patchConfig) {
  config = readConfig(patchConfig);

  ctx.effect(() => {
    mountAll();
    let timer = 0;
    const schedule = () => {
      if (!timer) {
        timer = setTimeout(() => {
          timer = 0;
          mountAll();
        }, 150);
      }
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    const interval = setInterval(mountAll, 1200);
    const unsub = subscribe(applyConfig);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      clearInterval(interval);
      unsub();
      for (const fx of mounted.values()) {
        try {
          fx.destroy();
        } catch {
          /* ignore */
        }
      }
      mounted.clear();
      globalThis.__dshSeasonalTouches = [];
    };
  }, 'seasonal-touches: composer cards');

  ctx.effect(() => {
    const dispose = ctx.slots.inject('settings.section', () =>
      ctx.slots.register({ name: 'settings.section', id: 'seasonal-touches', order: 80, label: '季节特效' }, SettingsPage),
    );
    return () => {
      if (typeof dispose === 'function') dispose();
      else if (dispose && typeof dispose.dispose === 'function') dispose.dispose();
    };
  }, 'seasonal-touches: settings section');
}

exports.inject = ['slots'];
exports.apply = apply;
