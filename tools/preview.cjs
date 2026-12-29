// Draws the panel in a browser straight from its source, since the app's own window cannot be looked at
// while working on it. Not part of the mod: nothing in hooks/ imports it.
//
//   node tools/preview.cjs            then open http://127.0.0.1:8766/?s=typowy,agenci
//
// s: states to draw (see STATES) · c: the pane's width in cells · t: dark or light · g: a, b or c, three
// guesses at the sizes the app keeps to itself. · at: seconds into the animations to stop them at. /frames?s=typowy&at=0,0.5,1 stops the picture's animation.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

/** TypeScript: installed beside this file or for every project, else the copy inside VS Code. */
function typescript() {
  const inside = 'resources/app/extensions/node_modules/typescript/lib/typescript.js'
  const places = [
    'typescript',
    `/Applications/Visual Studio Code.app/Contents/${inside.replace('resources', 'Resources')}`,
    path.join(process.env.LOCALAPPDATA ?? '', 'Programs/Microsoft VS Code', inside),
    path.join(process.env.ProgramFiles ?? '', 'Microsoft VS Code', inside),
    path.join('/usr/share/code', inside),
  ]
  for (const place of places) {
    try {
      return require(place)
    } catch {
      // Not there.
    }
  }
  console.error('TypeScript not found. Run: npm install --no-save typescript')
  process.exit(1)
}
const ts = typescript()

const HOOKS = path.join(__dirname, '..', 'hooks')
const flat = list => list.flat(9).filter(x => x !== null && x !== undefined && x !== false && x !== true)
globalThis.h = (type, props, ...kids) =>
  typeof type === 'function' ? type({ ...props, children: flat(kids) }) : { type, props, children: flat(kids) }
globalThis.Fragment = ({ children }) => children
const element = type => ({ children, ...props }) => ({ type, props, children: children ?? [] })
const ui = Object.fromEntries(['Box', 'Text', 'Button', 'Progress', 'Svg', 'Markdown'].map(type => [type, element(type)]))

function load() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-'))
  for (const file of fs.readdirSync(HOOKS).filter(name => /\.tsx?$/.test(name) && !/register/.test(name))) {
    const { outputText } = ts.transpileModule(fs.readFileSync(path.join(HOOKS, file), 'utf8'), {
      fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'Fragment' },
    })
    fs.writeFileSync(path.join(dir, file.replace(/\.tsx?$/, '.js')), outputText)
  }
  const modules = { ...require(path.join(dir, 'view.js')), ...require(path.join(dir, 'talk.js')) }
  fs.rmSync(dir, { recursive: true, force: true })

  return modules
}

const NOW = Date.parse('2026-12-22T19:57:00Z')
const limits = (five, week) => [
  { key: 'five_hour', label: '5 godzin', percent: five, resetsAt: Date.parse('2026-12-23T00:00:00Z'), lengthMs: 5 * 3.6e6 },
  { key: 'seven_day', label: 'Tydzień', percent: week, resetsAt: Date.parse('2026-12-29T14:00:00Z'), lengthMs: 7 * 8.64e7 },
]
const agent = (id, title, model, effort, status, more) => ({ id, title, type: 'general-purpose', model, effort, status, startedAt: Number(id), days: {}, ...more })
const spent = (tokens, at = NOW) => ({ endedAt: at, days: { [new Date(at).toLocaleDateString('sv')]: tokens } })
const AGENTS = [
  agent('1', 'Przegląd modułu logowania', 'claude-opus-5-6', 'high', 'running', spent(128400)),
  agent('2', 'Budowanie i sprawdzenie typów w całym projekcie', 'claude-sonnet-5-6', 'medium', 'running', spent(86200)),
  agent('3', 'Szukanie duplikatów', 'claude-haiku-5-5', undefined, 'running', { ...spent(23900), doing: 'Czyta pliki w src/utils' }),
  agent('4', 'Dokumentacja API', 'claude-opus-5-6', 'xhigh', 'done', spent(212700, NOW - 6e5)),
  agent('5', 'Testy modułu płatności', 'claude-sonnet-5-6', 'low', 'failed', spent(31500, NOW - 9e5)),
  agent('6', 'Porządki w stylach', 'claude-sonnet-5-6', 'medium', 'done', spent(58300, NOW - 8.64e7)),
]
const COMMANDS = [
  { id: 'c1', agentId: '1', title: 'Uruchom testy jednostkowe', shell: 'bash' },
  { id: 'c2', agentId: '2', title: 'npm run build', shell: 'bash' },
  { id: 'c3', agentId: '2', title: 'Sprawdź typy', shell: 'bash' },
]
const base = {
  now: NOW, overhead: { tools: 47167, rules: 24992 }, plan: 'Max', tasks: [], agents: [], isListOpen: true, areTasksOpen: true, areAllTasksShown: false, isEndedOpen: true, isAllShown: false, isAllEndedShown: false, live: { agents: [], commands: [] },
  folder: '/praca/sklep-internetowy', model: 'claude-opus-5-6', effort: 'max', permissionMode: 'auto', remote: 'off',
  isWorking: false, isRefreshing: false, refreshedAt: NOW, context: { used: 345120, size: 1e6, before: 0 }, limits: limits(22, 17), columns: 36,
}
const git = { branch: 'main', files: 3, added: 42, removed: 7 }
const shell = { id: 's1', kind: 'shell', title: 'Symulacja Monte Carlo', isRunning: true }
const old = { id: 's0', kind: 'shell', title: 'Pobranie zależności', isRunning: false, endedAt: NOW - 1.2e6 }
const many = (count, status, first) => Array.from({ length: count }, (_, i) => agent(String(first + i), `Zadanie numer ${i + 1}`, 'claude-opus-5-6', 'high', status, spent(20000 + i * 1000, NOW - i * 6e6)))
const busy = { ...base, context: { used: 402300, size: 1e6, before: 395000 }, limits: limits(31, 18), isWorking: true, agents: AGENTS, live: { agents: ['1', '2', '3'], commands: COMMANDS }, tasks: [shell, old] }
const LINES = [
  { kind: 'asked', text: 'Przejrzyj moduł logowania w src/auth i znajdź błędy w obsłudze sesji. Uruchom testy i opisz, co trzeba poprawić, z odwołaniami do plików i linii.' },
  { kind: 'said', text: 'Zaczynam od struktury modułu i testów.' },
  { kind: 'did', tool: 'Glob', text: 'src/auth/**/*.ts', isFailed: false },
  { kind: 'did', tool: 'Read', text: 'session.ts', isFailed: false },
  { kind: 'did', tool: 'Bash', text: 'Uruchom testy jednostkowe', isFailed: true },
  { kind: 'said', text: 'Dwa testy nie przechodzą. Token jest odświeżany **po** sprawdzeniu ważności, w `session.ts:48`, więc wygasła sesja przechodzi dalej.' },
  { kind: 'did', tool: 'Read', text: 'refresh.ts', isFailed: false },
]
const STATES = {
  typowy: base,
  agenci: busy,
  zwinieci: { ...busy, isListOpen: false, areTasksOpen: false, isEndedOpen: false },
  duzo: { ...busy, agents: [...many(9, 'running', 20), ...many(16, 'done', 40)] },
  wszystkie: { ...busy, isAllShown: true, isAllEndedShown: true, agents: [...many(9, 'running', 20), ...many(16, 'done', 40)] },
  widok: { ...busy, viewed: '1' },
  windows: { ...busy, folder: 'C:\\praca\\sklep-internetowy', live: { ...busy.live, commands: COMMANDS.map(one => ({ ...one, shell: 'PowerShell' })) }, tasks: [{ ...shell, shell: 'PowerShell' }] },
  rozmowa: { ...busy, talk: { agentId: '1', lines: LINES } },
  bezrozmowy: { ...busy, talk: { agentId: '5', lines: [], isGone: true } },
  zadania: { ...base, context: { used: 782400, size: 1e6, before: 770000 }, limits: limits(71, 46), isWorking: true, git, remote: 'on', tasks: [shell, { ...shell, id: 's2', title: 'Pobranie zależności', isRunning: false }] },
  wasko: { ...busy, columns: 32, note: 'Aplikacja nie otworzyła okienka „Terminal”.' },
  szeroko: { ...busy, columns: 100, git },
  pusty: { ...base, context: { before: 0, size: 1e6 }, limits: [], plan: undefined, refreshedAt: undefined, isRefreshing: true, remote: 'unknown', model: undefined, effort: undefined, permissionMode: undefined },
  karta: { ...base, columns: 30, isCard: true },
}

const GUESS = {
  a: { cell: [8, 20], step: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 }, font: { caption: 11, footnote: 12, body: 14, heading: 16, title: 20 }, button: 'height:26px;padding:0 10px;border:1px solid var(--line2);background:var(--btn);border-radius:7px;font-size:13px' },
  b: { cell: [7.4, 18], step: { xs: 2, sm: 6, md: 10, lg: 14, xl: 20 }, font: { caption: 11, footnote: 12, body: 13, heading: 15, title: 18 }, button: 'height:22px;padding:0 6px;border:0;background:transparent;border-radius:6px;font-size:13px' },
  c: { cell: [8.8, 22], step: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 }, font: { caption: 12, footnote: 13, body: 15, heading: 18, title: 22 }, button: 'height:30px;padding:0 12px;border:1px solid var(--line2);background:var(--btn);border-radius:8px;font-size:14px' },
}
const PALETTE = {
  dark: { page: '#0f1512', bg: '#1b2620', fg: '#e8f0e4', dim: '#a9b7a7', line: '#34423a', line2: '#3f4e45', btn: '#ffffff0d', success: '#57a562', warning: '#d6a24c', error: '#dd6b5a' },
  light: { page: '#dfe6dc', bg: '#f3f8f0', fg: '#18241a', dim: '#55655a', line: '#d5dfd2', line2: '#c6d2c4', btn: '#00000008', success: '#3a8a4b', warning: '#a8731a', error: '#b5483a' },
}
const KEY = { promptBorder: 'var(--line)', text: 'var(--fg)', success: 'var(--success)', warning: 'var(--warning)', error: 'var(--error)' }
const color = c => KEY[c] ?? c
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')

function drawer(G, at) {
  const still = svg => (at === null ? svg : svg.replace('</svg>', `<style>*{animation-delay:-${Number(at)}s !important;animation-play-state:paused !important}</style></svg>`))
  const space = (v, axis) => (typeof v === 'number' ? v * G.cell[axis] : G.step[v])
  const size = (v, axis) => (typeof v === 'number' ? `${v * G.cell[axis]}px` : v)
  const box = p => {
    const s = ['display:flex', `flex-direction:${p.flexDirection ?? 'row'}`, 'min-width:0']
    for (const [name, value] of [['align-items', p.alignItems], ['justify-content', p.justifyContent], ['flex-wrap', p.flexWrap], ['flex-shrink', p.flexShrink], ['flex-grow', p.flexGrow]]) if (value !== undefined) s.push(`${name}:${value}`)
    const gaps = { 'row-gap': [p.rowGap ?? p.gap, 1], 'column-gap': [p.columnGap ?? p.gap, 0], 'padding-left': [p.paddingLeft ?? p.paddingX ?? p.padding, 0], 'padding-right': [p.paddingRight ?? p.paddingX ?? p.padding, 0], 'padding-top': [p.paddingTop ?? p.paddingY ?? p.padding, 1], 'padding-bottom': [p.paddingBottom ?? p.paddingY ?? p.padding, 1] }
    for (const [name, [value, axis]] of Object.entries(gaps)) if (value !== undefined) s.push(`${name}:${space(value, axis)}px`)
    if (p.width !== undefined) s.push(`width:${size(p.width, 0)}`)
    if (p.height !== undefined) s.push(`height:${size(p.height, 1)};flex-shrink:0`)
    if (p.backgroundColor) s.push(`background:${color(p.backgroundColor)}`)
    return s.join(';')
  }
  const words = p => {
    const s = []
    if (p.size) s.push(`font-size:${G.font[p.size]}px;line-height:1.4`)
    if (p.weight) s.push(`font-weight:${{ regular: 400, medium: 500, semibold: 600, bold: 700 }[p.weight]}`)
    if (p.color) s.push(`color:${color(p.color)}`)
    else if (p.dimColor) s.push('color:var(--dim)')
    if (p.tabular) s.push('font-variant-numeric:tabular-nums')
    if (p.wrap && p.wrap !== 'wrap') s.push('white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;max-width:100%')
    if (p.maxLines) s.push(`display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${p.maxLines};overflow:hidden`)
    return s.join(';')
  }
  return function draw(node, inline = false) {
    if (typeof node !== 'object' || node === null) return esc(node ?? '')
    const p = node.props ?? {}
    const inner = i => node.children.map(kid => draw(kid, i)).join('')
    const holdsBox = node.children.some(kid => kid?.type === 'Box' || kid?.type === 'Svg')
    switch (node.type) {
      case 'Box': return `<div style="${box(p)}">${inner(false)}</div>`
      case 'Text': return inline ? `<span style="${words(p)}">${inner(true)}</span>` : `<div style="${words(p)}">${inner(true)}</div>`
      case 'Button': return p.plain && holdsBox
        ? `<button style="all:unset;display:block;cursor:pointer;min-width:0">${inner(false)}</button>`
        : `<button style="${G.button};color:var(--fg);font-family:inherit;flex-shrink:0;align-self:${p.key === 'to-main' ? 'flex-start' : 'auto'}">${node.children.length ? inner(true) : esc(p.label ?? '')}</button>`
      case 'Markdown': return `<div>${esc(p.text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code style="background:var(--btn);padding:1px 4px;border-radius:4px;font-size:12px">$1</code>')}</div>`
      case 'Svg': {
        const own = Number(/width="([\d.]+)"/.exec(p.source)[1])
        return `<img alt="" style="display:block;${p.width ? `width:${p.width}px;height:${p.height}px;flex-shrink:0` : `width:min(100%,${own}px);height:auto`}" src="data:image/svg+xml,${encodeURIComponent(still(p.source))}">`
      }
      default: return `<div style="color:red">${node.type}?</div>`
    }
  }
}

const act = Object.fromEntries(['show', 'switchRemote', 'stop', 'stopAgent', 'refresh', 'open', 'toMain', 'back', 'toggleAgents', 'toggleEnded', 'toggleAll', 'toggleAllEnded', 'toggleTasks', 'toggleAllTasks'].map(name => [name, () => {}]))
http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    const q = url.searchParams
    const G = GUESS[q.get('g') ?? 'a']
    const C = PALETTE[q.get('t') ?? 'dark']
    res.setHeader('content-type', 'text/html; charset=utf-8')
    try {
      const view = load()
      const draw = drawer(G, q.get('at'))
      const tree = name => {
        const { columns, isCard, viewed, ...board } = STATES[name]
        const cells = Number(q.get('c') ?? columns)
        const drawn = isCard
          ? view.glance(ui, board, cells)
          : board.talk
            ? view.conversation(ui, board.talk, board.agents.find(one => one.id === board.talk.agentId), act)
            : view.panel(ui, board, act, cells, viewed)
        return { drawn, cells }
      }
      if (url.pathname === '/frames') {
        const find = node => (node?.type === 'Svg' ? node : (node?.children ?? []).map(find).find(Boolean))
        const svg = find(tree(q.get('s') ?? 'typowy').drawn).props.source.replace(/width="\d+" height="\d+"/, 'style="width:380px;display:block"')
        const times = (q.get('at') ?? '0,0.3,0.6,0.9,1.2,1.6,2.4,4').split(',').map(Number)
        return res.end(`<!doctype html><body style="margin:0;padding:16px;background:${C.bg};color:${C.dim};font:12px sans-serif;display:grid;grid-template-columns:380px 380px;gap:22px 40px">${times.map(t => `<div data-t="${t}">${t} s${svg}</div>`).join('')}<script>for (const d of document.querySelectorAll('[data-t]')) for (const a of d.getAnimations({ subtree: true })) { a.pause(); a.currentTime = d.dataset.t * 1000 }</script>`)
      }
      const body = (q.get('s') ?? 'typowy,agenci').split(',').map(name => {
        const { drawn, cells } = tree(name)
        return `<section style="width:${cells * G.cell[0]}px">${draw(drawn)}</section>`
      }).join('')
      res.end(`<!doctype html><style>:root{${Object.entries(C).map(([k, v]) => `--${k}:${v}`).join(';')}}body{margin:0;zoom:${q.get('z') ?? 1};background:var(--page);display:flex;gap:18px;align-items:flex-start;padding:14px;font-family:-apple-system,sans-serif;font-size:${G.font.body}px;line-height:${G.cell[1]}px;color:var(--fg)}section{background:var(--bg);flex-shrink:0;box-sizing:border-box;border-radius:8px;overflow:hidden}</style>${body}`)
    } catch (error) {
      res.end(`<pre>${esc(error.stack)}</pre>`)
    }
  })
  .listen(8766, '127.0.0.1', () => console.log('http://127.0.0.1:8766'))
