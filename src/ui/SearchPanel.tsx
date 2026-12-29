import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Clock3, Search, SlidersHorizontal, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  EMPTY_FILTERS,
  activeFilterCount,
  groupByDate,
  groupByBoardTime,
  normalizeFilters,
  search,
  sortMatches,
  suggestionsFrom,
  toRecords,
  type DelayFilter,
  type QuickRange,
  type SearchFilters,
  type SearchMatch,
  type SeatChange,
  type SeatFinal,
  type SeatInitial,
  type SeatOutcome,
  type SortKey,
  type TimeStep,
} from '../domain/search'
import { QUICK_LABEL, activeConditions, highlightParts, relaxations, suggestFilters } from '../domain/searchAssist'
import { formatHm, parseDate, parseHm, todayStr, WEEKDAY_NAMES } from '../domain/time'
import { CROWDING_LABEL, KIND_LABEL, MODE_LABEL, PURPOSE_LABEL, SIDE_LABEL, type Crowding, type Mode, type Purpose, type RecordKind, type SeatEvent, type Side, type Trip } from '../domain/types'
import { Empty } from './common'
import { LineBadge } from './LineBadge'
import { SeatStatus } from './SeatStatus'
import { RideTimes } from './RideTimes'
import { seatChangePath } from '../domain/seatCard'
import { formatTrainRoute } from '../domain/stations'
import { SearchMultiSelect } from './SearchMultiSelect'
import { CollapsedTimeInput } from './CollapsedTimeInput'

const PAGE = 30
const QUICK_ORDER: QuickRange[] = ['all', 'today', 'week', 'month', '30', '90', 'custom']
const STORE_KEY = 'transitlog.search.v1'

interface Saved {
  filters: SearchFilters
  sort: SortKey
  shown: number
  open: boolean
  /** 필터 영역을 펼쳤는지 */
  panel: boolean
  scrollY: number
  group: 'date' | 'time' | 'none'
  step: TimeStep
  center: string
  windowSize: number | null
}

function load(): Saved {
  try {
    const raw = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? 'null') as Partial<Saved> | null
    if (raw) {
      return {
        filters: normalizeFilters(raw.filters),
        sort: (['newest', 'oldest', 'timeAsc', 'timeDesc', 'durationDesc', 'durationAsc'] as SortKey[]).includes(raw.sort as SortKey) ? (raw.sort as SortKey) : 'newest',
        shown: typeof raw.shown === 'number' && raw.shown >= PAGE ? raw.shown : PAGE,
        open: !!raw.open,
        panel: !!raw.panel,
        scrollY: typeof raw.scrollY === 'number' ? raw.scrollY : 0,
        group: raw.group === 'time' || raw.group === 'none' ? raw.group : 'date',
        step: ([5, 10, 15, 30, 60] as number[]).includes(raw.step as number) ? raw.step as TimeStep : 15,
        center: typeof raw.center === 'string' && parseHm(raw.center) !== null ? raw.center : '08:00',
        windowSize: [5, 10, 15, 20, 30, 60, 120].includes(raw.windowSize as number) ? raw.windowSize as number : null,
      }
    }
  } catch {
    /* 저장소를 쓸 수 없으면 기본값으로 시작 */
  }
  return { filters: EMPTY_FILTERS, sort: 'newest', shown: PAGE, open: false, panel: false, scrollY: 0, group: 'date', step: 15, center: '08:00', windowSize: null }
}

function save(s: Saved) {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(s))
  } catch {
    /* 저장하지 못해도 화면은 동작한다 */
  }
}

function Single<T extends string | number>({ label, options, values, onChange, hint }: { label: string; options: Array<{ value: T; label: string }>; values: T[]; onChange: (v: T[]) => void; hint?: string }) {
  const id = useId()
  return (
    <div className="field search-single" role="group" aria-label={label}>
      <label className="field-label" htmlFor={id}>{label}</label>
      <select id={id} aria-label={label} value={values[0] === undefined ? '' : String(values[0])} onChange={(event) => {
        const found = options.find((option) => String(option.value) === event.target.value)
        onChange(found ? [found.value] : [])
      }}>
        <option value="">전체</option>
        {options.map((option) => <option key={String(option.value)} value={String(option.value)}>{option.label}</option>)}
      </select>
      {hint && <div className="hint">{hint}</div>}
    </div>
  )
}
function Range({ label, from, to, onChange, kind }: { label: string; from: string | null; to: string | null; onChange: (a: string | null, b: string | null) => void; kind: 'time' | 'date' }) {
  if (kind === 'time') {
    return (
      <div className="field search-time-field" role="group" aria-label={label}>
        <div className="field-label">{label}</div>
        <div className="search-time-range">
          <CollapsedTimeInput label={`${label} 시작`} value={from} onChange={(v) => onChange(v, to)} />
          <CollapsedTimeInput label={`${label} 끝`} value={to} onChange={(v) => onChange(from, v)} />
        </div>
      </div>
    )
  }
  return (
    <div className="field" role="group" aria-label={label}>
      <div className="field-label">{label}</div>
      <div className="field-row">
        <input type={kind} aria-label={`${label} 시작`} value={from ?? ''} onChange={(e) => onChange(e.target.value || null, to)} />
        <span className="suffix" aria-hidden="true">
          ~
        </span>
        <input type={kind} aria-label={`${label} 끝`} value={to ?? ''} onChange={(e) => onChange(from, e.target.value || null)} />
      </div>
    </div>
  )
}

const num = (s: string): number | null => {
  if (s.trim() === '') return null
  const n = Number(s)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null
}

/** 기록에서 나온 값(숫자)만 선택지로 */
const distinct = (vals: Array<number | null>): number[] => [...new Set(vals.filter((v): v is number => v !== null))].sort((a, b) => a - b)

/** 카드에 이미 보이는 항목은 그 자리에서 강조하므로 따로 적지 않는다 */
const SHOWN_IN_CARD = /^(승차역|하차역|열차 출발지|행선지|사건|메모): /

function Highlight({ m }: { m: SearchMatch }) {
  const where = [...new Set(m.hits.flatMap((h) => h.where))].filter((w) => !SHOWN_IN_CARD.test(w))
  if (where.length === 0) return null
  return (
    <div className="match-tags" aria-label="일치한 항목">
      <span className="muted small">일치:</span>
      {where.slice(0, 6).map((w) => (
        <mark key={w}>{w}</mark>
      ))}
    </div>
  )
}

function Marked({ text, q }: { text: string; q: string }) {
  if (!q.trim()) return text
  return highlightParts(text, q).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))
}

function SearchResultCard({ m, showDate }: { m: SearchMatch; showDate: boolean }) {
  const t = m.rec.trip
  const q = m.hits.map((h) => h.token).join(' ')
  const train = formatTrainRoute(t.trainOrigin, t.trainDestination)
  const noteHit = m.hits.some((h) => h.where.some((w) => w.startsWith('메모: ')))
  const position = [t.car !== null ? `${t.car}칸` : null, t.door !== null ? `${t.door}문` : null].filter(Boolean).join(' · ')
  const seatPath = seatChangePath(t, m.rec.events)
  return (
    <Link className="card search-card" to={`/trip/${t.id}`} state={{ from: '/search' }}>
      <div className="card-summary">
        <LineBadge line={t.line} mode={t.mode} />
        {t.kind === 'ride' ? <SeatStatus trip={t} events={m.rec.events} summary={m.rec.facts.summary} /> : <span className={`badge kind-${t.kind}`}>{KIND_LABEL[t.kind]}</span>}
      </div>
      <div className="search-card-route">
        <strong>{t.boardPlace ? <Marked text={t.boardPlace} q={q} /> : '승차역 미기록'} → {t.alightPlace ? <Marked text={t.alightPlace} q={q} /> : '하차역 미기록'}</strong>
      </div>
      <RideTimes trip={t} showDate={showDate} />
      {train && <div className="muted small"><Marked text={train} q={q} /></div>}
      {seatPath && <div className="seat-change-path">{seatPath}</div>}
      {(position || t.purpose || t.crowding) && <div className="muted small">{[position, t.purpose ? PURPOSE_LABEL[t.purpose] : null, t.crowding ? CROWDING_LABEL[t.crowding] : null].filter(Boolean).join(' · ')}</div>}
      {(t.incident || (t.delayMinutes ?? 0) > 0) && <div className="card-sub warn"><Marked text={[t.incident, t.delayMinutes ? `${t.delayMinutes}분 지연` : ''].filter(Boolean).join(' · ')} q={q} /></div>}
      {t.note && <div className={`card-note ${noteHit ? '' : 'search-card-note'}`}><Marked text={t.note} q={q} /></div>}
      <Highlight m={m} />
    </Link>
  )
}

export function SearchPanel({ trips, events }: { trips: Trip[]; events: SeatEvent[] }) {
  const [urlParams] = useSearchParams()
  const [init] = useState(() => {
    const saved = load()
    if (![...urlParams.keys()].length) return saved
    const boardFrom = urlParams.get('boardFrom')
    const boardTo = urlParams.get('boardTo')
    const from = urlParams.get('dateFrom')
    const to = urlParams.get('dateTo')
    const line = urlParams.get('line')
    const useTime = boardFrom !== null || boardTo !== null
    const useDate = from !== null || to !== null
    if (!useTime && !useDate && !line) return saved
    return {
      ...saved,
      group: 'time' as const,
      filters: {
        ...EMPTY_FILTERS,
        boardFrom: boardFrom && parseHm(boardFrom) !== null ? boardFrom : null,
        boardTo: boardTo && parseHm(boardTo) !== null ? boardTo : null,
        quick: useDate ? 'custom' as const : 'all' as const,
        dateFrom: from || null,
        dateTo: to || null,
        lines: line ? [line] : [],
      },
      shown: PAGE,
      scrollY: 0,
      windowSize: null,
    }
  })
  const [filters, setFilters] = useState<SearchFilters>(init.filters)
  const [sort, setSort] = useState<SortKey>(init.sort)
  const [shown, setShown] = useState(init.shown)
  const [open, setOpen] = useState(init.open)
  const [panel, setPanel] = useState(init.panel)
  const [group, setGroup] = useState(init.group)
  const [step, setStep] = useState<TimeStep>(init.step)
  const [center, setCenter] = useState(init.center)
  const [windowSize, setWindowSize] = useState<number | null>(init.windowSize)
  const scrollRef = useRef(init.scrollY)
  const restored = useRef(false)

  const set = useCallback((p: Partial<SearchFilters>) => {
    setFilters((f) => ({ ...f, ...p }))
    setShown(PAGE)
  }, [])
  /** 조건 하나를 푼다. 승차 시각을 풀면 기준 시각 범위 선택도 함께 비운다 */
  const clear = (p: Partial<SearchFilters>) => {
    if ('boardFrom' in p) setWindowSize(null)
    set(p)
  }

  // 상태와 스크롤 위치를 보관해 상세 화면에서 돌아와도 그대로 보이게 한다
  useEffect(() => {
    save({ filters, sort, shown, open, panel, scrollY: scrollRef.current, group, step, center, windowSize })
  }, [filters, sort, shown, open, panel, group, step, center, windowSize])
  useEffect(() => {
    let t: number | undefined
    const onScroll = () => {
      window.clearTimeout(t)
      t = window.setTimeout(() => {
        scrollRef.current = window.scrollY
        save({ filters, sort, shown, open, panel, scrollY: window.scrollY, group, step, center, windowSize })
      }, 120)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.clearTimeout(t)
    }
  }, [filters, sort, shown, open, panel, group, step, center, windowSize])

  const today = todayStr()
  const records = useMemo(() => toRecords(trips, events), [trips, events])
  const matches = useMemo(() => sortMatches(search(records, filters, today), sort), [records, filters, sort, today])
  const visible = matches.slice(0, shown)
  const grouped = useMemo(() => group === 'time' ? groupByBoardTime(visible, step, sort === 'timeDesc') : group === 'none' ? [['검색 결과', visible] as [string, SearchMatch[]]] : groupByDate(visible), [visible, group, step, sort])

  // 처음 한 번, 보관한 스크롤 위치로 복원
  useEffect(() => {
    if (restored.current || records.length === 0) return
    restored.current = true
    if (scrollRef.current > 0) requestAnimationFrame(() => window.scrollTo(0, scrollRef.current))
  }, [records.length])

  // 자동 완성 후보: 저장된 기록에서만
  const sug = useMemo(
    () => ({
      lines: suggestionsFrom(trips.map((t) => t.line), Infinity),
      board: suggestionsFrom(trips.map((t) => t.boardPlace), Infinity),
      alight: suggestionsFrom(trips.map((t) => t.alightPlace), Infinity),
      origin: suggestionsFrom(trips.map((t) => t.trainOrigin), Infinity),
      cars: distinct(trips.map((t) => t.car)),
      doors: distinct(trips.map((t) => t.door)),
      waits: distinct(trips.map((t) => t.waitOrder)),
      sides: [...new Set(trips.map((t) => t.side).filter((s): s is Side => !!s))],
    }),
    [trips],
  )

  const count = activeFilterCount(filters)
  const filterCount = count - (filters.q.trim() ? 1 : 0)
  const reset = () => {
    setFilters(EMPTY_FILTERS)
    setShown(PAGE)
    setSort('newest')
    setWindowSize(null)
  }
  const noDur = matches.filter((m) => m.rec.duration === null).length
  const applyTimeWindow = (value: string) => {
    const minutes = Number(value)
    if (![5, 10, 15, 20, 30, 60, 120].includes(minutes)) { setWindowSize(null); return }
    const c = parseHm(center)
    if (c === null) return
    setWindowSize(minutes)
    set({ boardFrom: formatHm(c - minutes), boardTo: formatHm(c + minutes) })
  }
  const changeCenter = (value: string | null) => {
    if (!value) return
    setCenter(value)
    const c = parseHm(value)
    if (windowSize !== null && c !== null) set({ boardFrom: formatHm(c - windowSize), boardTo: formatHm(c + windowSize) })
  }
  const timeActive = filters.boardFrom !== null || filters.boardTo !== null
  const [timeOpen, setTimeOpen] = useState(timeActive)
  const conditions = activeConditions(filters)
  const suggestions = useMemo(() => suggestFilters(records, filters, today), [records, filters, today])
  const relax = useMemo(() => (matches.length === 0 ? relaxations(records, filters, today) : []), [matches.length, records, filters, today])
  // 자주 찾는 조건은 필터를 열지 않고 한 번에 켜고 끈다. 해당하는 기록이 하나도 없으면 보이지 않는다
  const shortcuts: Array<{ label: string; on: boolean; useful: boolean; apply: Partial<SearchFilters>; off: Partial<SearchFilters> }> = [
    ...(['week', 'month'] as const).map((v) => ({ label: QUICK_LABEL[v], on: filters.quick === v, useful: true, apply: { quick: v, dateFrom: null, dateTo: null }, off: { quick: 'all' as const } })),
    ...(['to_school', 'from_school'] as const).map((v) => ({ label: PURPOSE_LABEL[v], on: filters.purposes[0] === v, useful: trips.some((t) => t.purpose === v), apply: { purposes: [v] }, off: { purposes: [] } })),
    { label: '착석', on: filters.seatOutcome.length === 1 && filters.seatOutcome[0] === 'ever', useful: records.some((r) => r.facts.summary.everSeated === true), apply: { seatOutcome: ['ever'] }, off: { seatOutcome: [] } },
    { label: '지연', on: filters.delay[0] === 'yes', useful: trips.some((t) => (t.delayMinutes ?? 0) > 0), apply: { delay: ['yes'] }, off: { delay: [] } },
  ]
  // 입력 중에는 제안이 그 자리를 대신해 결과가 아래로 밀리지 않게 한다
  const showShortcuts = trips.length > 0 && suggestions.length === 0
  // 바로 고르기에서 켜진 것은 그 버튼으로 풀 수 있으므로 칩으로 한 번 더 보이지 않는다
  const onKeys = new Set(shortcuts.filter((s) => showShortcuts && s.on).map((s) => Object.keys(s.off)[0]))
  const chips = conditions.filter((c) => !onKeys.has(Object.keys(c.clear)[0]))
  // 상세 조건을 접어 두어도 그 안에 몇 개가 걸려 있는지 알 수 있게 한다
  const advCount = activeFilterCount({ ...filters, q: '', quick: 'all', dateFrom: null, dateTo: null, boardFrom: null, boardTo: null, seatOutcome: [], lines: [], boardStations: [], alightStations: [], weekdays: [] })

  return (
    <div data-testid="search-panel">
      <div className="search-box">
        <Search size={20} aria-hidden="true" />
        <input id="q" type="search" aria-label="검색" placeholder="노선·역·칸-문(10-3)·착석·메모" value={filters.q} onChange={(e) => set({ q: e.target.value })}
          enterKeyHint="search" autoComplete="off"
          // 결과는 입력하는 대로 나오므로 Enter 는 화면을 가린 키보드만 닫는다
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }} />
      </div>
      {suggestions.length > 0 && <div className="chips search-suggest" role="group" aria-label="조건으로 바꾸기">
        {suggestions.map((s) => <button type="button" className="chip is-small is-suggest" key={`${s.kind} ${s.value}`} onClick={() => set(s.patch)}><span className="muted">{s.kind}</span> {s.value} <span className="muted">{s.count}건</span></button>)}
      </div>}
      {showShortcuts && <div className="chips search-shortcuts" role="group" aria-label="바로 고르기">
        {shortcuts.filter((s) => s.useful || s.on).map((s) => <button type="button" className={`chip is-small ${s.on ? 'is-on' : ''}`} key={s.label} aria-pressed={s.on} onClick={() => set(s.on ? s.off : s.apply)}>{s.label}</button>)}
      </div>}
      <div className="search-toolbar">
        <button type="button" className="btn-small" aria-expanded={panel} aria-controls="search-filters" onClick={() => setPanel(!panel)}>
          <SlidersHorizontal size={16} aria-hidden="true" /> 필터{filterCount > 0 ? ` ${filterCount}` : ''}
          {panel ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
        <label htmlFor="sort" className="sr-only">정렬</label>
          <select id="sort" value={sort} onChange={(e) => { const v = e.target.value as SortKey; setSort(v); if (v === 'timeAsc' || v === 'timeDesc') setGroup('time'); if (v === 'durationAsc' || v === 'durationDesc') setGroup('none') }}>
            <option value="newest">최신순</option>
            <option value="oldest">오래된순</option>
            <option value="timeAsc">탑승 시각 빠른 순</option>
            <option value="timeDesc">탑승 시각 늦은 순</option>
            <option value="durationDesc">소요 시간 긴 순</option>
            <option value="durationAsc">소요 시간 짧은 순</option>
          </select>
      </div>
      {(filterCount > 0 || sort !== 'newest') && <div className="chips active-search-filters" role="group" aria-label="적용 중인 조건">
        {chips.map((item, i) => <button type="button" className="chip is-on is-small" key={`${i} ${item.label}`} aria-label={`${item.label} 조건 해제`} onClick={() => clear(item.clear)}>{item.label} <X size={12} className="inline-icon" aria-hidden="true" /></button>)}
        <button type="button" className="btn-text" onClick={reset}>조건 초기화</button>
      </div>}

      {panel && <div id="search-filters" className="search-filters">
      <div className="field">
        <label className="field-label" htmlFor="date-quick">날짜·기간</label>
        <select id="date-quick" aria-label="날짜·기간" value={filters.quick} onChange={(e) => set({ quick: e.target.value as QuickRange })}>
          {QUICK_ORDER.map((v) => <option key={v} value={v}>{QUICK_LABEL[v]}</option>)}
        </select>
        {filters.quick === 'custom' && <Range label="날짜 범위" kind="date" from={filters.dateFrom} to={filters.dateTo} onChange={(a, b) => set({ dateFrom: a, dateTo: b })} />}
      </div>
      <details className="fold time-search-panel" open={timeOpen} onToggle={(e) => setTimeOpen(e.currentTarget.open)}>
        <summary>
          <span><Clock3 size={16} className="inline-icon" aria-hidden="true" /> 탑승 시간으로 찾기</span>
          {timeActive && <span className="muted small">{filters.boardFrom ?? '00:00'}~{filters.boardTo ?? '23:59'}</span>}
        </summary>
        <div className="fold-body">
        <Range label="승차 시각" kind="time" from={filters.boardFrom} to={filters.boardTo} onChange={(a, b) => { setWindowSize(null); set({ boardFrom: a, boardTo: b }) }} />
        <div className="time-center-row">
          <CollapsedTimeInput label="기준 시각" value={center} onChange={changeCenter} clearable={false} />
          <div className="field time-window-field">
            <label className="field-label" htmlFor="board-window">기준 시각 검색 범위</label>
            <select id="board-window" aria-label="기준 시각 검색 범위" value={windowSize ?? ''} onChange={(event) => applyTimeWindow(event.target.value)}>
              <option value="">범위 선택</option>
              {([5, 10, 15, 20, 30, 60, 120] as const).map((minutes) => <option value={minutes} key={minutes}>{minutes >= 60 ? `±${minutes / 60}시간` : `±${minutes}분`}</option>)}
            </select>
          </div>
        </div>
        <div className="time-search-actions"><button type="button" className="btn-small" onClick={() => { setWindowSize(null); set({ boardFrom: null, boardTo: null }) }} disabled={!timeActive}>시간 초기화</button></div>
        <p className="hint">시간은 실제 탑승 시각 기준입니다. 자정을 넘는 범위도 검색할 수 있습니다.</p>
        </div>
      </details>
      <div className="search-primary">
        <SearchMultiSelect<SeatOutcome> label="좌석 상태" options={[
          { value: 'initial', label: '처음부터 착석' }, { value: 'mid', label: '중간 착석' },
          { value: 'ever', label: '한 번이라도 착석' }, { value: 'stoodAll', label: '끝까지 서 있었음' },
          { value: 'unknown', label: '착석 여부 미확인' },
        ]} values={filters.seatOutcome} onChange={(seatOutcome) => set({ seatOutcome })} />
        <SearchMultiSelect label="노선·버스 번호" options={sug.lines.map((value) => ({ value, label: value }))} values={filters.lines} onChange={(lines) => set({ lines })} searchable />
        <SearchMultiSelect label="승차역" options={sug.board.map((value) => ({ value, label: value }))} values={filters.boardStations} onChange={(boardStations) => set({ boardStations })} searchable />
        <SearchMultiSelect label="하차역" options={sug.alight.map((value) => ({ value, label: value }))} values={filters.alightStations} onChange={(alightStations) => set({ alightStations })} searchable />
        <SearchMultiSelect<number> label="요일" options={WEEKDAY_NAMES.map((value, i) => ({ value: i, label: `${value}요일` }))} values={filters.weekdays} onChange={(weekdays) => set({ weekdays })} />
      </div>
      <button type="button" className="btn-small" aria-expanded={open} aria-controls="adv-filters" onClick={() => setOpen(!open)}>
        상세 조건{advCount > 0 ? ` ${advCount}` : ''} {open ? '접기' : '펼치기'}
        {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
      </button>
      {open && (
        <div id="adv-filters" className="adv" data-testid="adv-filters">
          <Single<Mode> label="교통수단" options={(Object.keys(MODE_LABEL) as Mode[]).map((v) => ({ value: v, label: MODE_LABEL[v] }))} values={filters.modes} onChange={(modes) => set({ modes })} />
          <Single<RecordKind> label="기록 종류" options={(Object.keys(KIND_LABEL) as RecordKind[]).map((v) => ({ value: v, label: KIND_LABEL[v] }))} values={filters.kinds} onChange={(kinds) => set({ kinds })} />
          <Single<Purpose> label="목적" options={(Object.keys(PURPOSE_LABEL) as Purpose[]).map((v) => ({ value: v, label: PURPOSE_LABEL[v] }))} values={filters.purposes} onChange={(purposes) => set({ purposes })} />

          <Single<string> label="열차 출발지" options={sug.origin.map((value) => ({ value, label: value }))} values={filters.origins} onChange={(origins) => set({ origins })} />

          <Range label="하차 시각" kind="time" from={filters.alightFrom} to={filters.alightTo} onChange={(a, b) => set({ alightFrom: a, alightTo: b })} />
          <div className="field" role="group" aria-label="소요 시간">
            <div className="field-label">소요 시간(분)</div>
            <div className="field-row">
              <input type="number" inputMode="numeric" min={0} aria-label="소요 시간 최소" placeholder="최소" value={filters.durMin ?? ''} onChange={(e) => set({ durMin: num(e.target.value) })} />
              <span className="suffix" aria-hidden="true">
                ~
              </span>
              <input type="number" inputMode="numeric" min={0} aria-label="소요 시간 최대" placeholder="최대" value={filters.durMax ?? ''} onChange={(e) => set({ durMax: num(e.target.value) })} />
            </div>
          </div>

        <Single<SeatInitial>
          label="탑승 시 좌석"
          options={[{ value: 'seated', label: '처음부터 앉아서' }, { value: 'standing', label: '서서 탑승' }, { value: 'unrecorded', label: '미기록' }]}
          values={filters.seatInitial} onChange={(seatInitial) => set({ seatInitial })}
        />
        <Single<SeatChange>
          label="탑승 중 좌석 변화"
          options={[{ value: 'midSeat', label: '중간 착석함' }, { value: 'stoodAll', label: '끝까지 서서 이동' }, { value: 'seatedAll', label: '끝까지 앉아서 이동' }, { value: 'unconfirmed', label: '변화 기록 없음·미확인' }]}
          values={filters.seatChange} onChange={(seatChange) => set({ seatChange })}
        />

          <Single<SeatFinal>
            label="최종 좌석 상태"
            options={[
              { value: 'seated', label: '앉음' },
              { value: 'standing', label: '서 있음' },
              { value: 'unknown', label: '미확인' },
            ]}
            values={filters.seatFinal}
            onChange={(seatFinal) => set({ seatFinal })}
            hint="종료된 탑승은 마지막 기록 좌석 상태가 하차까지 유지된 것으로 봅니다. 진행 중이거나 좌석 정보가 없으면 미확인입니다."
          />

          <Single<number> label="칸" options={sug.cars.map((v) => ({ value: v, label: `${v}칸` }))} values={filters.cars} onChange={(cars) => set({ cars })} />
          <Single<number> label="문" options={sug.doors.map((v) => ({ value: v, label: `${v}문` }))} values={filters.doors} onChange={(doors) => set({ doors })} />
          <Single<Side> label="좌우" options={sug.sides.map((v) => ({ value: v, label: SIDE_LABEL[v] }))} values={filters.sides} onChange={(sides) => set({ sides })} />
          <Single<number> label="대기 순서" options={sug.waits.map((v) => ({ value: v, label: `${v}번째` }))} values={filters.waitOrders} onChange={(waitOrders) => set({ waitOrders })} />
          <Single<Crowding> label="혼잡도" options={(Object.keys(CROWDING_LABEL) as Crowding[]).map((v) => ({ value: v, label: CROWDING_LABEL[v] }))} values={filters.crowding} onChange={(crowding) => set({ crowding })} />
          <Single<DelayFilter>
            label="지연"
            options={[
              { value: 'yes', label: '지연 있음' },
              { value: 'no', label: '지연 없음(0분)' },
              { value: 'unrecorded', label: '미기록' },
            ]}
            values={filters.delay}
            onChange={(delay) => set({ delay })}
          />
        </div>
      )}
      <button type="button" className="btn-primary search-apply" onClick={() => { setPanel(false); window.scrollTo({ top: 0 }) }}>{matches.length}건 보기</button>
      </div>}

      <div className="search-result-options">
        <p className="muted small" role="status" data-testid="result-count">
          {matches.length === trips.length ? `전체 ${matches.length}건` : `${matches.length}건 일치`}
        </p>
        <div className="seg" role="group" aria-label="결과 묶음">
          <button type="button" className={`seg-btn ${group === 'date' ? 'is-on' : ''}`} aria-pressed={group === 'date'} onClick={() => setGroup('date')}>날짜별</button>
          <button type="button" className={`seg-btn ${group === 'time' ? 'is-on' : ''}`} aria-pressed={group === 'time'} onClick={() => setGroup('time')}>시간대별</button>
          <button type="button" className={`seg-btn ${group === 'none' ? 'is-on' : ''}`} aria-pressed={group === 'none'} onClick={() => setGroup('none')}>목록</button>
        </div>
        {group === 'time' && <div className="field-row">
          <label className="field-label" htmlFor="time-step">간격</label>
          <select id="time-step" value={step} onChange={(e) => setStep(Number(e.target.value) as TimeStep)}>
            {[5, 10, 15, 30, 60].map((v) => <option key={v} value={v}>{v === 60 ? '1시간' : `${v}분`}</option>)}
          </select>
        </div>}
      </div>
      {(sort === 'durationDesc' || sort === 'durationAsc') && noDur > 0 && <p className="hint">소요 시간을 알 수 없는 {noDur}건은 순서와 관계없이 맨 뒤에 둡니다.</p>}

      {matches.length === 0 ? (
        <Empty>{trips.length === 0 ? '아직 기록이 없습니다.' : '조건에 맞는 기록이 없습니다.'}
          {relax.length > 0 && <div className="search-relax" role="group" aria-label="풀면 결과가 나오는 조건">
            {relax.map((c, i) => <button type="button" className="btn-small" key={`${i} ${c.label}`} onClick={() => clear(c.clear)}>{c.label} 빼면 {c.count}건</button>)}
          </div>}
          {trips.length > 0 && relax.length === 0 && <div className="search-relax"><button type="button" className="btn-small" onClick={reset}>모든 조건 지우기</button></div>}
        </Empty>
      ) : (
        grouped.map(([key, list]) => (
          <div key={key} className="group" data-testid="result-group">
            <h3>
              {group === 'date' ? <Link to={`/day/${key}`}>{key} ({WEEKDAY_NAMES[parseDate(key).getDay()]})</Link> : <span>{key}</span>}
              <span className="muted small"> · {list.length}건</span>
            </h3>
            <div className="search-result-list">
              {list.map((m) => <div key={m.rec.trip.id} className="result-item" data-trip-id={m.rec.trip.id}><SearchResultCard m={m} showDate={group !== 'date'} /></div>)}
            </div>
          </div>
        ))
      )}
      {matches.length > shown && (
        <button type="button" className="btn-secondary" data-testid="more" onClick={() => setShown(shown + PAGE)}>
          더 보기 ({matches.length - shown}건 남음)
        </button>
      )}
      {matches.length > PAGE && matches.length <= shown && <p className="muted small">모든 결과를 표시했습니다 ({matches.length}건).</p>}
    </div>
  )
}
