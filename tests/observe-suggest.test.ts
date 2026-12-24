import { describe, expect, it } from 'vitest'
import { rankedValues, suggestObservations } from '../src/domain/recommend'
import { suggestStations, suggestTrainPairs } from '../src/domain/suggest'
import { clockGap } from '../src/domain/time'
import type { Trip } from '../src/domain/types'
import { mkTrip } from './helpers'

// 2026-03-09 는 월요일
const TODAY = '2026-03-09'
const many = (n: number, p: Partial<Trip>) => Array.from({ length: n }, () => mkTrip({ date: '2026-03-04', ...p }))
const morning = many(30, { boardTime: '08:00', line: '1호선', boardPlace: '가역', trainOrigin: '차', trainDestination: '라', initialSeat: 'seated', crowding: 'free' })
const evening = many(3, { boardTime: '18:20', line: '2호선', boardPlace: '나역', trainOrigin: '카', trainDestination: '마' })
const at = (hm: string, trips: Trip[]) => suggestObservations(trips, { today: TODAY, hm, mode: 'subway' })

describe('관찰 추천', () => {
  it('훨씬 많이 탔어도 다른 시간대의 기록은 추천하지 않는다', () => {
    const s = at('18:30', [...morning, ...evening])
    expect(s.map((x) => x.label)).toEqual(['2호선 나역 마행'])
    expect(s[0].reasons).toEqual(['비슷한 시간대', '탑승 3회'])
    expect(at('08:10', [...morning, ...evening])[0].fields.line).toBe('1호선')
  })
  it('그 시간대의 기록이 없거나 시각을 모르면 추천하지 않는다', () => {
    expect(at('13:00', [...morning, ...evening])).toEqual([])
    expect(at('08:00', many(5, { boardTime: null, line: '1호선', boardPlace: '가역' }))).toEqual([])
  })
  it('같은 횟수면 시각이 가깝고, 같은 요일이고, 최근이고, 관찰한 기록이 먼저다', () => {
    const a: Partial<Trip> = { boardTime: '08:00', line: '1호선', boardPlace: '가역' }
    const b: Partial<Trip> = { ...a, line: '2호선' }
    const first = (x: Partial<Trip>) => at('08:00', [...many(2, a), ...many(2, { ...b, ...x })])[0].fields.line
    expect(at('08:00', [...many(2, { ...a, boardTime: '08:40' }), ...many(2, b)])[0].fields.line).toBe('2호선')
    expect(first({ date: '2026-03-02' })).toBe('2호선')
    expect(first({ kind: 'observed' })).toBe('2호선')
    expect(at('08:00', [...many(2, { ...a, date: '2025-09-03' }), ...many(2, b)])[0].fields.line).toBe('2호선')
  })
  it('자정을 넘겨도 가까운 시각으로 보고, 놓친 기록은 세지 않는다', () => {
    expect(clockGap('23:50', '00:10')).toBe(20)
    expect(at('00:10', many(1, { boardTime: '23:50', line: '1호선', boardPlace: '가역' }))).toHaveLength(1)
    expect(at('08:00', many(3, { kind: 'missed', boardTime: '08:00', line: '1호선', boardPlace: '가역' }))).toEqual([])
  })
  it('좌석·혼잡도·하차역은 채우지 않는다', () => {
    expect(Object.keys(at('08:00', morning)[0].fields).sort()).toEqual(['boardPlace', 'line', 'mode', 'trainDestination', 'trainOrigin'])
  })
  it('역·운행 구간·노선 칩도 시간대가 맞는 값을 앞에 두고, 시각을 주지 않으면 원래 순서다', () => {
    const trips = [...morning, ...evening]
    const o = { line: null, role: 'board' as const }
    expect(suggestStations(trips, { ...o, nearTime: '18:30' }).map((s) => s.value)).toEqual(['나역', '가역'])
    expect(suggestStations(trips, o).map((s) => s.value)).toEqual(['가역', '나역'])
    expect(suggestTrainPairs(trips, { line: null, nearTime: '18:30' })[0].destination).toBe('마')
    expect(suggestTrainPairs(trips, { line: null })[0].destination).toBe('라')
    expect(rankedValues(trips, (t) => t.line, undefined, 8, '18:30')[0].value).toBe('2호선')
  })
})
