import { norm, search, suggestionsFrom, type QuickRange, type SearchFilters, type SearchRecord } from './search'
import { stationKey } from './stations'
import { parseDate, WEEKDAY_NAMES } from './time'
import { monthRange } from './whereWhen'
import { CROWDING_LABEL, KIND_LABEL, MODE_LABEL, PURPOSE_LABEL, SIDE_LABEL } from './types'

/** 검색을 덜 입력하고도 하게 돕는 계산 (순수 함수). 제안하는 값은 모두 저장된 기록에서만 나온다. */

export const QUICK_LABEL: Record<QuickRange, string> = {
  all: '전체',
  today: '오늘',
  week: '이번 주',
  month: '이번 달',
  '30': '최근 30일',
  '90': '최근 90일',
  custom: '직접 지정',
}

/** 고른 기간을 짧게. 하루나 한 달을 통째로 고르면 그렇게 읽고, 올해 날짜면 연도를 뺀다 */
export function whenLabel(f: SearchFilters, today = ''): string {
  if (f.quick !== 'custom') return QUICK_LABEL[f.quick]
  const { dateFrom: from, dateTo: to } = f
  if (!from && !to) return QUICK_LABEL.all
  if (from && from === to) {
    const [y, m, d] = from.split('-')
    return `${y === today.slice(0, 4) ? '' : `${y}년 `}${Number(m)}월 ${Number(d)}일 (${WEEKDAY_NAMES[parseDate(from).getDay()]})`
  }
  if (from && to) {
    const month = from.slice(0, 7)
    const whole = monthRange(month)
    if (from === whole.from && to === whole.to) return `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`
  }
  return `${from ?? '처음'}~${to ?? '지금'}`
}

export interface Condition {
  label: string
  /** 이 조건만 풀 때 덮어쓸 값 */
  clear: Partial<SearchFilters>
}

/** 걸려 있는 조건(검색어 제외). 필터를 접어 두어도 빠짐없이 보여 준다 */
export function activeConditions(f: SearchFilters): Condition[] {
  const out: Condition[] = []
  const each = <K extends keyof SearchFilters>(key: K, label: (v: SearchFilters[K] extends Array<infer T> ? T : never) => string) => {
    const values = f[key] as unknown as Array<SearchFilters[K] extends Array<infer T> ? T : never>
    for (const v of values) out.push({ label: label(v), clear: { [key]: values.filter((x) => x !== v) } as Partial<SearchFilters> })
  }
  if (f.quick !== 'all') out.push({ label: whenLabel(f), clear: { quick: 'all', dateFrom: null, dateTo: null } })
  each('lines', (v) => v)
  each('places', (v) => v)
  each('boardStations', (v) => `승차 ${v}`)
  each('alightStations', (v) => `하차 ${v}`)
  each('seatOutcome', (v) => ({ initial: '처음부터 착석', mid: '중간 착석', ever: '한 번이라도 착석', stoodAll: '끝까지 서 있었음', unknown: '착석 여부 미확인' })[v])
  each('weekdays', (v) => `${WEEKDAY_NAMES[v]}요일`)
  each('seatInitial', (v) => ({ standing: '서서 탑승', seated: '앉아서 탑승', unrecorded: '좌석 미기록' })[v])
  if (f.boardFrom || f.boardTo) out.push({ label: `승차 ${f.boardFrom ?? '00:00'}~${f.boardTo ?? '23:59'}`, clear: { boardFrom: null, boardTo: null } })
  each('modes', (v) => MODE_LABEL[v])
  each('kinds', (v) => KIND_LABEL[v])
  each('purposes', (v) => `목적 ${PURPOSE_LABEL[v]}`)
  each('origins', (v) => `${v} 출발 열차`)
  each('destinations', (v) => `${v}행`)
  if (f.alightFrom || f.alightTo) out.push({ label: `하차 ${f.alightFrom ?? '00:00'}~${f.alightTo ?? '23:59'}`, clear: { alightFrom: null, alightTo: null } })
  if (f.durMin !== null || f.durMax !== null) out.push({ label: `소요 ${f.durMin ?? 0}~${f.durMax ?? ''}분`, clear: { durMin: null, durMax: null } })
  each('seatChange', (v) => ({ midSeat: '중간 착석함', stoodAll: '끝까지 서서 이동', seatedAll: '끝까지 앉아서 이동', unconfirmed: '좌석 변화 미확인' })[v])
  each('seatFinal', (v) => `최종 ${{ seated: '앉음', standing: '서 있음', unknown: '미확인' }[v]}`)
  each('cars', (v) => `${v}칸`)
  each('doors', (v) => `${v}문`)
  each('sides', (v) => SIDE_LABEL[v])
  each('waitOrders', (v) => `대기 ${v}번째`)
  each('crowding', (v) => `혼잡도 ${CROWDING_LABEL[v]}`)
  each('delay', (v) => ({ yes: '지연 있음', no: '지연 없음', unrecorded: '지연 미기록' })[v])
  return out
}

export interface Relaxation extends Condition {
  count: number
}

/** 결과가 없을 때: 하나만 풀면 결과가 나오는 조건을 많이 나오는 순으로 */
export function relaxations(records: SearchRecord[], f: SearchFilters, today: string, limit = 3): Relaxation[] {
  const conditions = activeConditions(f)
  if (f.q.trim()) conditions.unshift({ label: `검색어 ‘${f.q.trim()}’`, clear: { q: '' } })
  return conditions
    .map((c) => ({ ...c, count: search(records, { ...f, ...c.clear }, today).length }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
}

export interface FilterSuggestion {
  kind: '노선' | '승차' | '하차'
  value: string
  count: number
  /** 고르면 적용할 값 (해당 검색어는 조건으로 바뀌므로 지운다) */
  patch: Partial<SearchFilters>
}

/** 입력 중인 말과 맞는 노선·승차역·하차역을 조건으로 제안한다. 고르면 나올 건수를 함께 준다 */
export function suggestFilters(records: SearchRecord[], f: SearchFilters, today: string, limit = 5): FilterSuggestion[] {
  const tokens = f.q.split(/[\s,]+/).filter(Boolean)
  if (tokens.length === 0) return []
  const kinds = [
    { kind: '노선' as const, key: 'lines' as const, all: suggestionsFrom(records.map((r) => r.trip.line), Infinity) },
    { kind: '승차' as const, key: 'boardStations' as const, all: suggestionsFrom(records.map((r) => r.trip.boardPlace), Infinity) },
    { kind: '하차' as const, key: 'alightStations' as const, all: suggestionsFrom(records.map((r) => r.trip.alightPlace), Infinity) },
  ]
  const collect = (word: string, rest: string): FilterSuggestion[] => {
    const token = norm(word)
    const station = norm(stationKey(word))
    return kinds.flatMap(({ kind, key, all }) =>
      all
        .filter((v) => !f[key].includes(v) && (norm(v).includes(token) || (key !== 'lines' && norm(stationKey(v)).includes(station))))
        .slice(0, 4)
        .map((value) => {
          const patch: Partial<SearchFilters> = { q: rest, [key]: [...f[key], value] }
          return { kind, value, patch, count: search(records, { ...f, ...patch }, today).length }
        })
        .filter((s) => s.count > 0),
    )
  }
  // '1 호 선'처럼 띄어 쓴 이름은 통째로 먼저 맞추고, 안 맞으면 마지막 단어만 본다
  let found = collect(tokens.join(''), '')
  if (found.length === 0 && tokens.length > 1) found = collect(tokens[tokens.length - 1], tokens.slice(0, -1).join(' '))
  return found.sort((a, b) => b.count - a.count).slice(0, limit)
}

/** 글자를 검색어와 맞은 부분과 아닌 부분으로 나눈다 (공백·대소문자·끝의 '역' 무시) */
export function highlightParts(text: string, q: string): Array<{ text: string; hit: boolean }> {
  const src = [...text.normalize('NFC')]
  const at: number[] = []
  let flat = ''
  src.forEach((ch, i) => {
    for (const c of norm(ch)) {
      flat += c
      at.push(i)
    }
  })
  const on = new Array<boolean>(src.length).fill(false)
  for (const raw of q.split(/[\s,]+/).filter(Boolean)) {
    const token = norm(raw)
    const word = [token, norm(stationKey(raw)), token.length > 2 ? token.replace(/(행|방향)$/, '') : ''].find((w) => w && flat.includes(w))
    if (!word) continue
    for (let p = flat.indexOf(word); p >= 0; p = flat.indexOf(word, p + word.length)) on.fill(true, at[p], at[p + word.length - 1] + 1)
  }
  const out: Array<{ text: string; hit: boolean }> = []
  src.forEach((ch, i) => {
    const last = out[out.length - 1]
    if (last && last.hit === on[i]) last.text += ch
    else out.push({ text: ch, hit: on[i] })
  })
  return out
}
