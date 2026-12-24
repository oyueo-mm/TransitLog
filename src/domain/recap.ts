import { tripDuration } from './seat'
import { seatRatios, type RideRow, type SeatRatios } from './stats'
import { stationKey } from './stations'
import { addDays, diffMinutes, monthKey, parseHm, weekStart } from './time'
import type { DayLog } from './types'

/** 통학 결산: 기간 안의 기록을 한 장으로 요약한다. 모르는 값은 더하지 않고 표본 수를 함께 돌려준다 */
export interface Sum {
  sum: number
  /** 더한 건수 */
  n: number
}
export interface DayTime {
  date: string
  time: string
}
export interface Ranked {
  name: string
  count: number
}

export interface Recap {
  rides: number
  days: number
  firstDate: string | null
  lastDate: string | null
  rideMinutes: Sum
  /** 서 있던 시간·앉아 있던 시간 (좌석 변화 시각이 모두 확인된 같은 탑승 기준) */
  standing: Sum
  seated: Sum
  /** 집↔학교 문 앞 기준 (환승·대기·도보 포함) */
  toSchool: Sum
  fromSchool: Sum
  earliestDepart: DayTime | null
  latestHome: DayTime | null
  longestDay: { date: string; minutes: number; rides: number } | null
  longestStand: { date: string; minutes: number; line: string | null } | null
  topLine: Ranked | null
  topStation: Ranked | null
  topRoute: Ranked | null
  delay: Sum
  seat: SeatRatios
  months: Array<{ month: string; rides: number; seat: SeatRatios }>
  /** 날짜별 탑승 횟수 */
  perDay: Map<string, number>
}

const top = (m: Map<string, Ranked>): Ranked | null =>
  [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'))[0] ?? null

function bump(m: Map<string, Ranked>, key: string, name: string) {
  const cur = m.get(key)
  if (cur) cur.count++
  else m.set(key, { name, count: 1 })
}

export function buildRecap(allRows: RideRow[], allDays: DayLog[], from = '', to = '9999-12-31'): Recap {
  const rows = allRows.filter((r) => !r.trip.ongoing && r.trip.date >= from && r.trip.date <= to)
  const days = allDays.filter((d) => d.date >= from && d.date <= to)
  const zero = (): Sum => ({ sum: 0, n: 0 })
  const add = (s: Sum, v: number | null) => {
    if (v === null) return
    s.sum += v
    s.n++
  }

  const rideMinutes = zero()
  const standing = zero()
  const seated = zero()
  const delay = zero()
  const lines = new Map<string, Ranked>()
  const stations = new Map<string, Ranked>()
  const routes = new Map<string, Ranked>()
  const perDay = new Map<string, number>()
  const minutesByDay = new Map<string, number>()
  const byMonth = new Map<string, RideRow[]>()
  let longestStand: Recap['longestStand'] = null

  for (const r of rows) {
    const { trip: t, seat } = r
    const dur = tripDuration(t)
    add(rideMinutes, dur)
    if (dur !== null) minutesByDay.set(t.date, (minutesByDay.get(t.date) ?? 0) + dur)
    if (seat.standingMinutes !== null && dur !== null) {
      add(standing, seat.standingMinutes)
      add(seated, dur - seat.standingMinutes)
      if (seat.standingMinutes > (longestStand?.minutes ?? 0)) longestStand = { date: t.date, minutes: seat.standingMinutes, line: t.line }
    }
    if ((t.delayMinutes ?? 0) > 0) add(delay, t.delayMinutes)
    if (t.line) bump(lines, `${t.mode}|${t.line}`, t.line)
    for (const p of [t.boardPlace, t.alightPlace]) if (p) bump(stations, stationKey(p), p)
    if (t.boardPlace && t.alightPlace) bump(routes, [t.line, stationKey(t.boardPlace), stationKey(t.alightPlace)].join('|'), `${t.boardPlace} → ${t.alightPlace}`)
    perDay.set(t.date, (perDay.get(t.date) ?? 0) + 1)
    const m = monthKey(t.date)
    const g = byMonth.get(m)
    if (g) g.push(r)
    else byMonth.set(m, [r])
  }

  const toSchool = zero()
  const fromSchool = zero()
  let earliestDepart: DayTime | null = null
  let latestHome: DayTime | null = null
  let latestRank = -1
  for (const d of days) {
    add(toSchool, diffMinutes(d.homeDepart, d.schoolArrive))
    add(fromSchool, diffMinutes(d.schoolDepart, d.homeArrive))
    if (d.homeDepart && (!earliestDepart || d.homeDepart < earliestDepart.time)) earliestDepart = { date: d.date, time: d.homeDepart }
    const home = parseHm(d.homeArrive)
    if (home !== null) {
      // 자정을 넘겨 귀가한 날(00:20)은 23:50 보다 늦은 것으로 본다. 새벽 5시 이전만 해당
      const rank = home < 300 ? home + 1440 : home
      if (rank > latestRank) {
        latestRank = rank
        latestHome = { date: d.date, time: d.homeArrive! }
      }
    }
  }

  let longestDay: Recap['longestDay'] = null
  for (const [date, minutes] of minutesByDay) if (minutes > (longestDay?.minutes ?? 0)) longestDay = { date, minutes, rides: perDay.get(date) ?? 0 }

  const dates = [...perDay.keys()].sort()
  return {
    rides: rows.length,
    days: perDay.size,
    firstDate: dates[0] ?? null,
    lastDate: dates.at(-1) ?? null,
    rideMinutes,
    standing,
    seated,
    toSchool,
    fromSchool,
    earliestDepart,
    latestHome,
    longestDay,
    longestStand,
    topLine: top(lines),
    topStation: top(stations),
    topRoute: top(routes),
    delay,
    seat: seatRatios(rows),
    months: [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([month, g]) => ({ month, rides: g.length, seat: seatRatios(g) })),
    perDay,
  }
}

export interface Term {
  key: string
  label: string
  from: string
  to: string
}

/** 날짜가 속한 학기. 1학기 = 3~8월, 2학기 = 9월~다음 해 2월 (방학은 직전 학기에 포함) */
export function termOf(date: string): Term {
  const y = Number(date.slice(0, 4))
  const m = Number(date.slice(5, 7))
  if (m >= 3 && m <= 8) return { key: `${y}-1`, label: `${y}년 1학기`, from: `${y}-03-01`, to: `${y}-08-31` }
  const start = m >= 9 ? y : y - 1
  return { key: `${start}-2`, label: `${start}년 2학기`, from: `${start}-09-01`, to: addDays(`${start + 1}-03-01`, -1) }
}

/** 기록이 있는 학기 목록 (최신순) */
export function termsIn(dates: Iterable<string>): Term[] {
  const m = new Map<string, Term>()
  for (const d of dates) {
    const t = termOf(d)
    m.set(t.key, t)
  }
  return [...m.values()].sort((a, b) => b.key.localeCompare(a.key))
}

/** 학기 히트맵의 주 단위 열(월요일 시작). 학기 밖 날짜는 null */
export function termWeeks(term: Term): Array<Array<string | null>> {
  const weeks: Array<Array<string | null>> = []
  for (let w = weekStart(term.from); w <= term.to; w = addDays(w, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(w, i)).map((d) => (d >= term.from && d <= term.to ? d : null)))
  }
  return weeks
}

/** 큰 시간은 며칠인지도 함께: 1500 → '25시간' */
export function hoursText(min: number): string {
  return min < 60 ? `${Math.round(min)}분` : `${Math.round(min / 60).toLocaleString('ko-KR')}시간`
}

