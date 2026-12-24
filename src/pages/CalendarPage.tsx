import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { addDays, dateStr, parseDate, todayStr, WEEKDAY_NAMES } from '../domain/time'
import { buildRecap, hoursText } from '../domain/recap'
import { rideRows } from '../domain/stats'
import { Section } from '../ui/common'
import { useAllEvents, useAllTrips } from '../ui/hooks'
import { DayView } from './DayView'

function monthGrid(year: number, month: number): Array<string | null> {
  const first = new Date(year, month, 1)
  const startOffset = first.getDay()
  const days = new Date(year, month + 1, 0).getDate()
  const cells: Array<string | null> = Array(startOffset).fill(null)
  for (let d = 1; d <= days; d++) cells.push(dateStr(new Date(year, month, d)))
  while (cells.length % 7) cells.push(null)
  return cells
}

/** 통계 화면의 '캘린더' 탭 */
export function MonthCalendar() {
  const nav = useNavigate()
  const trips = useAllTrips()
  const events = useAllEvents()
  const [cursor, setCursor] = useState(() => {
    const d = new Date()
    return { y: d.getFullYear(), m: d.getMonth() }
  })

  const byDate = useMemo(() => {
    const m = new Map<string, { ride: number; other: number }>()
    for (const t of trips ?? []) {
      const c = m.get(t.date) ?? { ride: 0, other: 0 }
      if (t.kind === 'ride') c.ride++
      else c.other++
      m.set(t.date, c)
    }
    return m
  }, [trips])
  const today = todayStr()
  const cells = monthGrid(cursor.y, cursor.m)
  const month = `${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}`
  const monthRecap = useMemo(() => buildRecap(rideRows((trips ?? []).filter((t) => t.date.startsWith(month)), events ?? []), []), [trips, events, month])
  const shift = (n: number) => {
    const d = new Date(cursor.y, cursor.m + n, 1)
    setCursor({ y: d.getFullYear(), m: d.getMonth() })
  }

  return (
        <Section>
          <div className="datenav">
            <button className="btn-icon" aria-label="이전 달" onClick={() => shift(-1)}>
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <h2>
              {cursor.y}년 {cursor.m + 1}월
            </h2>
            <button className="btn-icon" aria-label="다음 달" onClick={() => shift(1)}>
              <ChevronRight size={22} aria-hidden="true" />
            </button>
          </div>
          {monthRecap.rides > 0 && (
            <dl className="totals cols3" aria-label={`${cursor.m + 1}월 요약`}>
              <div>
                <dt>탑승</dt>
                <dd>{monthRecap.rides}번 <span className="muted small">/ {monthRecap.days}일</span></dd>
              </div>
              <div>
                <dt>탑승 시간</dt>
                <dd>{monthRecap.rideMinutes.n ? hoursText(monthRecap.rideMinutes.sum) : '—'}</dd>
              </div>
              <div>
                <dt>바로 앉음</dt>
                <dd>{monthRecap.seat.immediate.pct === null ? '—' : <>{Math.round(monthRecap.seat.immediate.pct)}% <span className="muted small">({monthRecap.seat.immediate.num}/{monthRecap.seat.immediate.den})</span></>}</dd>
              </div>
            </dl>
          )}
          <div className="cal" role="group" aria-label={`${cursor.y}년 ${cursor.m + 1}월 달력`}>
            {WEEKDAY_NAMES.map((w) => (
              <div key={w} className="cal-h" aria-hidden="true">
                {w}
              </div>
            ))}
            {cells.map((d, i) => {
              if (!d) return <div key={`e${i}`} className="cal-c empty" aria-hidden="true" />
              const c = byDate.get(d)
              const dt = parseDate(d)
              return (
                <button key={d} type="button" className={`cal-c wd${dt.getDay()} ${d === today ? 'today' : ''} ${d > today ? 'future' : ''} ${c ? `has lv${Math.min(3, Math.ceil(c.ride / 2))}` : ''}`} onClick={() => nav(`/day/${d}`)}>
                  <span className="n" aria-hidden="true">
                    {dt.getDate()}
                  </span>
                  <span className="sr-only">
                    {dt.getMonth() + 1}월 {dt.getDate()}일, {c ? `탑승 ${c.ride}건${c.other ? `, 기타 ${c.other}건` : ''}` : '기록 없음'}
                  </span>
                  {c && (
                    <span className="dots" aria-hidden="true">
                      {c.ride > 0 ? c.ride : '·'}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          <p className="hint">작은 숫자는 그날 탑승한 횟수입니다.</p>
          <div className="row-links">
            <button className="btn-text" onClick={() => nav(`/day/${today}`)}>
              오늘로 이동
            </button>
            <Link className="btn-small" to={`/trip/new?date=${addDays(today, 0)}`}>
              <Plus size={16} aria-hidden="true" /> 기록 추가
            </Link>
          </div>
        </Section>
  )
}

/** 예전 주소(#/calendar)로 들어온 경우. 검색 조건이 붙은 링크는 검색 화면으로 보낸다 */
export function CalendarRedirect() {
  const [params] = useSearchParams()
  if (params.get('view') !== 'list') return <Navigate to="/stats?view=calendar" replace />
  params.delete('view')
  return <Navigate to={`/search?${params.toString()}`} replace />
}

export function DayPage() {
  const { date } = useParams()
  return <DayView date={date ?? todayStr()} showNav />
}
