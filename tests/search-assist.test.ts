import { describe, expect, it } from 'vitest'
import { EMPTY_FILTERS, activeFilterCount, search, toRecords, type SearchFilters } from '../src/domain/search'
import { activeConditions, highlightParts, relaxations, suggestFilters } from '../src/domain/searchAssist'
import { mkTrip } from './helpers'

const F = (p: Partial<SearchFilters> = {}): SearchFilters => ({ ...EMPTY_FILTERS, ...p })
const TODAY = '2026-03-04'
// 가상 데이터 (실제 기록이 아님)
const recs = toRecords(
  [
    mkTrip({ date: '2026-03-02', line: '1호선', boardPlace: '가가역', alightPlace: '나나역', boardTime: '08:00' }),
    mkTrip({ date: '2026-03-03', line: '1호선', boardPlace: '가가', alightPlace: '다다역', boardTime: '09:00' }),
    mkTrip({ date: '2026-03-04', line: '나무선', boardPlace: '나나역', alightPlace: '가가역', boardTime: '18:00' }),
  ],
  [],
)
const brief = (f: SearchFilters) => suggestFilters(recs, f, TODAY).map((s) => `${s.kind} ${s.value} ${s.count}`)

describe('조건 제안', () => {
  it('입력한 말과 맞는 노선·승차·하차를 건수와 함께, 표기가 다른 같은 역은 하나로 제안한다', () => {
    expect(brief(F({ q: '나' })).sort()).toEqual(['노선 나무선 1', '승차 나나역 1', '하차 나나역 1'].sort())
    expect(brief(F({ q: '가가역' }))).toHaveLength(2)
    expect(brief(F({ q: '1 호 선' }))).toEqual(['노선 1호선 2'])
    expect(brief(F())).toEqual([])
    expect(brief(F({ q: '없는역' }))).toEqual([])
  })

  it('마지막 단어만 조건으로 바꾸고 앞 단어는 검색어로 남기며, 건수는 실제 결과와 같다', () => {
    const f = F({ q: '1호선 다다' })
    const [s] = suggestFilters(recs, f, TODAY)
    expect(s).toMatchObject({ kind: '하차', value: '다다역', count: 1, patch: { q: '1호선', alightStations: ['다다역'] } })
    expect(search(recs, { ...f, ...s.patch }, TODAY)).toHaveLength(s.count)
  })

  it('이미 고른 값과 결과가 없는 값은 제안하지 않는다', () => {
    expect(brief(F({ q: '1호선', lines: ['1호선'] }))).toEqual([])
    expect(brief(F({ q: '나무', boardStations: ['가가역'] }))).toEqual([])
  })
})

describe('결과가 없을 때 풀 조건', () => {
  it('하나만 풀면 결과가 나오는 조건을 많은 순으로 준다', () => {
    const f = F({ q: '나무선', boardStations: ['가가역'] })
    expect(search(recs, f, TODAY)).toHaveLength(0)
    expect(relaxations(recs, f, TODAY).map((c) => [c.label, c.count])).toEqual([['검색어 ‘나무선’', 2], ['승차 가가역', 1]])
  })
})

it('걸린 조건은 빠짐없이 나오고, 모두 풀면 빈 조건이 된다', () => {
  let f = F({ quick: 'week', lines: ['1호선', '2호선'], weekdays: [1], boardFrom: '08:00', alightTo: '10:00', durMin: 3, cars: [2], delay: ['yes'], purposes: ['to_school'], seatInitial: ['seated'] })
  expect(activeConditions(f)).toHaveLength(11)
  while (activeConditions(f).length) f = { ...f, ...activeConditions(f)[0].clear }
  expect(activeFilterCount(f)).toBe(0)
})

it('강조: 띄어쓰기·끝의 역을 무시하고 원래 글자는 그대로 둔다', () => {
  const hit = (t: string, q: string) => highlightParts(t, q).filter((p) => p.hit).map((p) => p.text)
  expect(hit('고래 언덕역', '고래언덕')).toEqual(['고래 언덕'])
  expect(hit('고래언덕', '고래언덕역')).toEqual(['고래언덕'])
  expect(hit('나나역', '가가')).toEqual([])
  expect(highlightParts('고래 언덕역', '언').map((p) => p.text).join('')).toBe('고래 언덕역')
})
