import { describe, expect, it } from 'vitest'
import { alertStage, alightPlan } from '../src/domain/alight'
import { dayFlow, journeys, journeyStarts, layoutFlow, monthFlow, routeFlow, seatFlow } from '../src/domain/flow'
import { rideRows } from '../src/domain/stats'
import { mkEvent, mkTrip } from './helpers'

const leg = (date: string, line: string, from: string, to: string, boardTime: string, alightTime: string | null, p = {}) => mkTrip({ date, line, boardPlace: from, alightPlace: to, boardTime, alightTime, ...p })

describe('하차 예상', () => {
  const past = [20, 30, 34].map((m, i) => leg(`2026-03-0${i + 1}`, '1호선', '가역', '나역', '08:00', `08:${m}`))
  const now = leg('2026-03-09', '1호선', '가역', '나역', '23:50', null, { ongoing: true })
  it('같은 구간의 중앙값으로 셈하고 자정을 넘긴다', () => {
    expect(alightPlan(now, [...past, now])).toEqual({ time: '00:20', minutes: 30, n: 3, similar: false })
  })
  it('버스 기록이 3번 미만이거나 하차역을 모르면 예상하지 않는다', () => {
    const bus = past.map((t) => ({ ...t, mode: 'bus' as const }))
    expect(alightPlan({ ...now, mode: 'bus' }, bus.slice(1))).toBeNull()
    expect(alightPlan({ ...now, mode: 'bus' }, bus)).toMatchObject({ minutes: 30, similar: false })
    expect(alightPlan({ ...now, alightPlace: null }, past)).toBeNull()
  })
  it('예상 시각(또는 몇 분 전)과 10분 뒤에 알리고, 한참 지나면 알리지 않는다', () => {
    const plan = alightPlan(now, past)!
    expect([29, 30, 39, 40, 60, 61].map((m) => alertStage(m, plan, 0))).toEqual([null, 'first', 'first', 'again', 'again', null])
    expect([24, 25].map((m) => alertStage(m, plan, 5))).toEqual([null, 'first'])
    expect(alertStage(30, null, 0)).toBeNull()
  })
})

describe('하루의 흐름', () => {
  it('좌석 상태별로 타고 있던 만큼만 센다 (자정을 넘긴 탑승과 시각 미기록 포함)', () => {
    const a = leg('2026-03-02', '1호선', '가역', '나역', '08:00', '08:20', { initialSeat: 'standing', seatLogComplete: true })
    const b = leg('2026-03-02', '1호선', '가역', '나역', '23:55', '00:05', { initialSeat: 'seated', seatLogComplete: true })
    const c = leg('2026-03-02', '1호선', '가역', '나역', '09:00', null)
    const events = [mkEvent(a.id, { time: '08:15' })]
    const f = dayFlow(rideRows([a, b, c], events), events)
    const at = (minute: number) => f.points.find((p) => p.minute === minute)
    expect(f.n).toBe(2)
    expect(at(480)).toMatchObject({ standing: 1, seated: 0 })
    expect(at(490)).toMatchObject({ standing: 0.5, seated: 0.5 })
    expect(at(1430)).toMatchObject({ seated: 0.5 })
    expect(at(0)).toMatchObject({ seated: 0.5 })
    expect(f.points.reduce((s, p) => s + p.seated + p.standing + p.unknown, 0) * f.step).toBeCloseTo(30)
  })
})

describe('길의 흐름', () => {
  const day = (date: string, to: string) => [leg(date, '1호선', '가가역', '나나역', '08:00', '08:20'), leg(date, '2호선', '나나', to, '08:30', '09:00')]
  const trips = [...day('2026-03-02', '다역'), ...day('2026-03-03', '다역'), ...day('2026-03-04', '라역'), leg('2026-03-04', '2호선', '라역', '나나역', '18:00', '18:30')]
  it('같은 역에서 곧바로 갈아탄 탑승만 잇는다', () => {
    const js = journeys(trips)
    expect(js.map((j) => j.length)).toEqual([2, 2, 2, 1])
    expect(journeyStarts(js).map((s) => [s.name, s.count])).toEqual([['가가역', 3], ['라역', 1]])
  })
  it('들어온 만큼 나가고, 띠와 역의 너비가 횟수에 비례하며 화면을 벗어나지 않는다', () => {
    const js = journeys(trips)
    const g = routeFlow(js, journeyStarts(js)[0].key)
    expect(g.n).toBe(3)
    expect(g.links.map((l) => l.value).sort()).toEqual([1, 2, 3])
    const { nodes, links } = layoutFlow(g, 300)
    for (const n of nodes) {
      expect(n.x).toBeGreaterThanOrEqual(-0.001)
      expect(n.x + n.w).toBeLessThanOrEqual(300.001)
      const into = links.filter((l) => l.to === n.id)
      if (into.length) expect(into.reduce((a, l) => a + l.w, 0)).toBeCloseTo(n.w)
    }
    expect(nodes.find((n) => n.label === '다역')!.w).toBeCloseTo(nodes.find((n) => n.label === '라역')!.w * 2)
  })
  it('가끔 간 역이 많으면 그 밖으로 묶되 횟수는 잃지 않는다', () => {
    const js = journeys(['다역', '다역', '라역', '마역', '바역', '사역'].flatMap((to, i) => day(`2026-03-1${i}`, to)))
    const last = routeFlow(js, journeyStarts(js)[0].key).nodes.filter((n) => n.layer === 2)
    expect(last).toHaveLength(4)
    expect(last.at(-1)!.label).toBe('그 밖')
    expect(last.reduce((a, n) => a + n.value, 0)).toBe(6)
  })
})

describe('좌석·달마다의 흐름', () => {
  const s = leg('2026-01-05', '1호선', '가역', '나역', '08:00', '08:20', { initialSeat: 'standing', seatLogComplete: true })
  const t = leg('2026-03-05', '1호선', '가역', '나역', '08:00', '08:20', { initialSeat: 'seated', seatLogComplete: true })
  const u = leg('2026-03-06', '1호선', '가역', '나역', '08:00', '08:20')
  const rows = rideRows([s, t, u], [mkEvent(s.id, { time: '08:10' })])
  it('탈 때와 내릴 때를 모두 아는 탑승만 센다', () => {
    const g = seatFlow(rows)
    expect(g.n).toBe(2)
    expect(g.links.map((l) => [l.from, l.to, l.value])).toEqual([['0|seated', '1|seated', 1], ['0|standing', '1|seated', 1]])
  })
  it('기록이 없는 달도 자리를 비워 둔다', () => {
    const m = monthFlow(rows)
    expect(m.map((x) => [x.month, x.immediate.pct, x.rides])).toEqual([['2026-01', 0, 1], ['2026-02', null, 0], ['2026-03', 100, 2]])
    expect(monthFlow([])).toEqual([])
  })
})
