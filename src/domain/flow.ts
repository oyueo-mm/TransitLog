import { orderEvents } from './seat'
import { ratio, type Ratio, type RideRow } from './stats'
import { stationKey } from './stations'
import { diffMinutes, monthKey, parseHm } from './time'
import { seatSegments, type SeatSegState } from './timeline'
import type { Mode, SeatEvent, Trip } from './types'

/** 통계의 '흐름' 화면 계산. 시각이나 역을 모르는 탑승은 추정하지 않고 빼며, 센 건수(n)를 함께 돌려준다 */

// ── 하루의 흐름 ──────────────────────────────────────────
export interface DayFlowPoint extends Record<SeatSegState, number> {
  minute: number
}
export interface DayFlow {
  step: number
  /** 이동이 있는 시간대만 (앞뒤로 한 칸씩 빈 칸 포함) */
  points: DayFlowPoint[]
  n: number
}

/** 시간대마다 몇 번의 탑승이 진행 중이었는지를 좌석 상태로 나눠 센다 */
export function dayFlow(rows: RideRow[], events: SeatEvent[], step = 10): DayFlow {
  const byTrip = new Map<string, SeatEvent[]>()
  for (const e of events) byTrip.set(e.tripId, [...(byTrip.get(e.tripId) ?? []), e])
  const size = 1440 / step
  const bins: DayFlowPoint[] = Array.from({ length: size }, (_, i) => ({ minute: i * step, seated: 0, standing: 0, unknown: 0 }))
  let n = 0
  for (const { trip: t } of rows) {
    const start = parseHm(t.boardTime)
    const dur = diffMinutes(t.boardTime, t.alightTime)
    if (t.ongoing || start === null || !dur) continue
    n++
    for (const s of seatSegments(t, orderEvents(t, byTrip.get(t.id) ?? []), start, start + dur).segments) {
      for (let i = Math.floor(s.start / step); i * step < s.end; i++) {
        bins[i % size][s.state] += (Math.min(s.end, (i + 1) * step) - Math.max(s.start, i * step)) / step
      }
    }
  }
  const used = bins.map((b, i) => (b.seated + b.standing + b.unknown > 0 ? i : -1)).filter((i) => i >= 0)
  const points = used.length ? bins.slice(Math.max(0, used[0] - 1), Math.min(size, used.at(-1)! + 2)) : []
  return { step, points, n }
}

// ── 갈래 그림(위에서 아래로) ─────────────────────────────
export interface FlowNode {
  id: string
  layer: number
  label: string
  value: number
}
export interface FlowLink {
  from: string
  to: string
  value: number
  line: string | null
  mode: Mode
}
export interface FlowGraph {
  nodes: FlowNode[]
  links: FlowLink[]
  n: number
}

/** 탈 때의 좌석 → 내릴 때의 좌석 */
export function seatFlow(rows: RideRow[]): FlowGraph {
  const name = (s: boolean) => (s ? 'seated' : 'standing')
  const known = rows.filter((r) => r.seat.immediate !== null && r.seat.final !== null)
  const count = (a: boolean, b: boolean) => known.filter((r) => r.seat.immediate === a && (r.seat.final === 'seated') === b).length
  const links: FlowLink[] = []
  for (const a of [true, false]) for (const b of [true, false]) {
    const value = count(a, b)
    if (value) links.push({ from: `0|${name(a)}`, to: `1|${name(b)}`, value, line: null, mode: 'subway' })
  }
  const nodes: FlowNode[] = []
  for (const layer of [0, 1]) for (const s of [true, false]) {
    const id = `${layer}|${name(s)}`
    const value = links.filter((l) => (layer === 0 ? l.from : l.to) === id).reduce((a, l) => a + l.value, 0)
    if (value) nodes.push({ id, layer, label: layer === 0 ? (s ? '앉아서 탐' : '서서 탐') : s ? '앉아서 내림' : '서서 내림', value })
  }
  return { nodes, links, n: known.length }
}

export type Journey = Trip[]
/** 이만큼 안에 같은 역에서 이어 타면 한 번의 이동으로 본다 */
export const TRANSFER_MAX = 40

/** 하루의 탑승을 갈아타며 이어진 이동으로 묶는다. 승·하차역이나 승차 시각을 모르는 탑승은 뺀다 */
export function journeys(trips: Trip[]): Journey[] {
  const ok = trips
    .filter((t) => t.kind === 'ride' && !t.ongoing && t.boardTime && t.boardPlace && t.alightPlace)
    .sort((a, b) => a.date.localeCompare(b.date) || a.boardTime!.localeCompare(b.boardTime!))
  const out: Journey[] = []
  for (const t of ok) {
    const cur = out.at(-1)
    const prev = cur?.at(-1)
    const gap = prev && prev.date === t.date ? diffMinutes(prev.alightTime, t.boardTime) : null
    if (cur && prev && gap !== null && gap <= TRANSFER_MAX && stationKey(prev.alightPlace) === stationKey(t.boardPlace)) cur.push(t)
    else out.push([t])
  }
  return out
}

/** 이동을 시작한 역 (많은 순) */
export function journeyStarts(list: Journey[]): Array<{ key: string; name: string; count: number }> {
  const m = new Map<string, { key: string; name: string; count: number }>()
  for (const j of list) {
    const key = stationKey(j[0].boardPlace)
    const cur = m.get(key)
    if (cur) cur.count++
    else m.set(key, { key, name: j[0].boardPlace!, count: 1 })
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'))
}

const OTHER = '그 밖'

/** 한 역에서 시작한 이동이 어디로 이어지는지. 층마다 많이 지난 역만 남기고 나머지는 '그 밖'으로 묶는다 */
export function routeFlow(list: Journey[], startKey: string, maxPerLayer = 3, maxLegs = 5): FlowGraph {
  const chosen = list.filter((j) => stationKey(j[0].boardPlace) === startKey)
  const stops = chosen.map((j) => [j[0].boardPlace!, ...j.slice(0, maxLegs).map((t) => t.alightPlace!)])
  const totals: Array<Map<string, { label: string; value: number }>> = []
  for (const s of stops)
    s.forEach((name, layer) => {
      const m = (totals[layer] ??= new Map())
      const cur = m.get(stationKey(name))
      if (cur) cur.value++
      else m.set(stationKey(name), { label: name, value: 1 })
    })
  const nodes: FlowNode[] = []
  const idOf = totals.map((m, layer) => {
    const ranked = [...m.entries()].sort((a, b) => b[1].value - a[1].value || a[1].label.localeCompare(b[1].label, 'ko'))
    // 하나만 남으면 '그 밖'으로 묶어도 줄지 않으므로 그대로 둔다
    const keep = ranked.length <= maxPerLayer + 1 ? ranked.length : maxPerLayer
    const ids = new Map<string, string>()
    ranked.forEach(([key, v], i) => {
      ids.set(key, i < keep ? `${layer}|${key}` : `${layer}|*`)
      if (i < keep) nodes.push({ id: `${layer}|${key}`, layer, ...v })
    })
    const rest = ranked.slice(keep).reduce((a, [, v]) => a + v.value, 0)
    if (rest) nodes.push({ id: `${layer}|*`, layer, label: OTHER, value: rest })
    return ids
  })
  const links = new Map<string, FlowLink>()
  chosen.forEach((j, i) =>
    j.slice(0, maxLegs).forEach((t, leg) => {
      const from = idOf[leg].get(stationKey(stops[i][leg]))!
      const to = idOf[leg + 1].get(stationKey(stops[i][leg + 1]))!
      const key = [from, to, t.mode, t.line].join('→')
      const cur = links.get(key)
      if (cur) cur.value++
      else links.set(key, { from, to, value: 1, line: t.line, mode: t.mode })
    }),
  )
  return { nodes, links: [...links.values()].sort((a, b) => b.value - a.value), n: chosen.length }
}

export interface PlacedNode extends FlowNode {
  x: number
  y: number
  w: number
}
export interface PlacedLink extends FlowLink {
  x0: number
  x1: number
  y0: number
  y1: number
  w: number
}

/** 너비는 횟수에 비례한다. 층 사이의 띠가 덜 꼬이도록 이어지는 위치 순서로 놓는다 */
export function layoutFlow(g: FlowGraph, width: number, nodeH = 30, gap = 58, pad = 6): { nodes: PlacedNode[]; links: PlacedLink[]; height: number } {
  const layers = Math.max(0, ...g.nodes.map((n) => n.layer)) + 1
  const by = Array.from({ length: layers }, (_, l) => g.nodes.filter((n) => n.layer === l))
  const scale = Math.min(...by.map((ns) => (width - pad * (ns.length - 1)) / Math.max(1, ns.reduce((a, n) => a + n.value, 0))))
  const placed = new Map<string, PlacedNode>()
  by.forEach((ns, layer) => {
    const pull = (id: string) => {
      const into = g.links.filter((l) => l.to === id)
      const sum = into.reduce((a, l) => a + l.value, 0)
      return into.reduce((a, l) => a + (placed.get(l.from)!.x + placed.get(l.from)!.w / 2) * l.value, 0) / (sum || 1)
    }
    const order = layer === 0 ? ns : [...ns].sort((a, b) => pull(a.id) - pull(b.id))
    let x = (width - order.reduce((a, n) => a + n.value * scale, 0) - pad * (order.length - 1)) / 2
    for (const n of order) {
      placed.set(n.id, { ...n, x, y: layer * (nodeH + gap), w: n.value * scale })
      x += n.value * scale + pad
    }
  })
  const out = new Map<string, number>()
  const inn = new Map<string, number>()
  const at = (id: string) => placed.get(id)!
  const starts = new Map<FlowLink, { x0: number; x1: number }>()
  for (const l of [...g.links].sort((a, b) => at(a.to).x - at(b.to).x)) {
    const x0 = at(l.from).x + (out.get(l.from) ?? 0)
    out.set(l.from, (out.get(l.from) ?? 0) + l.value * scale)
    starts.set(l, { x0, x1: 0 })
  }
  for (const l of [...g.links].sort((a, b) => at(a.from).x - at(b.from).x)) {
    starts.get(l)!.x1 = at(l.to).x + (inn.get(l.to) ?? 0)
    inn.set(l.to, (inn.get(l.to) ?? 0) + l.value * scale)
  }
  return {
    nodes: [...placed.values()],
    links: g.links.map((l) => ({ ...l, ...starts.get(l)!, y0: at(l.from).y + nodeH, y1: at(l.to).y, w: l.value * scale })),
    height: layers * nodeH + (layers - 1) * gap,
  }
}

// ── 달마다의 변화 ────────────────────────────────────────
export interface MonthPoint {
  month: string
  rides: number
  immediate: Ratio
  ever: Ratio
}

/** 첫 달부터 마지막 달까지 빠짐없이. 기록이 없는 달은 비율이 null 이다 */
export function monthFlow(rows: RideRow[]): MonthPoint[] {
  const by = new Map<string, RideRow[]>()
  for (const r of rows) by.set(monthKey(r.trip.date), [...(by.get(monthKey(r.trip.date)) ?? []), r])
  const keys = [...by.keys()].sort()
  if (!keys.length) return []
  const out: MonthPoint[] = []
  let [y, m] = keys[0].split('-').map(Number)
  for (;;) {
    const month = `${y}-${String(m).padStart(2, '0')}`
    const g = by.get(month) ?? []
    const imm = g.filter((r) => r.seat.immediate !== null)
    const ev = g.filter((r) => r.seat.everSeated !== null)
    out.push({ month, rides: g.length, immediate: ratio(imm.filter((r) => r.seat.immediate).length, imm.length), ever: ratio(ev.filter((r) => r.seat.everSeated).length, ev.length) })
    if (month >= keys.at(-1)!) return out
    if (++m > 12) { m = 1; y++ }
  }
}
