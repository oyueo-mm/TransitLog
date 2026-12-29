import { useEffect, useMemo, useRef, useState } from 'react'
import { Armchair, PersonStanding } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { db } from '../db/db'
import {
  addSeatEvent,
  captureSeatState,
  deleteSeatEvent,
  deleteTrip,
  endRide,
  ongoingTrip,
  getTripWithEvents,
  restoreTrip,
  restoreSeatState,
  setInitialSeat,
  updateSeatEvent,
  type SeatEventPatch,
} from '../db/repo'
import { alightPlan, STALE_MINUTES } from '../domain/alight'
import { suggestPositions } from '../domain/recommend'
import { rowsOnRoute, seatOutlook } from '../domain/outlook'
import { orderEvents, summarizeSeat, tripDuration } from '../domain/seat'
import { rideRows } from '../domain/stats'
import { currentSeat } from '../domain/seatLog'
import { canonicalName, destLabel, formatTrainRoute, sameStation } from '../domain/stations'
import { knownStations, suggestSeatPlaces, suggestStations } from '../domain/suggest'
import { formatDuration, minutesSince, normalizeHm, nowHm } from '../domain/time'
import { CROWDING_LABEL, SIDE_LABEL, type SeatEvent, type SeatState, type Trip } from '../domain/types'
import { Chip, Section } from '../ui/common'
import { buzz, toast, useAllEvents, useAllTrips, useNow } from '../ui/hooks'
import { AlightRow } from '../ui/AlightWatch'
import { lineVar } from '../ui/LineBadge'
import { hasOutlook, OutlookFacts } from '../ui/Outlook'
import { TimeInput } from '../ui/TimeInput'

const SEAT_LABEL: Record<SeatState, string> = { seated: '착석', standing: '일어섬' }

/** 이벤트 한 줄을 사람이 읽는 문장으로: '17:30 · 착석 · 고래언덕역 (메모)' */
export function eventText(e: SeatEvent): string {
  return [e.time ?? '시각 미기록', SEAT_LABEL[e.state], e.place].filter(Boolean).join(' · ') + (e.note ? ` (${e.note})` : '')
}

/** 탑승 중 좌석 이벤트 하나를 바로 고치는 편집기 (상태·시각·역·비고) */
function EventEditor(props: {
  event: SeatEvent
  places: Array<{ value: string }>
  known: string[]
  onSave: (patch: SeatEventPatch) => void
  onCancel: () => void
}) {
  const { event: e } = props
  const [state, setState] = useState<SeatState>(e.state)
  const [time, setTime] = useState<string | null>(e.time)
  const [place, setPlace] = useState<string | null>(e.place)
  const [note, setNote] = useState<string>(e.note ?? '')
  return (
    <div className="event-edit" role="group" aria-label="좌석 변화 수정">
      <div className="seg" role="group" aria-label="좌석 상태">
        {(['seated', 'standing'] as SeatState[]).map((s) => (
          <button key={s} type="button" className={`seg-btn ${state === s ? 'is-on' : ''}`} aria-pressed={state === s} onClick={() => setState(s)}>
            {SEAT_LABEL[s]}
          </button>
        ))}
      </div>
      <TimeInput label="변경 시각" value={time} onChange={setTime} nowLabel="지금" />
      <div className="field" role="group" aria-label="변경 역·정류장">
        <div className="field-label">
          변경 역·정류장 {!place && <span className="unrecorded">미기록</span>}
        </div>
        <div className="chips">
          {place && !props.places.some((p) => sameStation(p.value, place)) && (
            <Chip value={place} selected onSelect={() => setPlace(null)}>
              {place}
            </Chip>
          )}
          {props.places.map((p) => (
            <Chip key={p.value} value={p.value} selected={sameStation(place, p.value)} tone="suggest" onSelect={() => setPlace(sameStation(place, p.value) ? null : p.value)}>
              {p.value}
            </Chip>
          ))}
        </div>
        <input
          className="quick-input"
          type="text"
          aria-label="변경 역·정류장 직접 입력"
          placeholder="다른 곳은 검색하거나 직접 입력"
          list="edit-known"
          value={place ?? ''}
          onChange={(ev) => setPlace(ev.target.value || null)}
          onBlur={(ev) => setPlace(canonicalName(ev.target.value, props.known))}
          autoComplete="off"
        />
        <datalist id="edit-known">
          {props.known.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="edit-note">
          비고 (선택)
        </label>
        <input id="edit-note" type="text" value={note} onChange={(ev) => setNote(ev.target.value)} autoComplete="off" />
      </div>
      <div className="grid2">
        <button type="button" className="btn-primary" onClick={() => props.onSave({ state, time, place: canonicalName(place, props.known), note: note.trim() || null })}>
          저장
        </button>
        <button type="button" className="btn-secondary" onClick={props.onCancel}>
          취소
        </button>
      </div>
    </div>
  )
}

export function OngoingPanel({ trip }: { trip: Trip }) {
  const allTrips = useAllTrips()
  const allEvents = useAllEvents()
  const now = useNow(15_000)
  const events = useMemo(() => (allEvents ?? []).filter((e) => e.tripId === trip.id).sort((a, b) => a.createdAt - b.createdAt), [allEvents, trip.id])
  const [alighting, setAlighting] = useState(false)
  const [alightPlace, setAlightPlace] = useState<string | null>(trip.alightPlace)
  const [alightTime, setAlightTime] = useState<string | null>(nowHm())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [finishing, setFinishing] = useState(false)
  const busy = useRef(false)

  const history = useMemo(() => allTrips ?? [], [allTrips])
  const elapsed = minutesSince(trip.date, trip.boardTime, now)
  const stale = elapsed !== null && elapsed > STALE_MINUTES
  // 같은 구간의 지난 기록 (참고용. 기록에 채우지 않는다)
  const outlook = useMemo(
    () => seatOutlook(rowsOnRoute(rideRows(history, allEvents ?? []), { mode: trip.mode, line: trip.line, boardPlace: trip.boardPlace, alightPlace: trip.alightPlace })),
    [history, allEvents, trip.mode, trip.line, trip.boardPlace, trip.alightPlace],
  )
  const usual = trip.alightPlace && hasOutlook(outlook) ? outlook.duration.median : null
  const plan = useMemo(() => alightPlan(trip, history), [trip, history])
  const due = plan !== null && elapsed !== null && elapsed >= plan.minutes && !stale
  const positions = trip.mode === 'subway' && trip.car === null && trip.door === null ? suggestPositions(history, trip.line, trip.boardPlace, 4) : []
  // 현재 좌석·첫 착석까지의 시간은 이벤트 목록에서 항상 다시 계산한다 (추가·수정·삭제 직후에도 일치)
  const cur = currentSeat(trip, events)
  const summary = summarizeSeat(trip, events)
  const shown = orderEvents(trip, events)
  const alightChips = suggestStations(history, { mode: trip.mode, line: trip.line, role: 'alight', boardPlace: trip.boardPlace, exclude: trip.boardPlace })
  const seatPlaces = suggestSeatPlaces(history, allEvents ?? [], { line: trip.line, mode: trip.mode, limit: 6 })
  const known = knownStations(history, allEvents ?? [])
  const lastEvent = shown[shown.length - 1]
  const lastNoPlace = lastEvent && !lastEvent.place ? lastEvent : undefined

  /**
   * 좌석 관련 변경은 모두 이 함수를 거친다.
   *  - 처리 중에는 다음 요청을 받지 않는다(버튼 연타 방지)
   *  - 바꾸기 전 상태를 저장해 두었다가 '실행 취소'로 되돌릴 수 있게 한다
   *  - 결과가 null 이면(이미 같은 상태 등 중복 요청) 아무 일도 하지 않는다
   */
  const mutate = async (message: string, fn: () => Promise<unknown>) => {
    if (busy.current) return
    busy.current = true
    try {
      const snap = await captureSeatState(trip.id)
      const result = await fn()
      if (result === null) return
      buzz()
      toast(message, snap ? { label: '실행 취소', run: () => restoreSeatState(snap) } : undefined)
    } finally {
      busy.current = false
    }
  }

  const seat = (state: SeatState) =>
    mutate(state === 'seated' ? '착석을 기록했습니다' : '일어섬을 기록했습니다', () => addSeatEvent(trip.id, { time: nowHm(), state, place: null, note: null }))
  const finish = async (place: string | null, time: string | null) => {
    if (busy.current) return
    busy.current = true
    setFinishing(true)
    try {
      const saved = await endRide(trip.id, {
        alightPlace: place,
        alightTime: time,
      })
      if (saved) {
        setAlighting(false)
        buzz()
        const took = tripDuration(saved)
        toast(took === null ? '하차를 기록했습니다' : `하차를 기록했습니다 · ${formatDuration(took)} 탑승`, {
          label: '실행 취소',
          run: async () => {
            if (await ongoingTrip()) return toast('이미 다른 탑승을 시작해서 되돌리지 못했습니다')
            await db.trips.put({ ...trip, updatedAt: Date.now() })
          },
        })
      }
    } catch {
      toast('하차를 저장하지 못했습니다. 다시 시도해 주세요.')
    } finally {
      busy.current = false
      setFinishing(false)
    }
  }
  const alight = (pressedAt = nowHm()) => {
    if (busy.current) return
    const plannedPlace = trip.alightPlace?.trim()
    if (stale) {
      setAlightTime(null)
      setAlightPlace(plannedPlace || null)
      setAlighting(true)
    } else if (plannedPlace) {
      void finish(plannedPlace, pressedAt)
    } else {
      setAlightTime(pressedAt)
      setAlightPlace(null)
      setAlighting(true)
    }
  }
  // 알림의 '방금 내렸어요'로 들어온 경우: 알림을 누른 시각으로 하차한다
  const [params, setParams] = useSearchParams()
  const noticeId = params.get('alight')
  const ready = !!allTrips && !!allEvents
  useEffect(() => {
    if (!noticeId || !ready) return
    const at = normalizeHm(params.get('at'))
    setParams({}, { replace: true })
    if (noticeId === trip.id && at) alight(at)
    // 주소에 붙은 요청은 한 번만 처리한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noticeId, ready])
  const cancel = async () => {
    if (!window.confirm('이 탑승 기록을 삭제할까요?')) return
    const snap = await getTripWithEvents(trip.id)
    await deleteTrip(trip.id)
    toast('삭제했습니다', snap && { label: '실행 취소', run: () => restoreTrip(snap) })
  }
  const route = formatTrainRoute(trip.trainOrigin, trip.trainDestination)

  return (
    <div className={`page quick ${alighting ? '' : 'has-ride-bar'}`}>
      <header className="page-head ride-head">
        <span className="live-dot" aria-hidden="true" />
        <h1>탑승 중</h1>
      </header>
      {stale && (
        <p className="notice warn" role="alert">
          <strong>하차를 잊으셨나요?</strong> {trip.date.slice(5).replace('-', '/')} {trip.boardTime}에 탄 기록이 아직 탑승 중입니다. ‘하차’를 누르면 실제로 내린 시각을 고르거나 모르는 채로 마칠 수 있어요.
        </p>
      )}

      {/* 승차권처럼: 노선, 구간, 걸린 시간, 지금 좌석을 한눈에 */}
      <div className="ticket big-card" style={lineVar(trip.line, trip.mode)}>
        <div className="ticket-band">
          <strong>{trip.line ?? (trip.mode === 'subway' ? '노선 미기록' : '버스 번호 미기록')}</strong>
          {(route || trip.trainDestination) && <span>{route ?? destLabel(trip.trainDestination)}</span>}
        </div>
        <div className="ticket-body">
          {(trip.boardPlace || trip.alightPlace) && (
            <div className="ticket-route">
              <strong>{trip.boardPlace ?? '?'}</strong>{trip.alightPlace && <> <span>→</span> <strong>{trip.alightPlace}</strong></>}
            </div>
          )}
          {usual !== null && usual > 0 && !stale && elapsed !== null && (
            <div className="ride-progress" aria-hidden="true">
              <span style={{ width: `${Math.min(100, (elapsed / usual) * 100)}%` }} />
            </div>
          )}
          <div className="ticket-facts">
            <div className="muted">
              {trip.boardTime ?? '시각 미기록'}에 탑승{elapsed !== null && ` · ${formatDuration(elapsed)} 경과`}
              {usual !== null && !stale && ` · 보통 ${formatDuration(Math.round(usual))}`}
            </div>
            {!stale && <AlightRow plan={plan} trip={trip} />}
            <div className={`ticket-seat ${cur ?? 'none'}`} data-testid="current-seat">
              <span className="sr-only">현재 좌석: </span>{cur === null ? '좌석 미기록' : cur === 'seated' ? '앉아 있음' : '서 있음'}
              {trip.crowding && <span className={`badge crowd-${trip.crowding}`}>{CROWDING_LABEL[trip.crowding]}</span>}
            </div>
            {summary.minutesToFirstSeat !== null && (
              <div className="seat-summary" data-testid="first-seat">
                서서 탄 뒤 첫 착석까지 {summary.minutesToFirstSeat}분
              </div>
            )}
          </div>
        </div>
      </div>

      {due && !alighting && (
        <div className="notice due" role="status">
          <span>
            {plan.similar ? <>비슷한 구간 기록으로는 <strong>{plan.time}</strong>쯤 {trip.alightPlace}에 도착해요.</> : <>보통 <strong>{plan.time}</strong>쯤 {trip.alightPlace}에서 내렸어요.</>} 벌써 내리셨나요?
          </span>
          <button type="button" className="btn-secondary" disabled={finishing} onClick={() => void finish(trip.alightPlace, plan.time)}>
            {plan.time}에 내렸어요
          </button>
        </div>
      )}

      {!alighting && cur === null && (
            <div className="field" role="group" aria-label="탑승 시 좌석 상태 지정">
              <div className="field-label">
                탑승 시 좌석 상태 <span className="unrecorded">미기록</span>
              </div>
              <div className="chips">
                <Chip value="standing" selected={false} onSelect={() => void mutate('서서 탑승으로 기록했습니다', async () => setInitialSeat(trip.id, 'standing'))}>
                  서서 탑승
                </Chip>
                <Chip value="seated" selected={false} onSelect={() => void mutate('앉아서 탑승으로 기록했습니다', async () => setInitialSeat(trip.id, 'seated'))}>
                  앉아서 탑승
                </Chip>
              </div>
            </div>
      )}

      {alighting && (
        <Section title="하차 기록">
          <div className="field" role="group" aria-label={trip.mode === 'subway' ? '하차역' : '하차 정류장'}>
            <div className="field-label">
              {trip.mode === 'subway' ? '하차역' : '하차 정류장'}
              {!alightPlace && <span className="unrecorded">미기록</span>}
            </div>
            <div className="chips">
              {alightPlace && !alightChips.some((c) => sameStation(c.value, alightPlace)) && (
                <Chip value={alightPlace} selected onSelect={() => setAlightPlace(null)}>
                  {alightPlace}
                </Chip>
              )}
              {alightChips.map((c) => (
                <Chip key={c.value} value={c.value} selected={sameStation(alightPlace, c.value)} tone="suggest" onSelect={(v) => setAlightPlace(sameStation(alightPlace, v) ? null : v)}>
                  {c.value}
                </Chip>
              ))}
            </div>
            <input
              className="quick-input"
              type="text"
              aria-label="하차 장소"
              placeholder="다른 곳은 검색하거나 직접 입력"
              list="alight-known"
              value={alightPlace ?? ''}
              onChange={(e) => setAlightPlace(e.target.value || null)}
              autoComplete="off"
            />
            <datalist id="alight-known">
              {known.map((k) => (
                <option key={k} value={k} />
              ))}
            </datalist>
          </div>
          <TimeInput label="하차 시각" value={alightTime} onChange={(t) => (t || stale) && setAlightTime(t)} clearable={stale} nowLabel={stale ? undefined : '지금'} />
          {stale && plan && alightTime !== plan.time && (
            <button type="button" className="btn-small" onClick={() => setAlightTime(plan.time)}>
              평소라면 {plan.time} ({plan.similar ? '비슷한 구간' : `지난 ${plan.n}번`} 기준)
            </button>
          )}
          <div className="grid2">
            <button className="btn-primary" onClick={() => void finish(canonicalName(alightPlace, known), alightTime)} disabled={finishing}>
              {alightTime === null ? '시각 모름으로 완료' : '하차 완료'}
            </button>
            <button className="btn-secondary" onClick={() => setAlighting(false)} disabled={finishing}>
              취소
            </button>
          </div>
        </Section>
      )}

      {!alighting && !stale && positions.length > 0 && (
        <Section title="어디에 탔나요? (선택)">
          <div className="chips" role="group" aria-label="탄 위치">
            {positions.map((p) => (
              <Chip key={`${p.car}-${p.door}-${p.side}`} value={p.car} selected={false} tone="suggest" onSelect={() => void db.trips.update(trip.id, { car: p.car, door: p.door, side: p.side, updatedAt: Date.now() }).then(buzz)}>
                {p.car}-{p.door}{p.side ? ` ${SIDE_LABEL[p.side]}` : ''}
              </Chip>
            ))}
          </div>
          <p className="hint tight">다른 칸이면 아래 ‘상세 수정’에서 적을 수 있어요.</p>
        </Section>
      )}

      <Section title="좌석 변화 내역" className="events-section">
        {shown.length === 0 && <p className="muted small">자리에 앉거나 일어서면 아래 버튼을 누르세요. 시각은 저절로 남습니다.</p>}
        {shown.length > 0 && (
          <ul className="event-list" aria-label="좌석 변화 내역">
            {shown.map((e) =>
              editingId === e.id ? (
                <li key={e.id} className="event-item" style={{ display: 'block' }}>
                  <EventEditor
                    event={e}
                    places={seatPlaces}
                    known={known}
                    onCancel={() => setEditingId(null)}
                    onSave={(patch) => {
                      setEditingId(null)
                      void mutate('좌석 변화를 수정했습니다', () => updateSeatEvent(e.id, patch))
                    }}
                  />
                </li>
              ) : (
                <li key={e.id} className="event-item">
                  <span className="ev-text">{eventText(e)}</span>
                  <span className="ev-actions">
                    <button type="button" className="btn-text" aria-label={`${eventText(e)} 수정`} onClick={() => setEditingId(e.id)}>
                      수정
                    </button>
                    <button
                      type="button"
                      className="btn-text danger"
                      aria-label={`${eventText(e)} 삭제`}
                      onClick={() => void mutate('좌석 변화를 삭제했습니다', () => deleteSeatEvent(e.id))}
                    >
                      삭제
                    </button>
                  </span>
                </li>
              ),
            )}
          </ul>
        )}
      </Section>

      {lastNoPlace && editingId === null && (
        <Section title="어느 역에서요? (선택)">
          <div className="chips">
            {seatPlaces.map((r) => (
              <Chip key={r.value} value={r.value} selected={false} tone="suggest" onSelect={(v) => void db.seatEvents.update(lastNoPlace.id, { place: v })}>
                {r.value}
              </Chip>
            ))}
          </div>
          <input
            className="quick-input"
            type="text"
            aria-label="착석한 역 직접 입력"
            placeholder="다른 곳은 직접 입력 후 확인"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.currentTarget.value.trim()) void db.seatEvents.update(lastNoPlace.id, { place: canonicalName(e.currentTarget.value, known) })
            }}
          />
        </Section>
      )}


      {!alighting && !stale && hasOutlook(outlook) && (
        <Section title="이 구간의 지난 기록">
          <OutlookFacts o={outlook} showPositions={false} />
        </Section>
      )}

      {!alighting && (
        <div className="row-links">
            <Link className="btn-text" to={`/trip/${trip.id}`}>
              상세 수정
            </Link>
            <button className="btn-text danger" onClick={cancel}>
              이 탑승 삭제
            </button>
          </div>
      )}

      {/* 자주 누르는 동작은 엄지가 닿는 화면 아래에 고정한다 */}
      {!alighting && (
        <div className="ride-bar">
          {/* 지금 할 수 있는 동작을 강조: 서 있으면 '앉았다', 앉아 있으면 '일어섰다' */}
          <div className="grid2">
            <button className={`${cur === 'standing' ? 'btn-primary' : 'btn-secondary'} big`} onClick={() => void seat('seated')} disabled={cur === 'seated'}>
              <Armchair size={20} aria-hidden="true" /> 앉았다
            </button>
            <button className={`${cur === 'seated' ? 'btn-primary' : 'btn-secondary'} big`} onClick={() => void seat('standing')} disabled={cur === 'standing'}>
              <PersonStanding size={20} aria-hidden="true" /> 일어섰다
            </button>
          </div>
          <button className="btn-strong big" onClick={() => alight()} disabled={finishing}>
            하차
          </button>
        </div>
      )}
    </div>
  )
}
