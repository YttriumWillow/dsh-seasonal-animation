/**
 * dsh-seasonal-touches 的浏览器半侧。
 *
 * 打包后变成 window.__ModuleLoader__.load({ id, factory: (require) => { ... } })，
 * react 保持外部依赖（由宿主的模块表提供），引擎被内联进来（见 scripts/build.mjs）。
 *
 * 这个文件做三件事：
 *
 *  1. 会话页的输入框：通过官方槽位 conversation.input.overlay 贡献一个 React 组件，
 *     组件自己渲染 canvas / 按钮，再把节点交给引擎去画（引擎的「外部 DOM 模式」）。
 *     宿主的输入框卡片只被「读」（量位置、读圆角），不再被改样式、插节点。
 *  2. 空白新会话页：官方槽位在 sessionId === undefined 时不渲染（见宿主 InputBar：
 *     只有 sessionId !== undefined 才渲染 overlay 锚点），所以这一页仍然用旧的
 *     DOM 挂载兜底。有会话的卡片里会有 [data-composer-overlay] 锚点，兜底扫描会跳过它。
 *  3. 设置页 settings.section，以及右键菜单（官方 contextMenus 服务）。
 *
 * 官方对浏览器半侧贡献的规则（见宿主 slot-catalog.ts 的 CLIENT_NOTES）：
 *   - UI 只能通过 ctx.slots.register 贡献，并且必须包在 ctx.slots.inject(key, …) 里；
 *   - 不能 import 任何东西，结构用 React.createElement 搭；
 *   - 颜色用 --dsw-* 主题变量，不要写死颜色；
 *   - 不要传 priority。
 */

const React = require('react');

const CARD = '[data-composer-card]';
const SEAT = '[data-composer-seat]';
const OVERLAY = '[data-composer-overlay]';
const INPUT = '[data-composer-input]';
const CFG_KEY = 'seasonal-touches.dsh.config';
const HIDDEN_KEY = 'seasonal-touches.dsh.hidden';
const STYLE_ID = 'st-seasonal-touches-dsh-style';
/** 我们自己的右键菜单目标类别（ContextMenuTargetMap 里的一个 key）。 */
const MENU_KIND = 'seasonal-touches';
const DEFAULTS = {
  season: 'auto',
  theme: 'auto',
  intensity: 1,
  // 天空带的高度：卡片上沿往上多少像素。宿主 patch 里也能配。
  above: 101,
  // 20px 最贴合 DSH 输入框卡片的可见圆角（卡片自己的 token 是 --dsw-radius-panel: 28px）。
  // 「自动」仍然可用（设置页里切回 null）。
  cornerRadius: 20,
  frostRadius: 20,
  frostInset: 0,
  frostAlpha: 1,
  settingsButton: false,
  // 负数 = 天空带画在宿主自己的任务 / 接管面板下面，飘落的粒子不会挡住面板。
  zIndex: -1,
};

/* ------------------------------------------------------------------ *
 * 配置仓库（localStorage，初始值来自 bundle patch 的 config）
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

// 控制台调试入口：__dshSeasonalTouchesConfig.set({ season: 'spring' })（合并进当前配置，不是整体替换）
globalThis.__dshSeasonalTouchesConfig = {
  get: () => Object.assign({}, config),
  set: (patch) => writeConfig(Object.assign({}, config, patch)),
};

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
 * 主题：读 --dsw-* 主题变量的计算值
 * ------------------------------------------------------------------ */

let themeProbe = null;

/**
 * 判断宿主当前是深色还是浅色。
 *
 * 为什么不用 data-theme / prefers-color-scheme：官方要求插件的颜色跟着 --dsw-*
 * 主题变量走，宿主换肤时改的是这些变量，而不是某个固定属性。canvas 的 fillStyle
 * 不能写 var(--xxx)，所以这里用一个 0 尺寸的隐藏探针把主题变量的「计算值」读出来，
 * 再按亮度换算成深 / 浅（主文字是亮色 ⇒ 深色主题）。
 */
function resolveTheme() {
  try {
    if (!themeProbe) {
      themeProbe = document.createElement('span');
      themeProbe.setAttribute('aria-hidden', 'true');
      // position:fixed + 0 尺寸 + visibility:hidden：不占布局、不参与绘制、不被读屏读到。
      themeProbe.style.cssText =
        'position:fixed;left:-9999px;top:0;width:0;height:0;pointer-events:none;visibility:hidden;color:var(--dsw-alias-label-primary,#fff)';
      (document.body || document.documentElement).appendChild(themeProbe);
    }
    const color = getComputedStyle(themeProbe).color || '';
    const m = /rgba?\(([^)]+)\)/.exec(color);
    if (m) {
      // getComputedStyle 在不同浏览器里可能给 rgb(1, 2, 3) 或 rgb(1 2 3 / 0.5)，两种都拆得开。
      const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) {
        const lum = (0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]) / 255;
        return lum > 0.5 ? 'dark' : 'light';
      }
    }
  } catch {
    /* 读不到就退到系统偏好 */
  }
  try {
    return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/** 配置里的「自动」= 跟随宿主主题；显式选了深 / 浅就听配置的。 */
function effectiveTheme() {
  return config.theme === 'dark' || config.theme === 'light' ? config.theme : resolveTheme();
}

/**
 * 主题变化时通知。宿主换肤既可能改 <html> 上的属性，也可能只是换掉样式表，
 * 单靠 MutationObserver 抓不全，所以再配一个低频检查（每秒一次读探针颜色）。
 */
function watchTheme(fn) {
  let last = resolveTheme();
  const check = () => {
    const next = resolveTheme();
    if (next !== last) {
      last = next;
      fn(next);
    }
  };
  let mq = null;
  try {
    mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', check);
  } catch {
    mq = null;
  }
  const timer = setInterval(check, 1000);
  return () => {
    clearInterval(timer);
    if (mq) mq.removeEventListener('change', check);
  };
}

/* ------------------------------------------------------------------ *
 * 样式表
 * ------------------------------------------------------------------ */

/**
 * 我们自己的样式表。
 *
 * 宿主的「动态包」有 styles.insert(css) 这个内置符号，但那是给 agent 现场写的动态包用的；
 * 本插件是随 bundle patch 装的普通插件，ctx 上没有 styles 服务，所以自己插一个 <style>，
 * 并在 effect 结束时摘掉。颜色全部走 --dsw-* 主题变量（带 fallback，宿主没定义时退到原色）。
 */
const CSS = `
/* 根节点：贴在卡片顶边、自身 0 高度，所以不占布局。
   注意这里绝对不能加 z-index / isolation / transform —— 任何一种都会让它变成层叠上下文，
   天空层的负 z-index 就钻不到宿主的任务面板下面了。 */
.st-st-root{position:absolute;left:0;top:0;width:100%;height:0}

/* 右键触发条：引擎在外部 DOM 模式下不再创建它，位置由这里给（卡片上沿往上 8px）。 */
.st-st-ridge-hit{top:-8px;left:16px;right:16px;height:8px}

/* 用官方主题变量接管我们自己的 UI 颜色。引擎会把调色板颜色写进元素的行内 --st-*，
   行内样式优先级高于样式表，所以这里必须 !important 才能压过它。 */
.st-st-hide,.st-st-chip,.st-st-gear,.st-st-menu,.st-st-settings{
  --st-bg:var(--dsw-alias-bg-layer-1,rgba(28,28,30,.94)) !important;
  --st-fg:var(--dsw-alias-label-primary,rgba(255,255,255,.92)) !important;
  --st-border:var(--dsw-alias-border-l2,rgba(128,128,128,.35)) !important;
  --st-hover:var(--dsw-alias-interactive-bg-hover,rgba(58,58,62,.96)) !important;
}

/* 右键菜单里标「当前项」的对勾（通过 contextMenu.icon 槽位渲染）。 */
.st-st-check{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;font-size:12px;line-height:1;color:var(--dsw-alias-label-primary,currentColor)}

/* 层级补丁。
   霜层画在卡片背景之上（它排在卡片第一个子元素的位置），但宿主的工具栏行是普通流内元素，
   绘制顺序在它后面 —— 霜会盖住工具栏。给工具栏行一个 z-index:0 让它成为层叠上下文，
   它就排到霜层后面绘制（霜在文字和工具栏下面）。z-index 对 flex 子项生效，不需要改 position。 */
[data-composer-card] > :last-child{z-index:0}
`;

function installStyles() {
  const doc = document;
  if (doc.getElementById(STYLE_ID)) return () => {};
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).appendChild(el);
  return () => {
    if (el.parentNode) el.parentNode.removeChild(el);
  };
}

/* ------------------------------------------------------------------ *
 * 特效实例
 * ------------------------------------------------------------------ */

/** 所有活着的特效实例（槽位条目 + 兜底挂载），设置页 / 右键菜单 / 主题变化都通过它下发。 */
const live = new Set();
/** 兜底挂载：card -> fx（只用于空白新会话页）。 */
const fallback = new Map();

function publishDebug() {
  // 控制台调试入口：__dshSeasonalTouches[0].setSeason('spring')
  globalThis.__dshSeasonalTouches = [...live];
}

/** 引擎的 ⚙ 面板改了东西：写回配置，再让所有实例跟上。 */
function handleSettingsChange(next) {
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
  for (const fx of live) {
    if (next.hidden) fx.hide();
    else fx.show();
  }
}

/** 两个挂载方式共用的引擎选项。 */
function engineOptions() {
  return {
    above: config.above,
    zIndex: config.zIndex,
    season: config.season,
    theme: effectiveTheme(),
    intensity: config.intensity,
    cornerRadius: config.cornerRadius,
    frostRadius: config.frostRadius,
    frostInset: config.frostInset,
    frostAlpha: config.frostAlpha,
    settingsButton: config.settingsButton !== false,
    // 隐藏状态存在 localStorage 里：和 1.0.0 同一个 key，升级后用户点过的 Hide 仍然算数。
    storageKey: HIDDEN_KEY,
    // 点过 Hide 之后不出现 Show 按钮，只能在设置里用开关恢复。
    restoreChip: false,
    onSettingsChange: handleSettingsChange,
  };
}

function applyConfig() {
  for (const fx of live) {
    // 引擎遇到不认识的季节名会抛错，这里兜底成「自动」。
    fx.setSeason(config.season || 'auto');
    fx.setTheme(effectiveTheme());
    fx.setIntensity(config.intensity);
    fx.setCornerRadius(config.cornerRadius);
    fx.setFrost({ radius: config.frostRadius, inset: config.frostInset, alpha: config.frostAlpha });
    fx.setSettingsButton(config.settingsButton !== false);
    fx.setZIndex(config.zIndex);
  }
}

function setEnabled(on) {
  for (const fx of live) {
    if (on) fx.show();
    else fx.hide();
  }
  for (const fn of [...listeners]) fn(config);
}

/** 右键菜单里的「隐藏」：等价于点 Hide 按钮（隐藏 + 记住「以后不再出现 Hide」）。 */
function dismissAll() {
  for (const fx of live) fx.dismiss();
  for (const fn of [...listeners]) fn(config);
}

/**
 * 天空带挂在 composer 的 seat 上（卡片和宿主任务 / 接管面板的共同祖先），并用负 z-index
 * 钻到面板下面 —— 这样宿主的每个面板都画在特效之上，不会被飘落的粒子挡住。
 */
function resolveSkyHost(card) {
  return card.closest(SEAT) || card.parentElement || card;
}

/** 空白新会话页的兜底挂载（保留 1.0.0 的做法：扫 DOM + 往宿主节点里挂）。 */
function mountFallback() {
  for (const card of document.querySelectorAll(CARD)) {
    // 有会话的卡片里有官方 overlay 锚点 —— 那种卡片由槽位条目负责，这里必须跳过，
    // 否则同一个输入框会挂两份特效。
    if (card.querySelector(OVERLAY)) continue;
    const existing = fallback.get(card);
    if (existing && card.isConnected) continue;
    if (existing) {
      try {
        existing.destroy();
      } catch {
        /* ignore */
      }
      live.delete(existing);
      fallback.delete(card);
    }
    try {
      const fx = SeasonalTouches.mount(
        resolveSkyHost(card),
        Object.assign(engineOptions(), { card, ridgeBox: card, input: INPUT }),
      );
      fallback.set(card, fx);
      live.add(fx);
    } catch (error) {
      console.warn('[seasonal-touches] mount failed', error);
    }
  }
  for (const [card, fx] of [...fallback]) {
    if (!card.isConnected) {
      try {
        fx.destroy();
      } catch {
        /* ignore */
      }
      live.delete(fx);
      fallback.delete(card);
    }
  }
  publishDebug();
}

/* ------------------------------------------------------------------ *
 * 会话输入框：官方槽位条目
 * ------------------------------------------------------------------ */

/**
 * conversation.input.overlay 的条目。
 *
 * 宿主把它渲染在输入框卡片内部的 .overlayAnchor 里（position:absolute; inset:0 0 auto; height:0，
 * 也就是贴着卡片顶边、宽度等于卡片的一个 0 高度锚点）。所以：
 *   - 天空画布往上伸出 above 像素，正好是卡片上方的天空带；
 *   - 霜层用宿主的卡片做几何来源（量它的宽高和圆角），铺满卡片；
 *   - Hide / ⚙ 挂在卡片右上角外侧。
 *
 * 层级（这是最容易出错的地方，README 里也写了结论）：
 *   - 天空层 z-index:-1。卡片本身不是层叠上下文，所以这个负值会「逃」到最近的层叠上下文
 *     （active 阶段是 sticky + z-index:9 的 composer seat）里，排在最底下那一层：
 *     画在 seat 自己的背景之上、宿主的任务面板和卡片之下 —— 面板不会被粒子挡住。
 *   - 霜层不设 z-index。锚点是卡片的第一个子元素，于是霜层紧跟在卡片背景之后绘制，
 *     文字（宿主把它放在 position:relative 的 .grow 里）和工具栏行（见 CSS 里的层级补丁）都画在霜层之上。
 *
 * props 来自官方：useInput（草稿文本）、useContextMenu（右键菜单触发属性）、sessionId。
 */
function ComposerEffects(props) {
  const { useInput, useContextMenu, sessionId } = props;
  // useRef 拿到的对象在组件整个生命周期里是同一个，{ current } 会指向最新的 DOM 节点。
  // 引擎的「外部 DOM 模式」需要这些节点，所以用 ref 把它们交出去。
  const rootRef = React.useRef(null);
  const skyRef = React.useRef(null);
  const skyCanvasRef = React.useRef(null);
  const frostRef = React.useRef(null);
  const frostCanvasRef = React.useRef(null);
  const btnRef = React.useRef(null);
  const gearRef = React.useRef(null);
  const fxRef = React.useRef(null);

  // 打字联动：官方 useInput(selector) 从输入框状态里选出草稿文本。
  // 不再去读 [data-composer-input] 的 DOM 文本长度（那会依赖宿主的内部结构）。
  const draft = useInput((state) => state.draft) || '';

  // 右键菜单：官方 useContextMenu() 返回 { getTriggerProps }，展开到触发元素上，
  // 它会处理右键 / Shift+F10 / ContextMenu 键，并调用宿主自己的菜单。
  // 第二个参数里的 tabIndex:-1 是为了不给这条装饰性的触发条多加一个 Tab 停靠点。
  const menu = typeof useContextMenu === 'function' ? useContextMenu() : null;
  const triggerProps = menu
    ? menu.getTriggerProps({ kind: MENU_KIND, value: { sessionId: sessionId === undefined ? null : sessionId } }, { tabIndex: -1 })
    : {};

  // 挂载 / 卸载引擎。空依赖数组 = 只在挂载时跑一次、卸载时跑一次清理。
  React.useEffect(() => {
    const root = rootRef.current;
    // 从我们自己的节点往上找一次宿主卡片，只读它的几何，不改它。
    const card = root && root.closest(CARD);
    if (!card) return undefined;
    const fx = SeasonalTouches.mount(
      root,
      Object.assign(engineOptions(), {
        // 外部 DOM 模式：这些节点由 React 渲染，引擎只负责画。
        dom: {
          sky: skyRef.current,
          skyCanvas: skyCanvasRef.current,
          btn: btnRef.current,
          gear: gearRef.current,
          cardWrap: frostRef.current,
          cardCanvas: frostCanvasRef.current,
          card,
        },
        card,
        ridgeBox: card,
        // 'auto' = 不写 z-index（见上面的层级说明）。
        overlayZ: 'auto',
        // ⚙ 始终交给引擎接管（它负责悬停显示）；配置里关掉时由下面的 setSettingsButton 隐藏。
        settingsButton: true,
        // 右键菜单交给官方 useContextMenu，引擎不要自绘。
        contextMenu: false,
        // 打字联动走 useInput，不要让引擎去扫输入框。
        input: null,
      }),
    );
    fxRef.current = fx;
    live.add(fx);
    // 挂载时草稿可能已经有字：直接落到对应的融化程度，不要再播一遍融化动画。
    fx.setTextLength(draft.length, true);
    fx.setSettingsButton(config.settingsButton !== false);
    publishDebug();
    return () => {
      live.delete(fx);
      fxRef.current = null;
      // destroy 只停循环、摘监听器；节点留给 React 卸载（见引擎 destroy 的注释）。
      fx.destroy();
      publishDebug();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 草稿变化时把新长度喂给引擎：打字融霜、清空吹雪都靠它。
  React.useEffect(() => {
    const fx = fxRef.current;
    if (fx) fx.setTextLength(draft.length);
  }, [draft]);

  // 按钮的 data-show / 行内样式由引擎维护（悬停时才出现），所以这里不传这些属性，
  // React 也就不会在重渲染时把它们改回去。
  return React.createElement(
    'div',
    { className: 'st-st-root', ref: rootRef },
    React.createElement('div', { className: 'st-st-sky', ref: skyRef }, React.createElement('canvas', { ref: skyCanvasRef })),
    React.createElement('div', Object.assign({ className: 'st-st-ridge-hit' }, triggerProps)),
    React.createElement(
      'button',
      { className: 'st-st-hide', ref: btnRef, type: 'button', 'aria-label': 'Hide Seasonal Touches', title: 'Hide Seasonal Touches' },
      React.createElement('span'),
      React.createElement('span', { className: 'st-st-x' }, '✕'),
    ),
    React.createElement(
      'button',
      { className: 'st-st-gear', ref: gearRef, type: 'button', 'aria-label': 'Seasonal touches settings', title: 'Seasonal touches settings' },
      '⚙',
    ),
    React.createElement('div', { className: 'st-st-card', ref: frostRef }, React.createElement('canvas', { ref: frostCanvasRef })),
  );
}

/* ------------------------------------------------------------------ *
 * 右键菜单（官方 contextMenus 服务）
 * ------------------------------------------------------------------ */

const SEASON_ITEMS = [
  ['auto', '自动'],
  ['spring', '春'],
  ['summer', '夏'],
  ['autumn', '秋'],
  ['winter', '冬'],
];
const THEME_ITEMS = [
  ['auto', '自动'],
  ['dark', '深色'],
  ['light', '浅色'],
];
const INTENSITY_ITEMS = [
  [0.6, '轻'],
  [1, '标准'],
  [1.6, '浓'],
];
const LAYER_ITEMS = [
  [-1, '画在任务面板下面'],
  [1, '画在任务面板上面'],
];

/**
 * 菜单项。resolve() 每次打开菜单时都会调用，所以这里直接读当前配置，
 * 当前项带一个对勾图标（图标组件通过 contextMenu.icon 槽位注册）。
 */
function menuActions() {
  const check = { key: 'seasonal-touches.check' };
  const group = (items, current, prefix, apply) =>
    items.map(([value, text]) => ({
      id: `${prefix}.${value}`,
      label: text,
      ...(current === value ? { icon: check } : {}),
      run: () => apply(value),
    }));
  const update = (patch) => writeConfig(Object.assign({}, config, patch));
  return [
    { id: 'hide', label: '隐藏季节特效', run: () => dismissAll() },
    {
      id: 'season',
      label: '季节',
      separatorBefore: true,
      children: group(SEASON_ITEMS, config.season, 'season', (v) => update({ season: v })),
    },
    { id: 'theme', label: '主题配色', children: group(THEME_ITEMS, config.theme, 'theme', (v) => update({ theme: v })) },
    {
      id: 'intensity',
      label: '强度',
      children: group(INTENSITY_ITEMS, Number(config.intensity), 'intensity', (v) => update({ intensity: v })),
    },
    {
      id: 'layer',
      label: '图层',
      children: group(LAYER_ITEMS, Number(config.zIndex ?? -1) < 0 ? -1 : 1, 'layer', (v) => update({ zIndex: v })),
    },
  ];
}

/** contextMenu.icon 槽位的条目：菜单项上那个「当前」对勾。 */
function CheckIcon() {
  return React.createElement('span', { className: 'st-st-check', 'aria-hidden': 'true' }, '✓');
}

/* ------------------------------------------------------------------ *
 * 设置页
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
      children: Segmented({ label: '季节', options: SEASON_ITEMS, value: cfg.season, onChange: (v) => update({ season: v }) }),
    }),
    Row({
      title: '主题配色',
      desc: '自动 = 跟随 DSH 的深浅色',
      children: Segmented({ label: '主题配色', options: THEME_ITEMS, value: cfg.theme, onChange: (v) => update({ theme: v }) }),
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
 * 插件入口
 * ------------------------------------------------------------------ */

/** ctx.slots.inject 返回的释放器在不同版本里可能是函数，也可能是 { dispose }。 */
function disposeOf(handle) {
  return () => {
    if (typeof handle === 'function') handle();
    else if (handle && typeof handle.dispose === 'function') handle.dispose();
  };
}

function apply(ctx, patchConfig) {
  config = readConfig(patchConfig);

  ctx.effect(() => installStyles(), 'seasonal-touches: stylesheet');

  ctx.effect(() => watchTheme(() => applyConfig()), 'seasonal-touches: theme');

  // 空白新会话页兜底：官方槽位不渲染，只能继续扫 DOM 找没有 overlay 锚点的卡片。
  ctx.effect(() => {
    mountFallback();
    let timer = 0;
    const schedule = () => {
      if (!timer) {
        timer = setTimeout(() => {
          timer = 0;
          mountFallback();
        }, 150);
      }
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    const interval = setInterval(mountFallback, 1200);
    const unsub = subscribe(applyConfig);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      clearInterval(interval);
      unsub();
      for (const fx of [...live]) {
        try {
          fx.destroy();
        } catch {
          /* ignore */
        }
      }
      live.clear();
      fallback.clear();
      globalThis.__dshSeasonalTouches = [];
      // 引擎自己的样式表是全局的（所有实例共用一张），它不会在 destroy 时摘掉；
      // 插件卸载时由这里收尾，下次挂载会重新注入。
      const engineStyle = document.getElementById(SeasonalTouches.STYLE_ID);
      if (engineStyle && engineStyle.parentNode) engineStyle.parentNode.removeChild(engineStyle);
    };
  }, 'seasonal-touches: blank-session composer (DOM fallback)');

  // 设置页（一直走官方槽位）。
  ctx.effect(() => {
    const dispose = ctx.slots.inject('settings.section', () =>
      ctx.slots.register({ name: 'settings.section', id: 'seasonal-touches', order: 80, label: '季节特效' }, SettingsPage),
    );
    return disposeOf(dispose);
  }, 'seasonal-touches: settings section');

  // 有会话的输入框：官方槽位。inject 会在宿主声明这个槽位的每段生命周期里重新注册。
  ctx.effect(() => {
    const dispose = ctx.slots.inject('conversation.input.overlay', () =>
      ctx.slots.register({ name: 'conversation.input.overlay', id: 'seasonal-touches', order: 0, label: '季节特效' }, ComposerEffects),
    );
    return disposeOf(dispose);
  }, 'seasonal-touches: composer overlay');

  // 右键菜单：官方 contextMenus 服务。用 ctx.get 软依赖 —— 服务不在时只是没有右键菜单，
  // 特效本身照常工作（写死 inject 的话服务缺失会让整个插件不激活）。
  const menus = typeof ctx.get === 'function' ? ctx.get('contextMenus') : undefined;
  if (menus && typeof menus.register === 'function') {
    ctx.effect(
      () => menus.register({ id: 'seasonal-touches', target: MENU_KIND, order: 0, resolve: () => menuActions() }),
      'seasonal-touches: context menu',
    );
    ctx.effect(() => {
      const dispose = ctx.slots.inject('contextMenu.icon', () =>
        ctx.slots.register({ name: 'contextMenu.icon', key: 'seasonal-touches.check' }, CheckIcon),
      );
      return disposeOf(dispose);
    }, 'seasonal-touches: context menu icon');
  }
}

exports.inject = ['slots'];
exports.apply = apply;
