const DEFAULTS = {
  enabled: true,
  engine: '18',
  lang: 'en',
  autoMove: false,
  bulletMode: false,
  humanMode: false,
  targetElo: 1800,
  arrowColor: '#00dc82',
  multiPv2: false,
  multiPv3: false,
  showThreat: false,
  evalBar: false,
  squareHighlight: false,
  liveStream: false,
  endgameTurbo: false,
  soundPing: false,
  premoveBeta: false,
  humanizeDelay: false,
  brilliantMode: false,
  complexMode: false,
  moveBadges: true,
  threatHeatmap: false,
  evalSparkline: false,
  wdlHud: false,
  neonGlow: true,
  movetimeMs: 350,
  depth: 0,
  showEval: true
};

const I18N = {
  en: {
    tabCore: 'Core',
    tabEngine: 'Engine',
    tabPro: 'Pro Lab',
    tabCreative: 'Creative',
    enabled: 'Enabled (Alt+X)',
    engine: 'Engine',
    lang: 'Language',
    autoMove: 'Auto-move',
    bulletMode: 'Bullet mode',
    showEval: 'Show Eval',
    arrowColor: 'Arrow color',
    humanMode: 'Anti-ban / Humanizer',
    targetElo: 'Target Elo',
    movetime: 'Movetime (ms)',
    depth: 'Fixed Depth (0 = time)',
    multiPv2: 'MultiPV (2 arrows)',
    multiPv3: 'MultiPV (3 arrows)',
    showThreat: 'Opponent reply',
    evalBar: 'Vertical Eval Bar',
    squareHighlight: 'Square highlight',
    liveStream: 'Live stream depth',
    endgameTurbo: 'Endgame depth 14',
    soundPing: 'Mate sound ping',
    premoveBeta: 'Auto-premove',
    humanizeDelay: 'Auto-move jitter',
    brilliantMode: 'Brilliant Mode',
    complexMode: 'Hard / Complex Mode',
    moveBadges: 'Chess.com Move Badges',
    threatHeatmap: 'Tactical Heatmap',
    evalSparkline: 'Eval Sparkline Graph',
    wdlHud: 'Win / Draw / Loss %',
    neonGlow: 'Neon Cyber Glow',
    panicHint: 'Stealth Panic: Alt+H hides overlay instantly',
    help: 'Help / About'
  },
  ru: {
    tabCore: 'Основное',
    tabEngine: 'Движок',
    tabPro: 'Pro-лаб',
    tabCreative: 'Креатив',
    enabled: 'Включено (Alt+X)',
    engine: 'Движок',
    lang: 'Язык',
    autoMove: 'Автоход',
    bulletMode: 'Режим пули',
    showEval: 'Показывать оценку',
    arrowColor: 'Цвет стрелки',
    humanMode: 'Анти-бан / Хьюманайзер',
    targetElo: 'Целевой Elo',
    movetime: 'Время хода (мс)',
    depth: 'Глубина (0 = время)',
    multiPv2: 'MultiPV (2 стрелки)',
    multiPv3: 'MultiPV (3 стрелки)',
    showThreat: 'Ответ соперника',
    evalBar: 'Шкала оценки (бар)',
    squareHighlight: 'Подсветка клеток',
    liveStream: 'Стриминг глубины',
    endgameTurbo: 'Эндшпиль глубина 14',
    soundPing: 'Звук при мате',
    premoveBeta: 'Авто-премув',
    humanizeDelay: 'Рандом-задержка',
    brilliantMode: 'Бриллиантовый режим',
    complexMode: 'Сложный режим',
    moveBadges: 'Значки ходов (!! ! ★ ?? )',
    threatHeatmap: 'Тепловая карта угроз',
    evalSparkline: 'График оценки (Sparkline)',
    wdlHud: 'Шансы Win / Draw / Loss',
    neonGlow: 'Неоновое свечение',
    panicHint: 'Стелс-паника: Alt+H мгновенно скрывает оверлей',
    help: 'Справка о программе'
  },
  es: {
    tabCore: 'Principal',
    tabEngine: 'Motor',
    tabPro: 'Pro Lab',
    tabCreative: 'Creativo',
    enabled: 'Activado (Alt+X)',
    engine: 'Motor',
    lang: 'Idioma',
    autoMove: 'Auto-jugada',
    bulletMode: 'Modo bala',
    showEval: 'Mostrar eval',
    arrowColor: 'Color de flecha',
    humanMode: 'Anti-ban / Humanizador',
    targetElo: 'Elo objetivo',
    movetime: 'Tiempo (ms)',
    depth: 'Profundidad (0 = tiempo)',
    multiPv2: 'MultiPV (2 flechas)',
    multiPv3: 'MultiPV (3 flechas)',
    showThreat: 'Respuesta rival',
    evalBar: 'Barra de eval',
    squareHighlight: 'Resaltar casillas',
    liveStream: 'Profundidad en vivo',
    endgameTurbo: 'Final profundidad 14',
    soundPing: 'Sonido de mate',
    premoveBeta: 'Auto-premove',
    humanizeDelay: 'Retardo aleatorio',
    brilliantMode: 'Modo Brillante',
    complexMode: 'Modo Complejo / Difícil',
    moveBadges: 'Insignias Chess.com',
    threatHeatmap: 'Mapa de calor táctico',
    evalSparkline: 'Gráfico de eval',
    wdlHud: 'Probabilidades W / D / L',
    neonGlow: 'Brillo Neón Cyber',
    panicHint: 'Pánico Sigilo: Alt+H oculta el overlay',
    help: 'Ayuda / Info'
  }
};

const CHECKBOX_KEYS = [
  'enabled',
  'autoMove',
  'bulletMode',
  'humanMode',
  'showEval',
  'multiPv2',
  'multiPv3',
  'showThreat',
  'evalBar',
  'squareHighlight',
  'liveStream',
  'endgameTurbo',
  'soundPing',
  'premoveBeta',
  'humanizeDelay',
  'brilliantMode',
  'complexMode',
  'moveBadges',
  'threatHeatmap',
  'evalSparkline',
  'wdlHud',
  'neonGlow'
];

const engineEl = document.getElementById('engine');
const langEl = document.getElementById('lang');
const arrowColorEl = document.getElementById('arrowColor');
const targetEloEl = document.getElementById('targetElo');
const targetEloValEl = document.getElementById('targetEloVal');
const movetimeEl = document.getElementById('movetime');
const movetimeValEl = document.getElementById('movetimeVal');
const depthEl = document.getElementById('depth');
const depthValEl = document.getElementById('depthVal');
const verBadgeEl = document.getElementById('verBadge');

const manifest = chrome.runtime.getManifest();
verBadgeEl.textContent = `v${manifest.version}`;

function applyLang(lang) {
  const dict = I18N[lang] || I18N.en;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) el.textContent = dict[key];
  });
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.getAttribute('data-tab');
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    const panel = document.getElementById(`tab-${target}`);
    if (panel) panel.classList.add('active');
  });
});

document.querySelectorAll('.swatch').forEach((sw) => {
  sw.addEventListener('click', () => {
    const col = sw.getAttribute('data-color');
    if (!col) return;
    arrowColorEl.value = col;
    chrome.storage.local.set({ arrowColor: col });
  });
});

chrome.storage.local.get(DEFAULTS, (cfg) => {
  for (const key of CHECKBOX_KEYS) {
    const el = document.getElementById(key);
    if (el) el.checked = Boolean(cfg[key]);
  }
  engineEl.value = cfg.engine;
  langEl.value = cfg.lang;
  arrowColorEl.value = cfg.arrowColor;
  targetEloEl.value = cfg.targetElo;
  targetEloValEl.textContent = cfg.targetElo;
  movetimeEl.value = cfg.movetimeMs;
  movetimeValEl.textContent = cfg.movetimeMs;
  depthEl.value = cfg.depth;
  depthValEl.textContent = cfg.depth;
  applyLang(cfg.lang);
});

for (const key of CHECKBOX_KEYS) {
  const el = document.getElementById(key);
  if (el) {
    el.addEventListener('change', () => chrome.storage.local.set({ [key]: el.checked }));
  }
}

engineEl.addEventListener('change', () => chrome.storage.local.set({ engine: engineEl.value }));
arrowColorEl.addEventListener('input', () => chrome.storage.local.set({ arrowColor: arrowColorEl.value }));
langEl.addEventListener('change', () => {
  const lang = langEl.value;
  applyLang(lang);
  chrome.storage.local.set({ lang });
});

targetEloEl.addEventListener('input', () => {
  const val = Number(targetEloEl.value);
  targetEloValEl.textContent = val;
  chrome.storage.local.set({ targetElo: val });
});

movetimeEl.addEventListener('input', () => {
  const val = Number(movetimeEl.value);
  movetimeValEl.textContent = val;
  chrome.storage.local.set({ movetimeMs: val });
});

depthEl.addEventListener('input', () => {
  const val = Number(depthEl.value);
  depthValEl.textContent = val;
  chrome.storage.local.set({ depth: val });
});

document.getElementById('openHelp').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('help.html') });
});
