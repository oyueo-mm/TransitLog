import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams, Link } from 'react-router-dom'
import { db } from '../db/db'
import { deleteTrip, getTripWithEvents, restoreTrip, saveTemplate, saveTrip, templateFromTrip, defaultTemplateName } from '../db/repo'
import { emptyTripDraft, type SeatEventDraft, type Trip, type TripDraft } from '../domain/types'
import { todayStr } from '../domain/time'
import { TripForm } from '../ui/TripForm'
import { toast, useAllEvents, useAllTrips } from '../ui/hooks'

function draftFrom(t: Trip): TripDraft {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, createdAt, updatedAt, ...rest } = t
  return rest
}

/** 이전 기록을 템플릿 삼아 새 기록을 만든다. 장소·행선지·위치는 복사하되 그 순간의 관측값(좌석·혼잡도·대기·시각)은 비운다 */
export function cloneAsTemplate(t: Trip, date: string): TripDraft {
  return {
    ...emptyTripDraft(date, t.mode),
    purpose: t.purpose,
    line: t.line,
    boardPlace: t.boardPlace,
    alightPlace: t.alightPlace,
    trainOrigin: t.trainOrigin,
    trainDestination: t.trainDestination,
    service: t.service,
    car: t.car,
    door: t.door,
    side: t.side,
    busDoor: t.busDoor,
    naFields: t.naFields.filter((k) => k !== 'waitOrder'),
  }
}

export function TripEditorPage() {
  const { id } = useParams()
  const nav = useNavigate()
  // 검색 결과·타임라인에서 들어왔으면 저장·삭제 뒤 그 화면으로 돌아간다
  const from = (useLocation().state as { from?: unknown } | null)?.from
  const returnTo = typeof from === 'string' && from.startsWith('/') ? from : null
  const [sp] = useSearchParams()
  const trips = useAllTrips()
  const isNew = !id
  const [draft, setDraft] = useState<TripDraft | null>(null)
  const [events, setEvents] = useState<SeatEventDraft[]>([])
  const [existing, setExisting] = useState<Trip | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const dirty = useRef(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      if (id) {
        const t = await db.trips.get(id)
        if (!alive) return
        if (!t) return setError('기록을 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.')
        const evs = await db.seatEvents.where('tripId').equals(id).sortBy('createdAt')
        if (!alive) return
        setExisting(t)
        setDraft(draftFrom(t))
        setEvents(evs.map((e) => ({ id: e.id, time: e.time, state: e.state, place: e.place, note: e.note ?? null })))
      } else {
        const date = sp.get('date') ?? todayStr()
        const copy = sp.get('copy')
        if (copy) {
          const src = await db.trips.get(copy)
          if (src && alive) return setDraft(cloneAsTemplate(src, date))
        }
        if (alive) setDraft(emptyTripDraft(date))
      }
    })()
    return () => {
      alive = false
    }
  }, [id, sp])

  const events$ = useAllEvents()

  if (error) {
    return (
      <div className="page">
        <p className="notice error">{error}</p>
        <Link to="/">홈으로</Link>
      </div>
    )
  }
  if (!draft) return <div className="page"><p className="muted">불러오는 중…</p></div>

  const save = async () => {
    setSaving(true)
    try {
      const base = existing ? { ...existing, ...draft } : draft
      const saved = await saveTrip(base as Trip | TripDraft, draft.kind === 'ride' ? events : [])
      toast('저장했습니다')
      // 날짜를 옮겼다면 보던 하루에는 이 기록이 없다. 옮긴 날로 간다
      const moved = !!existing && saved.date !== existing.date && returnTo !== '/search'
      nav((!moved && returnTo) || `/day/${saved.date}`, { replace: true })
    } catch (e) {
      setError(`저장하지 못했습니다: ${(e as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!existing) return
    if (!window.confirm('이 기록을 삭제할까요?')) return
    const snap = await getTripWithEvents(existing.id)
    await deleteTrip(existing.id)
    toast('삭제했습니다', snap && { label: '실행 취소', run: () => restoreTrip(snap) })
    nav(returnTo ?? `/day/${existing.date}`, { replace: true })
  }

  const asTemplate = async () => {
    if (!existing) return
    const name = window.prompt('경로 템플릿 이름', defaultTemplateName(existing))
    if (name === null) return
    await saveTemplate(templateFromTrip({ ...existing, ...draft } as Trip, name))
    toast('빠른 기록 경로로 저장했습니다')
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>{isNew ? '기록 추가' : '기록 수정'}</h1>
      </header>
      {trips && <TripForm value={draft} events={events} onChange={(d, e) => {
        dirty.current = true
        setDraft(d)
        setEvents(e)
      }} history={trips} historyEvents={events$ ?? []} />}
      <div className="formbar">
        <button className="btn-primary" onClick={save} disabled={saving}>
          저장
        </button>
        <button className="btn-secondary" onClick={() => {
          if (dirty.current && !window.confirm('저장하지 않은 내용을 버리고 나갈까요?')) return
          nav(-1)
        }}>
          취소
        </button>
      </div>
      {existing && (
        <div className="extra-actions">
          <Link className="btn-secondary" to={`/trip/new?date=${todayStr()}&copy=${existing.id}`}>
            이 기록으로 새 기록 만들기
          </Link>
          <button className="btn-secondary" onClick={asTemplate}>
            빠른 기록 경로로 저장
          </button>
          <button className="btn-danger" onClick={remove}>
            기록 삭제
          </button>
        </div>
      )}
    </div>
  )
}
