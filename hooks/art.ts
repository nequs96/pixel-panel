import type { Kind, Part } from '../types'
import type { Level } from './data'

// Pixel drawings for the panel. They have no background of their own and stand on the same thin bar
// that the limits use, so the picture belongs to the column it is in. The colors read on light and
// dark alike.

const BAR: Record<Level, string> = { calm: '#4f9d55', busy: '#c8923a', full: '#c9543f' }
const TRACK = '#8b9a86'

type Colors = Record<string, string>
const LEAF: Colors = { a: '#8cc65c', b: '#57a04b', c: '#357a46', t: '#7d5c44' }
const BIRCH: Colors = { a: '#b5d766', b: '#7fb750', c: '#4e8f48', t: '#8a6a4f' }
const FOX: Colors = { o: '#e5853f', d: '#bf6530', w: '#f7dcba', k: '#33241b', l: '#86604a' }
const SMALL: Record<'tools' | 'rules', Colors> = {
  tools: { a: '#dd6a48', b: '#b24b31', w: '#ffeedb', s: '#d8b98f' },
  rules: { a: '#7aa7e6', b: '#f0c552', w: '#ffffff', s: '#57a04b' },
}

const FIR_L = `
....a....
...aab...
...abb...
..aabbc..
...abb...
..aabbc..
.aaabbbc.
..aabbc..
.aaabbbc.
aaabbbbcc
.aaabbbc.
aaabbbbcc
....t....
....t....`
const FIR_M = `
...a...
..aab..
..abb..
.aabbc.
..abb..
.aabbc.
aaabbcc
.aabbc.
aaabbcc
...t...
...t...`
const FIR_S = `
..a..
.aab.
.abb.
aabbc
.abb.
aabbc
..t..
..t..`
const OAK_L = `
....aaa....
..aaaaabb..
.aaaaabbbb.
.aaabbbabb.
aaaabbaabbc
aaabbbbbbcc
.abbabbbcc.
.bbbbbbccc.
..bbccbcc..
....ttc....
....tt.....
....tt.....
...tttt....`
const OAK_M = `
...aaa...
.aaaabbb.
aaaabbbbc
aaabbabbc
aabbbbbcc
.bbbbbcc.
..bbccc..
...tt....
...tt....
...tt....`
const POPLAR = `
..a..
.aab.
.aab.
aaabb
aaabb
aabbc
aabbc
aabbc
.abc.
.bbc.
..t..
..t..`
const BUSH = `
..aab..
.aaabb.
aaabbbc
aabbbcc`

const MUSHROOM = `
..aaa..
.awaaa.
aaaawab
.bbbbb.
...s...
..sss..`
const FLOWER = `
..a..
.aaa.
aabaa
.aaa.
..s..
.ss..
..s..`

const TROT = `
..............o...o.
..............oo.oo.
..............ooooo.
..............okoko.
.oo..........ooooowk
oooo..oooooooooowww.
wooooooooooooooow...
wwoooooooooooooow...
.ww.dooooooooood....
....dd......dd......`
const LEGS = `
...l..l....l..l.....
...l..l....l..l.....`
const STRIDE = `
....ll......ll......
....ll......ll......`
const SIT = `
.......o...o..
.......oo.oo..
.......ooooo..
.......okoko..
......oooowwk.
......ooowww..
.....ooooww...
....ooooowww..
....oooooow...
...ooooooow...
...doooooo.o..
....ddoooll.l.`
const TAIL = `
.oo.
ooo.
wooo
wwoo
.www`

/** Trees from left to right: what stands where, for as wide a strip as a pane can be. */
const FOREST: readonly (readonly [string, Colors, number])[] = [
  [FIR_M, LEAF, 5], [OAK_M, BIRCH, 6], [FIR_L, LEAF, 7], [FIR_S, LEAF, 5], [OAK_L, LEAF, 8],
  [FIR_M, LEAF, 7], [BUSH, BIRCH, 5], [POPLAR, BIRCH, 4], [FIR_L, LEAF, 7], [OAK_M, LEAF, 7],
  [FIR_S, LEAF, 5], [FIR_M, LEAF, 5], [OAK_L, BIRCH, 9], [FIR_L, LEAF, 7], [BUSH, LEAF, 6],
  [FIR_M, LEAF, 5], [POPLAR, BIRCH, 5], [FIR_S, LEAF, 4],
]

/** Collects pixels by color and writes one path for each. */
function canvas() {
  const paths = new Map<string, string>()

  return {
    draw(art: string, x: number, y: number, colors: Colors, from = 0, to = 99) {
      art
        .slice(1)
        .split('\n')
        .forEach((row, down) => {
          if (down < from || down >= to) {
            return
          }
          for (const { 0: run, index = 0 } of row.matchAll(/([^.])\1*/g)) {
            const color = colors[run.charAt(0)] ?? '#000'
            const step = `M${x + index} ${y + down}h${run.length}v1h-${run.length}z`
            paths.set(color, `${paths.get(color) ?? ''}${step}`)
          }
        })

      return this
    },
    svg: () => [...paths].map(([color, d]) => `<path fill="${color}" d="${d}"/>`).join(''),
    /** The same pixels in one color: a silhouette. */
    shape: () => [...paths.values()].join(''),
  }
}

const rowsOf = (art: string): number => art.split('\n').length - 1
const widthOf = (art: string): number => art.split('\n')[1]?.length ?? 0

/** Where the trees stand: the top of the bar. There is a little sky above the tallest. */
const GROUND = 18
const HEIGHT = 20
const THICK = 1.5

const open = (width: number, height: number): string =>
  // Wider than any pane, since a surface draws a picture at its own width at most.
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 10}" height="${height * 10}" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">`

const rail = (width: number, y: number, end: number, level: Level): string =>
  `<g shape-rendering="auto"><rect y="${y}" width="${width}" height="${THICK}" rx="${THICK / 2}" fill="${TRACK}" fill-opacity=".26"/>${
    end <= 0 ? '' : `<rect class="fill" y="${y}" width="${Math.max(THICK, end).toFixed(1)}" height="${THICK}" rx="${THICK / 2}" fill="${BAR[level]}"/>`
  }</g>`

/** A thin bar, filled as far as a limit is used. `width` is in the strip's pixels, so both match. */
export const bar = (width: number, percent: number, level: Level): string =>
  `${open(width, THICK)}${rail(width, 0, (Math.min(100, percent) / 100) * width, level)}</svg>`

const ICONS: Record<Kind | 'free', readonly [string, Colors]> = {
  talk: [FIR_S, LEAF],
  tools: [MUSHROOM, SMALL.tools],
  rules: [FLOWER, SMALL.rules],
  free: [FIR_S, { a: TRACK, b: TRACK, c: TRACK, t: TRACK }],
}

/** The plant that stands for a part, for its row under the picture. */
export function icon(kind: Kind | 'free'): string {
  const [art, colors] = ICONS[kind]
  const x = Math.floor((8 - widthOf(art)) / 2)
  const drawn = canvas().draw(art, x, 8 - rowsOf(art), colors).svg()

  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 8 8" shape-rendering="crispEdges">${
    kind === 'free' ? `<g opacity=".45">${drawn}</g>` : drawn
  }</svg>`
}

/** The trees that fit a strip, spread so that the last one ends where the strip does. */
function row(width: number): { art: string; colors: Colors; x: number }[] {
  const trees: { art: string; colors: Colors; x: number }[] = []
  for (let x = 0, i = 0; ; i += 1) {
    const [art, colors, step] = FOREST[i % FOREST.length] ?? [FIR_S, LEAF, 5]
    if (x + widthOf(art) > width) {
      break
    }
    trees.push({ art, colors, x })
    x += step
  }
  const last = trees.at(-1)
  const spare = last === undefined ? 0 : width - last.x - widthOf(last.art)

  return trees.map((tree, i) => ({ ...tree, x: tree.x + Math.round((spare * i) / Math.max(1, trees.length - 1)) }))
}

const DOT = `
.aa.
aaaa
aaaa
.aa.`
const RING = `
.aa.
a..a
a..a
.aa.`

/** A light beside what runs in the background: hollow when nothing does. One that sums up others pulses. */
export function dot(isLit: boolean, isPulsing = false): string {
  const drawn = canvas().draw(isLit ? DOT : RING, 0, 0, { a: isLit ? '#5fb36a' : TRACK }).svg()

  return `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 4 4" shape-rendering="crispEdges">${
    isPulsing
      ? `<style>g{animation:pulse 1.6s steps(4) infinite}@keyframes pulse{0%,100%{opacity:1}50%{opacity:.3}}@media (prefers-reduced-motion:reduce){g{animation:none}}</style><g>${drawn}</g>`
      : drawn
  }</svg>`
}

export type Walk = {
  /** The strip's width in its own pixels. */
  width: number
  /** How full the window was when last drawn, and how full it is now: 0 to 1. */
  from: number
  to: number
  level: Level
  parts: readonly Part[]
  isWorking: boolean
}

/**
 * The context window as a line of trees on the bar that measures it. What is used stands in color,
 * what is free is a faint outline. The fox waits where the two meet, and trots while Claude works.
 */
export function strip({ width, from, to, level, parts, isWorking }: Walk): string {
  const end = Math.round(Math.min(1, Math.max(0, to)) * width)
  const start = Math.min(end, Math.round(Math.min(1, Math.max(0, from)) * width))
  const sum = parts.reduce((all, part) => all + part.tokens, 0)
  const share = (kind: Kind): number =>
    sum === 0 ? 0 : (parts.reduce((all, part) => (part.kind === kind ? all + part.tokens : all), 0) / sum) * end

  // Seconds for the walk from where it stood to where it is.
  const time = end === start ? 0 : Math.min(3, Math.max(0.6, (end - start) / 34))
  const delay = (x: number): number => (time === 0 ? 0 : Math.max(0, ((x - start) / Math.max(1, end - start)) * time - 0.1))
  const plant = (inside: string, x: number): string =>
    x <= start ? inside : `<g class="grow" style="animation-delay:${delay(x).toFixed(2)}s">${inside}</g>`

  // What is there from the start grows low: a flower for the instructions, a mushroom for the tools,
  // and more of each only where their share is wide enough. A part never goes without its plant.
  let meadow = ''
  let edge = 0
  for (const [kind, art, colors] of [['rules', FLOWER, SMALL.rules], ['tools', MUSHROOM, SMALL.tools]] as const) {
    const step = widthOf(art) + 1
    const count = share(kind) > 0 ? Math.max(1, Math.round(share(kind) / step)) : 0
    for (let i = 0; i < count && edge + step <= end - 6; i += 1) {
      meadow += canvas().draw(art, edge, GROUND - rowsOf(art), colors).svg()
      edge += step
    }
  }

  // Every tree has its outline, the ones in color too: a new one fills the place that was kept for it.
  const ghost = canvas()
  let trees = ''
  row(width).forEach(({ art, colors, x }, i) => {
    if (x < edge - 2) {
      return
    }
    const middle = x + widthOf(art) / 2
    const top = GROUND - rowsOf(art)
    ghost.draw(art, x, top, colors)
    if (middle <= end) {
      // One tree in three sways. Its crown is a piece of its own, a row over the rest so no gap shows.
      const half = Math.ceil(rowsOf(art) / 2)
      const drawn = canvas().draw(art, x, top, colors, i % 3 === 1 ? half - 1 : 0).svg()
      const crown = i % 3 === 1 ? `<g class="sway w${i % 2}">${canvas().draw(art, x, top, colors, 0, half).svg()}</g>` : ''
      trees += plant(`${drawn}${crown}`, middle)
    }
  })

  const at = Math.min(width - 20, Math.max(0, end - 11))
  const trot = `<g class="hop">${canvas().draw(TROT, at, GROUND - 12, FOX).svg()}</g><g class="step">${canvas().draw(LEGS, at, GROUND - 2, FOX).svg()}</g><g class="stride" opacity="0">${canvas().draw(STRIDE, at, GROUND - 2, FOX).svg()}</g>`
  const dust = `<g fill="${TRACK}"><path class="puff" opacity="0" d="M${at + 3} ${GROUND - 1}h1v1h-1z"/><path class="puff late" opacity="0" d="M${at + 1} ${GROUND - 1}h1v1h-1z"/></g>`
  const sit = `<g class="tail">${canvas().draw(TAIL, at + 3, GROUND - 5, FOX).svg()}</g>${canvas().draw(SIT, at + 3, GROUND - 12, FOX).svg()}<path class="lids" opacity="0" fill="${FOX.o}" d="M${at + 11} ${GROUND - 9}h1v1h-1zM${at + 13} ${GROUND - 9}h1v1h-1z"/>`
  const fox = isWorking
    ? `<g class="walk">${dust}${trot}</g>`
    : time === 0
      ? sit
      : `<g class="walk"><g class="arrive" opacity="0">${trot}</g><g class="rest">${sit}</g></g>`
  // Fireflies over what has grown, each on a clock of its own.
  const flies = [0.18, 0.46, 0.78]
    .map((part, i) => `<rect class="fly f${i}" x="${Math.round(end * part) + 2}" y="${[6, 3, 8][i]}" width="1" height="1" fill="#f0c04a" opacity="0"/>`)
    .join('')

  // At rest, and for anyone who asked for less motion, the markup is the finished picture.
  const style = `<style>
.grow{animation:grow .4s steps(4) both;transform-box:fill-box;transform-origin:50% 100%}
${time === 0 ? '' : `.walk{animation:walk ${time.toFixed(2)}s steps(${end - start}) both}.arrive{animation:seen ${time.toFixed(2)}s 1}.rest{animation:unseen ${time.toFixed(2)}s 1}.fill{animation:fill ${time.toFixed(2)}s steps(${end - start}) both}`}
.fly{animation:fly 5.4s steps(6) infinite}.f1{animation-duration:7s;animation-delay:-2.6s}.f2{animation-duration:6.2s;animation-delay:-4.4s}
.hop{animation:hop .36s steps(1) infinite}
.step{animation:off .36s steps(1) infinite}.stride{animation:on .36s steps(1) infinite}
.puff{animation:puff .72s steps(5) infinite}.late{animation-delay:-.36s}
.tail{animation:flick 3.6s steps(1) infinite}.lids{animation:blink 4.4s steps(1) infinite}
.sway{animation:sway 4.8s steps(1) infinite}.w1{animation-delay:-2.2s}
@keyframes grow{from{transform:scaleY(0)}to{transform:none}}
@keyframes walk{from{transform:translate(${start - end}px,0)}to{transform:none}}
@keyframes fill{from{transform:scaleX(${end === 0 ? 0 : (start / end).toFixed(3)})}to{transform:none}}
@keyframes seen{from,to{opacity:1}}@keyframes unseen{from,to{opacity:0}}
@keyframes on{0%{opacity:1}50%{opacity:0}}@keyframes off{0%{opacity:0}50%{opacity:1}}
@keyframes hop{0%{transform:none}50%{transform:translate(0,-1px)}}
@keyframes puff{from{transform:none;opacity:.7}to{transform:translate(-5px,-3px);opacity:0}}
@keyframes flick{0%{transform:none}84%{transform:translate(0,-1px)}90%{transform:none}94%{transform:translate(0,-1px)}98%{transform:none}}
@keyframes blink{0%{opacity:0}96%{opacity:1}}
@keyframes sway{0%{transform:none}60%{transform:translate(1px,0)}}
@keyframes fly{0%,20%{transform:none;opacity:0}45%{opacity:1}75%{opacity:.9}100%{transform:translate(4px,-4px);opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>`

  return `${open(width, HEIGHT)}${style}<path fill="${TRACK}" fill-opacity=".2" d="${ghost.shape() || 'M0 0'}"/>${trees}${meadow}${rail(width, GROUND, end, level)}${end < 24 ? '' : flies}${fox}</svg>`
}
