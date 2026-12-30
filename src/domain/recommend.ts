import { clockGap, dateStr, parseDate, parseHm, weekdayIndex, diffMinutes } from './time'
import { nearStation, sameStation, stationKey } from './stations'
import type { Mode, RouteTemplate, Trip, TripDraft } from './types'

/**
 * 추천은 '제안'일 뿐이다. 이 모듈이 돌려주는 값은 화면에서 사용자가 누르기 전에는
 * 기록에 저장되지 않으며, 좌석 상태·혼잡도처럼 그 순간의 관측값은 절대 추천하지 않는다.
 */
export type SuggestedFields = Partial<
  Pick<
    TripDraft,
    | 'mode'
    | 'purpose'
    | 'line'
    | 'boardPlace'
    | 'alightPlace'
    | 'trainOrigin'
    | 'trainDestination'
    | 'service'
    | 'car'
    | 'door'
    | 'side'
    | 'busDoor'
  >
>

export interface RouteSuggestion {
  key: string
  label: string
  fields: SuggestedFields
  count: number
  score: number
  reasons: string[]
  templateId?: string
}

export interface RecommendContext {
  now: Date
  /** 'HH:mm' 현재 시각 */
  nowHm: string
  mode?: Mode
}

const rides = (trips: Trip[]) => trips.filter((t) => t.kind === 'ride')

function routeKey(t: Pick<Trip, 'mode' | 'line' | 'boardPlace' | 'alightPlace' | 'trainDestination'>): string {
  return [t.mode, t.line ?? '', t.boardPlace ?? '', t.alightPlace ?? '', t.trainDestination ?? ''].join('|')
}

export function routeLabel(t: SuggestedFields & Pick<Trip, 'mode'>): string {
  const parts: string[] = []
  if (t.line) parts.push(t.line)
  if (t.boardPlace || t.alightPlace) parts.push(`${t.boardPlace ?? '?'}→${t.alightPlace ?? '?'}`)
  if (t.trainDestination) parts.push(`${t.trainDestination}행`)
  return parts.join(' ') || (t.mode === 'subway' ? '지하철' : '버스')
}

function mostCommon<T>(values: Array<T | null>): T | null {
  const m = new Map<T, number>()
  for (const v of values) if (v !== null) m.set(v, (m.get(v) ?? 0) + 1)
  let best: T | null = null
  let n = 0
  for (const [k, c] of m) {
    if (c > n) {
      best = k
      n = c
    }
  }
  return best
}

/** 같은 경로의 탑승들에서 경로 값을 뽑는다. 탄 위치(칸·문)는 탈 때마다 바뀌므로 관측값처럼 넣지 않는다 */
function routeFields(g: Trip[]): SuggestedFields {
  const s = g[0]
  return {
    mode: s.mode,
    line: s.line,
    boardPlace: s.boardPlace,
    alightPlace: s.alightPlace,
    trainDestination: s.trainDestination,
    trainOrigin: mostCommon(g.map((t) => t.trainOrigin)),
    service: mostCommon(g.map((t) => t.service)),
    purpose: mostCommon(g.map((t) => t.purpose)),
  }
}

/** 자정을 넘겼어도 내린 지 이 시간(분) 안이면 오늘 내린 것처럼 본다 */
const JUST_ALIGHTED_MINUTES = 180

/** 어제부터 지금까지 가장 최근에 탄 기록과, 내린 뒤 지난 시간(분). 하차 시각을 모르면 탄 시각부터 센다 */
export function lastRide(trips: Trip[], today: string, nowHm: string): { trip: Trip; minutesAgo: number } | null {
  const now = parseHm(nowHm)
  if (now === null) return null
  const day0 = parseDate(today).getTime()
  let last: { trip: Trip; minutesAgo: number } | null = null
  for (const t of rides(trips)) {
    const start = parseHm(t.boardTime) ?? parseHm(t.alightTime)
    if (start === null) continue
    const day = Math.round((parseDate(t.date).getTime() - day0) / 86_400_000)
    const ago = now - (day * 1440 + start + (diffMinutes(t.boardTime, t.alightTime) ?? 0))
    if (ago < 0 || ago > now + 1440) continue
    if (!last || ago < last.minutesAgo || (ago === last.minutesAgo && t.createdAt > last.trip.createdAt)) last = { trip: t, minutesAgo: ago }
  }
  return last
}

/**
 * 마지막으로 내린 곳과 그 뒤로 지난 시간(분). 어제 기록까지만 본다.
 * 가장 최근 탑승의 하차역을 모르거나 아직 타고 있으면, 더 이전 하차역으로 대신하지 않고 null 을 돌려준다.
 */
export function lastAlight(trips: Trip[], today: string, nowHm: string): { place: string; minutesAgo: number } | null {
  const last = lastRide(trips, today, nowHm)
  if (!last || last.trip.ongoing || !last.trip.alightPlace) return null
  return { place: last.trip.alightPlace, minutesAgo: last.minutesAgo }
}

/**
 * 같은 요일·비슷한 시간대에 자주 탄 경로를 우선하는 경로 추천.
 * 점수 = 이용 횟수 + 같은 요일 가산 + 현재 시각과 ±60분 이내 가산 + 최근성 + 평소 타는 시각에 가까운 정도
 * (한 시간 안에 이어 타는 구간끼리는 횟수가 같아서, 지금 시각에 가까운 쪽을 먼저 보여 준다)
 * 지금 시각의 ±60분 안에 탄 적이 없는 경로는 절반만 친다(다른 시간대에 많이 탄 횟수가 시간대를 이기지 않게).
 * 마지막으로 내린 역에서 출발하는 경로는 최고 점수에 비례해 더한다. 오늘 내렸으면 몇 시간이 지났든 항상 맨 앞이고,
 * 어제 내렸으면 밤사이 기록 없이 이동했을 수 있으므로 절반만 더한다.
 */
export function suggestRoutes(trips: Trip[], templates: RouteTemplate[], ctx: RecommendContext, limit = 6): RouteSuggestion[] {
  const nowMin = parseHm(ctx.nowHm)
  const wd = weekdayIndex(
    `${ctx.now.getFullYear()}-${String(ctx.now.getMonth() + 1).padStart(2, '0')}-${String(ctx.now.getDate()).padStart(2, '0')}`,
  )
  const groups = new Map<string, Trip[]>()
  for (const t of rides(trips)) {
    if (ctx.mode && t.mode !== ctx.mode) continue
    if (!t.line && !t.boardPlace && !t.trainDestination) continue
    const k = routeKey(t)
    const g = groups.get(k)
    if (g) g.push(t)
    else groups.set(k, [t])
  }
  const out: RouteSuggestion[] = []
  const nowMs = ctx.now.getTime()
  for (const [key, g] of groups) {
    let sameWd = 0
    let sameTime = 0
    let closeness = 0
    for (const t of g) {
      if (weekdayIndex(t.date) === wd) sameWd++
      const gap = nowMin === null ? null : diffMinutes(t.boardTime, ctx.nowHm)
      if (gap !== null && (gap <= 60 || gap >= 1380)) {
        sameTime++
        closeness += 1 - Math.min(gap, 1440 - gap) / 60
      }
    }
    const latest = g.reduce((a, b) => (a.createdAt > b.createdAt ? a : b))
    const ageDays = Math.max(0, (nowMs - latest.createdAt) / 86_400_000)
    const recency = Math.max(0, 1 - ageDays / 60)
    const offHours = nowMin !== null && !sameTime && g.some((t) => t.boardTime)
    const score = (g.length + sameWd * 2 + sameTime * 2 + recency * 2 + (closeness / g.length) * 4) * (offHours ? 0.5 : 1)
    const reasons: string[] = []
    if (sameWd && sameTime) reasons.push('같은 요일·시간대')
    else if (sameTime) reasons.push('비슷한 시간대')
    else if (sameWd) reasons.push('같은 요일')
    reasons.push(`${g.length}회 이용`)
    const fields = routeFields(g)
    out.push({ key, label: routeLabel(fields as SuggestedFields & Pick<Trip, 'mode'>), fields, count: g.length, score, reasons })
  }
  for (const tpl of templates) {
    if (ctx.mode && tpl.mode !== ctx.mode) continue
    const fields: SuggestedFields = {
      mode: tpl.mode,
      purpose: tpl.purpose,
      line: tpl.line,
      boardPlace: tpl.boardPlace,
      alightPlace: tpl.alightPlace,
      trainOrigin: tpl.trainOrigin,
      trainDestination: tpl.trainDestination,
      service: tpl.service,
    }
    const existing = out.find((o) => o.key === routeKey({ ...tpl, trainDestination: tpl.trainDestination }))
    // 저장해 둔 템플릿은 가산점(직접 만든 경로이므로)
    if (existing) {
      existing.score += 3
      existing.templateId = tpl.id
      existing.label = tpl.name
      existing.reasons.unshift('저장한 경로')
    } else {
      out.push({
        key: `tpl:${tpl.id}`,
        label: tpl.name,
        fields,
        count: tpl.useCount,
        score: 3 + tpl.useCount,
        reasons: ['저장한 경로'],
        templateId: tpl.id,
      })
    }
  }
  const from = lastAlight(trips, dateStr(ctx.now), ctx.nowHm)
  if (from) {
    const today = from.minutesAgo <= Math.max(nowMin ?? 0, JUST_ALIGHTED_MINUTES)
    const bonus = Math.max(0, ...out.map((o) => o.score)) * (today ? 1 : 0.5)
    for (const o of out) {
      if (!nearStation(o.fields.boardPlace, from.place)) continue
      o.score += bonus
      o.reasons.unshift('마지막 하차역에서 출발')
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit)
}

/** 관찰 추천에서 '비슷한 시간대'로 보는 범위(분) */
const NEAR_MINUTES = 60

export function isNear(t: Pick<Trip, 'boardTime'>, hm: string | undefined): boolean {
  const gap = hm ? clockGap(t.boardTime, hm) : null
  return gap !== null && gap <= NEAR_MINUTES
}

/**
 * 관찰할 노선·장소 추천. 전체 횟수가 아니라 관찰 시각 ±60분 안의 기록만 근거로 삼는다.
 * 기록마다 시각이 가까울수록, 같은 요일일수록, 최근일수록(60일마다 절반), 탑승보다 관찰일수록 크게 센다.
 * 그 시간대의 기록이 없으면 아무것도 추천하지 않는다.
 */
export function suggestObservations(trips: Trip[], ctx: { today: string; hm: string; mode: Mode }, limit = 5): RouteSuggestion[] {
  const wd = weekdayIndex(ctx.today)
  const groups = new Map<string, { trips: Trip[]; score: number; sameWd: boolean }>()
  for (const t of trips) {
    if ((t.kind !== 'ride' && t.kind !== 'observed') || t.mode !== ctx.mode || (!t.line && !t.boardPlace)) continue
    const gap = clockGap(t.boardTime, ctx.hm)
    if (gap === null || gap > NEAR_MINUTES) continue
    const sameWd = weekdayIndex(t.date) === wd
    const ageDays = Math.max(0, (Date.parse(ctx.today) - Date.parse(t.date)) / 86_400_000)
    const weight = (1 - gap / (NEAR_MINUTES + 1)) * (sameWd ? 1.5 : 1) * (t.kind === 'observed' ? 2 : 1) * 0.5 ** (ageDays / 60)
    const key = [t.line ?? '', stationKey(t.boardPlace), stationKey(t.trainDestination)].join('|')
    const g = groups.get(key) ?? { trips: [], score: 0, sameWd: false }
    g.trips.push(t)
    g.score += weight
    g.sameWd ||= sameWd
    groups.set(key, g)
  }
  return [...groups]
    .map(([key, g]) => {
      const fields = {
        mode: ctx.mode,
        line: g.trips[0].line,
        boardPlace: mostCommon(g.trips.map((t) => t.boardPlace)),
        trainOrigin: mostCommon(g.trips.map((t) => t.trainOrigin)),
        trainDestination: mostCommon(g.trips.map((t) => t.trainDestination)),
      }
      const observed = g.trips.filter((t) => t.kind === 'observed').length
      const ridden = g.trips.length - observed
      const counts = [observed && `관찰 ${observed}회`, ridden && `탑승 ${ridden}회`].filter(Boolean).join(', ')
      return {
        key: `obs:${key}`,
        label: [fields.line, fields.boardPlace, fields.trainDestination && `${fields.trainDestination}행`].filter(Boolean).join(' '),
        fields,
        count: g.trips.length,
        score: g.score,
        reasons: [g.sameWd ? '같은 요일·시간대' : '비슷한 시간대', counts],
      }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

export interface Ranked {
  value: string
  count: number
}

/** 최근·자주 쓴 값 순위 (빠른 선택 칩용) */
export function rankedValues(
  trips: Trip[],
  pick: (t: Trip) => string | null,
  filter: (t: Trip) => boolean = () => true,
  limit = 8,
  /** 'HH:mm' 을 주면 그 시간대에 쓴 값을 앞에 둔다 */
  nearTime?: string,
): Ranked[] {
  const m = new Map<string, { count: number; last: number; near: number }>()
  for (const t of trips) {
    if (!filter(t)) continue
    const v = pick(t)
    if (!v) continue
    const cur = m.get(v)
    m.set(v, { count: (cur?.count ?? 0) + 1, last: Math.max(cur?.last ?? 0, t.createdAt), near: (cur?.near ?? 0) + (isNear(t, nearTime) ? 1 : 0) })
  }
  return [...m.entries()]
    .sort((a, b) => b[1].near - a[1].near || b[1].count - a[1].count || b[1].last - a[1].last)
    .slice(0, limit)
    .map(([value, { count }]) => ({ value, count }))
}

/** 직전 하차역을 다음 승차역으로 제안. 오늘 하차 기록이 있는 가장 최근 탑승만 사용 */
export function suggestBoardFromPrevAlight(trips: Trip[], today: string, nowHm: string, withinMinutes = 180): string | null {
  const todays = rides(trips).filter((t) => t.date === today && t.alightPlace && t.alightTime)
  let best: Trip | null = null
  for (const t of todays) {
    const gap = diffMinutes(t.alightTime, nowHm)
    if (gap === null || gap > withinMinutes) continue
    if (!best || (t.alightTime ?? '') > (best.alightTime ?? '')) best = t
  }
  return best?.alightPlace ?? null
}

/** 선택한 노선·승차 장소에서 자주 쓴 탑승 위치(칸-문, 좌우) */
export function suggestPositions(trips: Trip[], line: string | null, boardPlace: string | null, limit = 4) {
  const m = new Map<string, { car: number; door: number; side: Trip['side']; count: number }>()
  for (const t of rides(trips)) {
    if (t.mode !== 'subway' || t.car === null || t.door === null) continue
    if (line && t.line !== line) continue
    if (boardPlace && !sameStation(t.boardPlace, boardPlace)) continue
    const k = `${t.car}-${t.door}-${t.side ?? ''}`
    const cur = m.get(k)
    if (cur) cur.count++
    else m.set(k, { car: t.car, door: t.door, side: t.side, count: 1 })
  }
  return [...m.values()].sort((a, b) => b.count - a.count).slice(0, limit)
}

/**
 * 갈아탈 다음 경로. 오늘 마지막으로 내린 탑승과 같은 구간 뒤에 과거에는 무엇을 탔는지 센다.
 * 내린 지 withinMinutes 이내이고 같은 이어짐이 2번 이상 있었을 때만 돌려준다.
 */
export function suggestTransfer(trips: Trip[], today: string, nowHm: string, withinMinutes = 40): { fields: SuggestedFields & Pick<Trip, 'mode'>; count: number; from: string } | null {
  const done = rides(trips).filter((t) => !t.ongoing && t.boardTime && t.alightTime && t.alightPlace)
  const last = done.filter((t) => t.date === today).sort((a, b) => a.boardTime!.localeCompare(b.boardTime!)).at(-1)
  if (!last) return null
  const gapNow = diffMinutes(last.alightTime, nowHm)
  if (gapNow === null || gapNow > withinMinutes) return null

  const byDate = new Map<string, Trip[]>()
  for (const t of done) {
    if (t.date === today) continue
    const g = byDate.get(t.date)
    if (g) g.push(t)
    else byDate.set(t.date, [t])
  }
  const next = new Map<string, Trip[]>()
  for (const g of byDate.values()) {
    g.sort((a, b) => a.boardTime!.localeCompare(b.boardTime!))
    for (let i = 0; i + 1 < g.length; i++) {
      const [a, b] = [g[i], g[i + 1]]
      if (a.mode !== last.mode || a.line !== last.line || !sameStation(a.boardPlace, last.boardPlace) || !sameStation(a.alightPlace, last.alightPlace)) continue
      const gap = diffMinutes(a.alightTime, b.boardTime)
      if (gap === null || gap > 60) continue
      const k = routeKey(b)
      const arr = next.get(k)
      if (arr) arr.push(b)
      else next.set(k, [b])
    }
  }
  const best = [...next.values()].sort((a, b) => b.length - a.length)[0]
  if (!best || best.length < 2) return null
  return { fields: { ...routeFields(best), mode: best[0].mode }, count: best.length, from: last.alightPlace! }
}
