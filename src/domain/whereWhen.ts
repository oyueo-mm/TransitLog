import { norm, search, suggestionsFrom, type SearchFilters, type SearchRecord } from './search'
import { stationKey } from './stations'
import { dateStr } from './time'

/** 검색의 두 축 '어디에서'와 '언제'를 고르는 계산 (순수 함수). 장소와 건수는 모두 저장된 기록에서만 나온다. */

/** any(모두): 타거나 내린 곳, board: 탄 곳, alight: 내린 곳 */
export type PlaceRole = 'any' | 'board' | 'alight'
export const PLACE_ROLE_LABEL: Record<PlaceRole, string> = { any: '모두', board: '탄 곳', alight: '내린 곳' }
export const PLACE_KEY = { any: 'places', board: 'boardStations', alight: 'alightStations' } as const

export const NO_PLACE: Partial<SearchFilters> = { places: [], boardStations: [], alightStations: [] }
export const NO_DATE: Partial<SearchFilters> = { quick: 'all', dateFrom: null, dateTo: null }

export function roleOf(f: SearchFilters): PlaceRole {
  return f.boardStations.length ? 'board' : f.alightStations.length ? 'alight' : 'any'
}

/** 장소를 고른다. '타거나 내린 곳'은 탄 곳·내린 곳을 대신하고, 탄 곳과 내린 곳은 함께 걸 수 있다(가가에서 타서 나나에서 내린 기록) */
export function pickPlace(role: PlaceRole, value: string | null): Partial<SearchFilters> {
  const values = value === null ? [] : [value]
  return role === 'any' ? { ...NO_PLACE, places: values } : { places: [], [PLACE_KEY[role]]: values }
}

/** 고른 장소는 그대로 두고 역할만 바꾼다. 탄 곳에서 내린 곳으로 갈 때는 둘을 함께 걸 수 있게 옮기지 않는다 */
export function changeRole(f: SearchFilters, role: PlaceRole): Partial<SearchFilters> {
  if (role !== 'any') return f.places.length ? { ...NO_PLACE, [PLACE_KEY[role]]: f.places } : {}
  // 탄 곳과 내린 곳이 둘 다 있으면 한 곳으로 합칠 수 없으므로 탄 곳만 남긴다
  const values = f.boardStations.length ? f.boardStations : f.alightStations
  return values.length ? { ...NO_PLACE, places: values } : {}
}

export function placeLabel(f: SearchFilters): string | null {
  const names = (values: string[]) => (values.length > 1 ? `${values[0]} 외 ${values.length - 1}곳` : values[0])
  const parts = [
    f.places.length ? names(f.places) : '',
    f.boardStations.length ? `${names(f.boardStations)} 승차` : '',
    f.alightStations.length ? `${names(f.alightStations)} 하차` : '',
  ].filter(Boolean)
  return parts.length ? parts.join(' → ') : null
}

export interface PlaceOption {
  value: string
  count: number
}

/** 고를 수 있는 장소와, 나머지 조건(날짜 등)은 그대로 둔 채 골랐을 때의 건수. 많은 순 */
export function placeOptions(records: SearchRecord[], f: SearchFilters, today: string, role: PlaceRole, query = ''): PlaceOption[] {
  const placesOf = (r: SearchRecord) => [role === 'alight' ? null : r.trip.boardPlace, role === 'board' ? null : r.trip.alightPlace]
  const counts = new Map<string, number>()
  for (const m of search(records, { ...f, ...pickPlace(role, null) }, today)) {
    for (const k of new Set(placesOf(m.rec).map(stationKey).filter(Boolean))) counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const q = norm(query)
  const qk = norm(stationKey(query))
  const inRole = new Set(records.flatMap(placesOf).map(stationKey))
  // 표기는 역할과 관계없이 전체 기록에서 가장 많이 쓴 것으로 통일한다
  return suggestionsFrom(records.flatMap((r) => [r.trip.boardPlace, r.trip.alightPlace]), Infinity)
    .filter((value) => inRole.has(stationKey(value)))
    .map((value) => ({ value, count: counts.get(stationKey(value)) ?? 0 }))
    .filter((o) => (q ? norm(o.value).includes(q) || norm(stationKey(o.value)).includes(qk) : o.count > 0))
    .sort((a, b) => b.count - a.count)
}

/** 날짜 조건만 빼고 나머지 조건(장소 등)에 맞는 기록의 날짜별 건수 */
export function dayCounts(records: SearchRecord[], f: SearchFilters, today: string): Map<string, number> {
  const out = new Map<string, number>()
  for (const m of search(records, { ...f, ...NO_DATE }, today)) out.set(m.rec.trip.date, (out.get(m.rec.trip.date) ?? 0) + 1)
  return out
}

/** 'YYYY-MM' 한 달의 첫날과 마지막 날 */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number)
  return { from: `${month}-01`, to: dateStr(new Date(y, m, 0)) }
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  return dateStr(new Date(y, m - 1 + n, 1)).slice(0, 7)
}
