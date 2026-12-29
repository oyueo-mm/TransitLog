import { describe, expect, it } from 'vitest'
import { EMPTY_FILTERS, activeFilterCount, normalizeFilters, search, toRecords, type SearchFilters } from '../src/domain/search'
import { activeConditions, whenLabel } from '../src/domain/searchAssist'
import { changeRole, dayCounts, monthRange, pickPlace, placeLabel, placeOptions, roleOf, shiftMonth } from '../src/domain/whereWhen'
import { mkTrip } from './helpers'

const F = (p: Partial<SearchFilters> = {}): SearchFilters => ({ ...EMPTY_FILTERS, ...p })
const TODAY = '2026-03-04'
// 가상 데이터 (실제 기록이 아님)
const recs = toRecords(
  [
    mkTrip({ date: '2026-03-02', boardPlace: '가가역', alightPlace: '나나역' }),
    mkTrip({ date: '2026-03-02', boardPlace: '나나역', alightPlace: '가가' }),
    mkTrip({ date: '2026-03-03', boardPlace: '가가역', alightPlace: '가가역' }),
    mkTrip({ date: '2026-02-10', boardPlace: '다다역', alightPlace: null }),
  ],
  [],
)
const brief = (f: SearchFilters, role: 'any' | 'board' | 'alight', q = '') => placeOptions(recs, f, TODAY, role, q).map((o) => `${o.value} ${o.count}`)

describe('어디에서', () => {
  it('타거나 내린 기록을 함께 찾고, 장소를 모르는 기록은 맞추지 않는다', () => {
    expect(search(recs, F({ places: ['가가'] }), TODAY)).toHaveLength(3)
    expect(search(recs, F({ places: ['다다역'] }), TODAY)).toHaveLength(1)
    expect(search(recs, F(pickPlace('alight', '다다역')), TODAY)).toHaveLength(0)
  })

  it('건수는 날짜 조건을 반영하고 실제로 골랐을 때의 결과와 같다', () => {
    expect(brief(F(), 'any')).toEqual(['가가역 3', '나나역 2', '다다역 1'])
    expect(brief(F(), 'alight')).toEqual(['가가역 2', '나나역 1'])
    const day = F({ quick: 'custom', dateFrom: '2026-03-02', dateTo: '2026-03-02' })
    expect(brief(day, 'any')).toEqual(['가가역 2', '나나역 2'])
    expect(brief(day, 'any', '다다')).toEqual(['다다역 0']) // 이름으로 찾으면 0건도 보여 준다
    for (const role of ['any', 'board', 'alight'] as const)
      for (const o of placeOptions(recs, day, TODAY, role)) expect(search(recs, { ...day, ...pickPlace(role, o.value) }, TODAY)).toHaveLength(o.count)
  })

  it('역할을 바꿔도 고른 장소를 유지하고, 탄 곳과 내린 곳은 함께 건다', () => {
    let f = F(pickPlace('any', '가가역'))
    f = { ...f, ...changeRole(f, 'board') }
    expect(f).toMatchObject({ places: [], boardStations: ['가가역'] })
    f = { ...f, ...changeRole(f, 'alight') }
    f = { ...f, ...pickPlace('alight', '나나역') }
    expect(placeLabel(f)).toBe('가가역 승차 → 나나역 하차')
    expect(search(recs, f, TODAY)).toHaveLength(1)
    f = { ...f, ...changeRole(f, 'any') }
    expect([placeLabel(f), roleOf(f)]).toEqual(['가가역', 'any'])
  })

  it('장소 조건도 세고, 보관했다 되살려도 유지된다', () => {
    const f = F({ places: ['가가역'] })
    expect(activeFilterCount(f)).toBe(1)
    expect(activeConditions(f)).toEqual([{ label: '가가역', clear: { places: [] } }])
    expect(normalizeFilters(JSON.parse(JSON.stringify(f)))).toEqual(f)
  })
})

describe('언제', () => {
  it('날짜별 건수는 장소를 반영하고 이미 고른 날짜는 무시한다', () => {
    expect([...dayCounts(recs, F({ places: ['나나역'], quick: 'today' }), TODAY)]).toEqual([['2026-03-02', 2]])
  })

  it('하루·한 달·범위를 알아보기 쉽게 읽고, 달 계산은 연말과 윤년을 넘긴다', () => {
    const l = (dateFrom: string | null, dateTo: string | null) => whenLabel(F({ quick: 'custom', dateFrom, dateTo }))
    expect(l('2026-03-02', '2026-03-02')).toBe('2026년 3월 2일 (월)')
    expect(whenLabel(F({ quick: 'custom', dateFrom: '2026-03-02', dateTo: '2026-03-02' }), TODAY)).toBe('3월 2일 (월)')
    expect(l('2026-02-01', '2026-02-28')).toBe('2026년 2월')
    expect(l('2026-02-01', null)).toBe('2026-02-01~지금')
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect([shiftMonth('2026-12', 1), shiftMonth('2026-01', -1)]).toEqual(['2027-01', '2025-12'])
  })
})
