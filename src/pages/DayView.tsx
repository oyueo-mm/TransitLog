import { useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { addDays, formatDuration, nowHm, parseDate, todayStr, weekdayKo } from '../domain/time'
import { dayTotals } from '../domain/seat'
import { sortTrips, saveDay } from '../db/repo'
import { PURPOSE_LABEL, type DayLog, type Purpose } from '../domain/types'
import { Chip, Empty, Section, TripCard } from '../ui/common'
import { DayTimeline } from '../ui/DayTimeline'
import { format12, TimeInput } from '../ui/TimeInput'
import { toast, useAllEvents, useDay, useTripsOn } from '../ui/hooks'

function dateTitle(date: string): string {
  const d = parseDate(date)
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${weekdayKo(date)})`
}

type DayField = 'homeDepart' | 'schoolArrive' | 'schoolDepart' | 'homeArrive'
/** 등교와 하교를 각각 '출발 → 도착' 한 줄로 보여 준다 */
const LEGS: Array<{ name: string; total: 'toSchoolTotal' | 'fromSchoolTotal'; fields: Array<{ key: DayField; label: string }> }> = [
  { name: '등교', total: 'toSchoolTotal', fields: [{ key: 'homeDepart', label: '집 출발' }, { key: 'schoolArrive', label: '학교 도착' }] },
  { name: '하교', total: 'fromSchoolTotal', fields: [{ key: 'schoolDepart', label: '학교 출발' }, { key: 'homeArrive', label: '귀가(집 도착)' }] },
]

function DayTimes({ date, day, totals }: { date: string; day: DayLog | undefined; totals: ReturnType<typeof dayTotals> }) {
  const [editing, setEditing] = useState<DayField | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const isToday = date === todayStr()
  /** 펼치지 않고 한 번에 현재 시각을 기록한다. 잘못 눌러도 바로 되돌릴 수 있다 */
  const stampNow = async (key: DayField, label: string) => {
    const at = nowHm()
    try {
      await saveDay(date, { [key]: at })
      toast(`${label} ${format12(at)}`, { label: '실행 취소', run: async () => void (await saveDay(date, { [key]: null })) })
    } catch {
      toast('저장하지 못했습니다. 다시 시도해 주세요.')
    }
  }
  return (
    <div className="legs">
      {LEGS.map((leg) => (
        <div key={leg.name} className="leg" role="group" aria-label={leg.name}>
          <div className="leg-head">
            <h3>{leg.name}</h3>
            {totals[leg.total] !== null && <span className="leg-total">{formatDuration(totals[leg.total])}</span>}
          </div>
          <div className="leg-stops">
            {leg.fields.map((f) => {
              const value = day?.[f.key] ?? null
              return (
                <div key={f.key} className={`leg-stop ${value ? 'is-set' : ''}`}>
                  <button type="button" className="daytime-summary" aria-expanded={editing === f.key} aria-controls={`daytime-${f.key}`} disabled={saving} onClick={() => {
                    setDraft(value); setEditing(editing === f.key ? null : f.key); setError('')
                  }}>
                    <span>{f.label}</span> <strong>{format12(value) || '시간 입력 +'}</strong>
                  </button>
                  {isToday && editing === null && !value && (
                    <button type="button" className="btn-small now-btn" aria-label={`${f.label} 지금`} onClick={() => void stampNow(f.key, f.label)}>
                      지금
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          {leg.fields.filter((f) => editing === f.key).map((f) => (
            <div key={f.key} id={`daytime-${f.key}`} className="leg-edit">
              <TimeInput label={f.label} value={draft} onChange={setDraft} nowLabel="지금" compact />
              {error && <p role="alert">{error}</p>}
              <div className="grid2">
                <button type="button" className="btn-primary" disabled={saving} onClick={async () => {
                  setSaving(true)
                  try { await saveDay(date, { [f.key]: draft }); setEditing(null) }
                  catch { setError('저장하지 못했습니다. 다시 시도해 주세요.') }
                  finally { setSaving(false) }
                }}>완료</button>
                <button type="button" className="btn-secondary" disabled={saving} onClick={() => setEditing(null)}>취소</button>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

export function DayView({ date, showNav, lead }: { date: string; showNav?: boolean; lead?: ReactNode }) {
  const nav = useNavigate()
  const { pathname } = useLocation()
  const trips = useTripsOn(date)
  const events = useAllEvents()
  const day = useDay(date)
  const [purpose, setPurpose] = useState<Purpose | 'all'>('all')

  const sorted = useMemo(() => sortTrips(trips ?? []), [trips])
  const shown = purpose === 'all' ? sorted : sorted.filter((t) => t.purpose === purpose)
  const evByTrip = useMemo(() => {
    const m = new Map<string, NonNullable<typeof events>>()
    for (const e of events ?? []) m.set(e.tripId, [...(m.get(e.tripId) ?? []), e])
    return m
  }, [events])
  const totals = dayTotals(day, sorted)
  const isToday = date === todayStr()

  return (
    <div className="page">
      <header className="page-head">
        {showNav ? (
          <div className="datenav">
            <button className="btn-icon" aria-label="전날" onClick={() => nav(`/day/${addDays(date, -1)}`, { replace: true })}>
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <div>
              <h1>{dateTitle(date)}</h1>
              <div className="day-sub">
              <span className="muted small">{date.slice(0, 4)}년</span>
              {!isToday && (
                <Link className="btn-text" to="/">
                  오늘로 이동
                </Link>
              )}
              </div>
            </div>
            <button className="btn-icon" aria-label="다음날" onClick={() => nav(`/day/${addDays(date, 1)}`, { replace: true })}>
              <ChevronRight size={22} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <>
            <div className="muted">{dateTitle(date)}</div>
            <h1>오늘의 기록</h1>
          </>
        )}
      </header>

      {lead}

      <Section title="하루 기록">
        <DayTimes key={date} date={date} day={day} totals={totals} />
        {totals.ridesTotal > 0 && (
          <p className="ride-sum">
            <span className="muted">탈것에서 보낸 시간</span>{' '}
            <strong>{totals.ridesWithDuration > 0 ? formatDuration(totals.rideSum) : '—'}</strong>
            {totals.ridesWithDuration < totals.ridesTotal && <span className="muted small"> ({totals.ridesTotal}번 중 {totals.ridesWithDuration}번 확인)</span>}
          </p>
        )}
      </Section>

      <Section
        className="flat"
        title={`이동 기록 ${sorted.length ? `(${sorted.length})` : ''}`}
        action={
          <Link className="btn-small" to={`/trip/new?date=${date}`}>
            <Plus size={16} aria-hidden="true" /> 기록 추가
          </Link>
        }
      >
        {new Set(sorted.map((t) => t.purpose)).size > 1 && (
          <div className="chips filter" role="group" aria-label="목적 필터">
            <Chip value="all" selected={purpose === 'all'} onSelect={() => setPurpose('all')} small>
              전체
            </Chip>
            {(Object.keys(PURPOSE_LABEL) as Purpose[]).map((p) => (
              <Chip key={p} value={p} selected={purpose === p} onSelect={() => setPurpose(purpose === p ? 'all' : p)} small>
                {PURPOSE_LABEL[p]}
              </Chip>
            ))}
          </div>
        )}
        {trips === undefined ? (
          <Empty>불러오는 중…</Empty>
        ) : shown.length === 0 ? (
          <Empty>
            {sorted.length ? '조건에 맞는 기록이 없습니다.' : isToday ? '아직 오늘 기록이 없습니다.' : '이 날짜의 기록이 없습니다.'}
          </Empty>
        ) : (
          <div className="timeline">
            {shown.map((t) => (
              <TripCard key={t.id} trip={t} events={evByTrip.get(t.id) ?? []} to={`/trip/${t.id}`} linkState={{ from: pathname }} />
            ))}
          </div>
        )}
      </Section>

      {trips !== undefined && events !== undefined && sorted.length > 0 && (
        <Section title="하루 이동 타임라인">
          <DayTimeline date={date} trips={sorted} events={events} today={todayStr()} />
        </Section>
      )}
    </div>
  )
}
