import { useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, X } from 'lucide-react'
import { resolveDateRange, type QuickRange, type SearchFilters, type SearchRecord } from '../domain/search'
import { QUICK_LABEL, whenLabel } from '../domain/searchAssist'
import { sameStation } from '../domain/stations'
import { monthGrid, parseDate, WEEKDAY_NAMES } from '../domain/time'
import { NO_DATE, NO_PLACE, PLACE_KEY, PLACE_ROLE_LABEL, changeRole, dayCounts, monthRange, pickPlace, placeLabel, placeOptions, roleOf, shiftMonth, type PlaceRole } from '../domain/whereWhen'

const TOP = 8
const QUICKS: QuickRange[] = ['all', 'today', 'week', 'month', '30', '90']

interface PickerProps {
  records: SearchRecord[]
  filters: SearchFilters
  today: string
  set: (p: Partial<SearchFilters>) => void
  close: () => void
}

function WherePicker({ records, filters, today, set, close }: PickerProps) {
  const [role, setRole] = useState<PlaceRole>(() => roleOf(filters))
  const [query, setQuery] = useState('')
  const [all, setAll] = useState(false)
  const options = useMemo(() => placeOptions(records, filters, today, role, query), [records, filters, today, role, query])
  const chosen = filters[PLACE_KEY[role]]
  const isOn = (value: string) => chosen.some((c) => sameStation(c, value))
  const visible = all || query.trim() ? options : options.filter((o, i) => i < TOP || isOn(o.value))
  const pick = (value: string | null) => {
    set(pickPlace(role, value))
    close()
  }
  return (
    <>
      <div className="seg cols3" role="group" aria-label="장소 구분">
        {(Object.keys(PLACE_ROLE_LABEL) as PlaceRole[]).map((r) => (
          <button key={r} type="button" className={`seg-btn ${role === r ? 'is-on' : ''}`} aria-pressed={role === r} onClick={() => { setRole(r); set(changeRole(filters, r)) }}>{PLACE_ROLE_LABEL[r]}</button>
        ))}
      </div>
      <input type="search" aria-label="장소 이름" placeholder="역·정류장 이름" value={query} autoComplete="off" enterKeyHint="search" onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }} />
      <div className="chips where-options" role="group" aria-label="장소 고르기">
        {!query.trim() && <button type="button" className={`chip is-small ${chosen.length === 0 ? 'is-on' : ''}`} aria-pressed={chosen.length === 0} onClick={() => pick(null)}>어디든</button>}
        {visible.map((o) => (
          <button key={o.value} type="button" className={`chip is-small ${isOn(o.value) ? 'is-on' : ''}`} aria-pressed={isOn(o.value)} onClick={() => pick(o.value)}>{o.value} <span className="n">{o.count}건</span></button>
        ))}
        {!query.trim() && !all && options.length > visible.length && <button type="button" className="btn-text" onClick={() => setAll(true)}>{options.length - visible.length}곳 더 보기</button>}
      </div>
      {options.length === 0 && <p className="hint">{query.trim() ? '이 이름이 들어간 장소가 기록에 없습니다.' : '지금 조건에 맞는 장소가 없습니다.'}</p>}
    </>
  )
}

function WhenPicker({ records, filters, today, set, close }: PickerProps) {
  const counts = useMemo(() => dayCounts(records, filters, today), [records, filters, today])
  const days = useMemo(() => [...counts.keys()].sort(), [counts])
  // '이번 달'의 끝은 실제 마지막 날로 보여 준다 (날짜 입력칸은 없는 날짜를 비워 버린다)
  const range = filters.quick === 'month' ? monthRange(today.slice(0, 7)) : resolveDateRange(filters, today)
  const setRange = (from: string | null, to: string | null) => set({ quick: from || to ? 'custom' : 'all', dateFrom: from, dateTo: to })
  // 고른 기간의 끝, 없으면 조건에 맞는 가장 최근 기록이 있는 달부터 보여 준다
  const [month, setMonth] = useState(() => ((filters.quick === 'custom' && (range.to ?? range.from)) || days[days.length - 1] || today).slice(0, 7))
  const [year, mon] = month.split('-').map(Number)
  const inMonth = days.reduce((n, d) => n + (d.startsWith(month) ? counts.get(d)! : 0), 0)
  const pick = (p: Partial<SearchFilters>) => {
    set(p)
    close()
  }
  const whole = monthRange(month)
  return (
    <>
      <div className="chips" role="group" aria-label="기간 고르기">
        {QUICKS.map((v) => <button key={v} type="button" className={`chip is-small ${filters.quick === v ? 'is-on' : ''}`} aria-pressed={filters.quick === v} onClick={() => pick({ ...NO_DATE, quick: v })}>{QUICK_LABEL[v]}</button>)}
      </div>
      <div className="datenav">
        <button type="button" className="btn-icon" aria-label="이전 달" disabled={!days.some((d) => d < whole.from)} onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={20} aria-hidden="true" /></button>
        <button type="button" className="btn-text" disabled={inMonth === 0} onClick={() => pick({ quick: 'custom', dateFrom: whole.from, dateTo: whole.to })}>{year}년 {mon}월 전체 {inMonth}건</button>
        <button type="button" className="btn-icon" aria-label="다음 달" disabled={!days.some((d) => d > whole.to)} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={20} aria-hidden="true" /></button>
      </div>
      <div className="cal when-cal" role="group" aria-label={`${year}년 ${mon}월 달력`}>
        {WEEKDAY_NAMES.map((w) => <div key={w} className="cal-h" aria-hidden="true">{w}</div>)}
        {monthGrid(year, mon - 1).map((d, i) => {
          if (!d) return <div key={`e${i}`} className="cal-c empty" aria-hidden="true" />
          const n = counts.get(d) ?? 0
          const on = filters.quick !== 'all' && (!!range.from || !!range.to) && (!range.from || d >= range.from) && (!range.to || d <= range.to)
          const date = parseDate(d)
          return (
            <button key={d} type="button" disabled={n === 0} aria-pressed={on}
              className={`cal-c wd${date.getDay()} ${d === today ? 'today' : ''} ${n ? 'has lv1' : ''} ${on ? 'is-picked' : ''}`} onClick={() => pick({ quick: 'custom', dateFrom: d, dateTo: d })}>
              <span className="n" aria-hidden="true">{date.getDate()}</span>
              <span className="sr-only">{mon}월 {date.getDate()}일, {n ? `${n}건` : '기록 없음'}</span>
              {n > 0 && <span className="dots" aria-hidden="true">{n}</span>}
            </button>
          )
        })}
      </div>
      <div className="field" role="group" aria-label="날짜 범위">
        <div className="field-label">기간 직접 지정</div>
        <div className="field-row">
          <input type="date" aria-label="날짜 범위 시작" value={range.from ?? ''} max={range.to ?? undefined} onChange={(e) => setRange(e.target.value || null, range.to)} />
          <span className="suffix" aria-hidden="true">~</span>
          <input type="date" aria-label="날짜 범위 끝" value={range.to ?? ''} min={range.from ?? undefined} onChange={(e) => setRange(range.from, e.target.value || null)} />
        </div>
      </div>
    </>
  )
}

/** 검색의 중심인 '어디에서'와 '언제'. 한쪽을 고르면 다른 쪽의 건수도 그에 맞춰 바뀐다 */
export function WhereWhen(props: Omit<PickerProps, 'close'>) {
  const { filters, set } = props
  const [open, setOpen] = useState<'where' | 'when' | null>(null)
  const buttons = { where: useRef<HTMLButtonElement>(null), when: useRef<HTMLButtonElement>(null) }
  const place = placeLabel(filters)
  const dated = filters.quick !== 'all' && !(filters.quick === 'custom' && !filters.dateFrom && !filters.dateTo)
  const close = () => {
    if (open) buttons[open].current?.focus({ preventScroll: true })
    setOpen(null)
  }
  const fields = [
    { id: 'where' as const, title: '어디에서', value: place, empty: '모든 장소', Icon: MapPin, clear: NO_PLACE },
    { id: 'when' as const, title: '언제', value: dated ? whenLabel(filters, props.today) : null, empty: '모든 날짜', Icon: CalendarDays, clear: NO_DATE },
  ]
  return (
    <div className="where-when" onKeyDown={(e) => { if (e.key === 'Escape' && open) close() }}>
      <div className="where-when-fields">
        {fields.map(({ id, title, value, empty, Icon, clear }) => (
          <div key={id} className={`where-when-field ${open === id ? 'is-open' : ''} ${value ? 'has-value' : ''}`}>
            <button ref={buttons[id]} type="button" className="where-when-open" aria-expanded={open === id} aria-controls="where-when-picker" onClick={() => setOpen(open === id ? null : id)}>
              <span className="where-when-title"><Icon size={15} aria-hidden="true" /> {title}</span>
              <span className="where-when-value">{value ?? empty}</span>
            </button>
            {value && <button type="button" className="where-when-clear" aria-label={`${title} 지우기`} onClick={() => { set(clear); setOpen(null) }}><X size={16} aria-hidden="true" /></button>}
          </div>
        ))}
      </div>
      {open && <div id="where-when-picker" className="where-when-picker" role="group" aria-label={open === 'where' ? '어디에서 고르기' : '언제 고르기'}>
        {open === 'where' ? <WherePicker {...props} close={close} /> : <WhenPicker {...props} close={close} />}
      </div>}
    </div>
  )
}
