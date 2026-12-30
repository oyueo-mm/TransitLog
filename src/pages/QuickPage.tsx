import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { getSetting, saveTrip, setSetting, startRide, touchTemplate } from '../db/repo'
import { lastAlight, lastRide, suggestBoardFromPrevAlight, suggestObservations, suggestPositions, suggestRoutes, type RouteSuggestion, type SuggestedFields } from '../domain/recommend'
import { canonicalName, formatTrainRoute, nearStation, sameStation } from '../domain/stations'
import { knownStations, suggestSeatPlaces } from '../domain/suggest'
import { nowHm, todayStr } from '../domain/time'
import {
  BUS_DOOR_LABEL,
  CROWDING_LABEL,
  MODE_LABEL,
  PURPOSE_LABEL,
  SERVICE_LABEL,
  SIDE_LABEL,
  emptyTripDraft,
  type BusDoor,
  type Crowding,
  type Mode,
  type Purpose,
  type SeatEventDraft,
  type SeatState,
  type Service,
  type Side,
} from '../domain/types'
import { Chip, ChipGroup, Section } from '../ui/common'
import { toast, useAllEvents, useAllTrips, useNow, useOngoing, useTemplates } from '../ui/hooks'
import { MidSeat } from '../ui/MidSeat'
import { ExpressCard, LAST_KEY, nextExpress, toastRideStarted } from '../ui/ExpressCard'
import { lineVar } from '../ui/LineBadge'
import { TimeInput } from '../ui/TimeInput'
import { OngoingPanel } from './OngoingPanel'
import { RoutePicker, type RouteValue } from '../ui/RoutePicker'

type Route = SuggestedFields

/** 다시 쓸 경로 값. 탄 위치는 탈 때마다 바뀌므로 가져오지 않는다 */
function pick(f: Route): Route {
  return {
    mode: f.mode,
    purpose: f.purpose ?? null,
    line: f.line ?? null,
    boardPlace: f.boardPlace ?? null,
    alightPlace: f.alightPlace ?? null,
    trainOrigin: f.trainOrigin ?? null,
    trainDestination: f.trainDestination ?? null,
    service: f.service ?? null,
  }
}

const toValue = (r: Route, mode: Mode): RouteValue => ({
  mode,
  line: r.line ?? null,
  boardPlace: r.boardPlace ?? null,
  alightPlace: r.alightPlace ?? null,
  trainOrigin: r.trainOrigin ?? null,
  trainDestination: r.trainDestination ?? null,
})

function routeLabelOf(r: Route): string {
  const stations = r.boardPlace || r.alightPlace ? `${r.boardPlace ?? '?'}→${r.alightPlace ?? '?'}` : null
  return [r.line, stations, formatTrainRoute(r.trainOrigin, r.trainDestination)].filter(Boolean).join(' ')
}

function StartPanel() {
  const trips = useAllTrips()
  const allEvents = useAllEvents()
  const templates = useTemplates()
  const now = useNow(30_000)
  const [kind, setKind] = useState<'ride' | 'observed'>('ride')
  const observing = kind === 'observed'
  const [mode, setMode] = useState<Mode>('subway')
  const [formRoute, setRoute] = useState<Route>({ mode: 'subway' })
  const route = formRoute
  const [initialSeat, setInitialSeat] = useState<SeatState | null>(null)
  const [events, setEvents] = useState<SeatEventDraft[]>([])
  const [crowding, setCrowding] = useState<Crowding | null>(null)
  const [waitOrder, setWaitOrder] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [timeOverride, setTimeOverride] = useState<string | null>(null)
  const [editTime, setEditTime] = useState(false)
  const [more, setMore] = useState(false)
  const [allRoutes, setAllRoutes] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const [last, setLast] = useState<Route | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void getSetting<Route | null>(LAST_KEY, null).then((l) => {
      if (l) {
        setLast(l)
      }
    })
  }, [])

  // 처음 열 때 한 번만, 지금 가장 추천하는 경로의 교통수단으로 시작한다. 보고 있는 동안에는 저절로 바뀌지 않는다
  const modeChosen = useRef(false)
  useEffect(() => {
    if (!trips || !templates || modeChosen.current) return
    modeChosen.current = true
    const best = nextExpress(trips, templates, new Date())?.fields.mode
    if (best && best !== 'subway') {
      setMode(best)
      setRoute({ mode: best })
    }
  }, [trips, templates])

  const all = useMemo(() => trips ?? [], [trips])
  const evs = useMemo(() => allEvents ?? [], [allEvents])
  const hm = nowHm()
  // 관찰은 전체 횟수나 마지막 경로가 아니라 관찰 시각의 시간대로 추천한다
  const observeHm = observing ? (timeOverride ?? hm) : undefined
  const suggestions = useMemo(() => {
    if (observeHm) return suggestObservations(route.line ? all.filter((t) => t.line === route.line) : all, { today: todayStr(), hm: observeHm, mode })
    const list = suggestRoutes(all, templates ?? [], { now, nowHm: hm, mode }, 12)
    if (last && last.mode === mode) {
      // 하차역을 비워 둔 '지난번 경로'가 같은 노선·승차역의 추천과 겹치면 한 번만 보여 준다
      if (!list.some((s) => s.fields.line === last.line && sameStation(s.fields.boardPlace, last.boardPlace))) {
        const item: RouteSuggestion = { key: 'last', label: routeLabelOf(last) || '지난번 경로', fields: last, count: 0, score: 99, reasons: ['마지막 사용'] }
        // 이미 다른 역에 내렸다면 지난번에 탄 역은 지금 있는 곳이 아니므로 뒤로 보낸다
        const from = lastAlight(all, todayStr(), hm)
        if (from && !nearStation(last.boardPlace, from.place)) list.push(item)
        else list.unshift(item)
      }
    }
    // 노선을 골랐다면 그 노선의 경로만 보여 준다
    return (route.line ? list.filter((s) => !s.fields.line || s.fields.line === route.line) : list).slice(0, 5)
    // 분 단위 시각이 바뀌면 같은 시간대 추천을 갱신
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, templates, mode, hm, observeHm, last, route.line])

  // 첫 화면에서 '다른 경로로 타기'로 왔다면 방금 지나친 추천을 다시 앞세우지 않는다
  const [params] = useSearchParams()
  const wantsOther = params.has('other')
  // 바로 탑승 카드: 고른 경로 > 방금 내린 뒤 갈아탈 경로 > 마지막 하차역·요일·시간대에 맞는 자주 탄 경로
  const picked = !!(route.line || route.boardPlace)
  const express = useMemo(() => {
    if (observing || !trips) return null
    if (picked) return { fields: { ...route, mode }, title: '고른 경로로 바로 탑승', reason: null as string | null, templateId: undefined as string | undefined }
    return wantsOther ? null : nextExpress(all, templates ?? [], now, mode)
  }, [observing, trips, picked, route, all, templates, mode, now, wantsOther])
  const passed = useMemo(() => (wantsOther && !observing ? nextExpress(all, templates ?? [], now, mode)?.fields : undefined), [wantsOther, observing, all, templates, now, mode])
  const choices = passed
    ? suggestions.filter((s) => !(s.fields.line === passed.line && sameStation(s.fields.boardPlace, passed.boardPlace) && sameStation(s.fields.alightPlace, passed.alightPlace)))
    : suggestions

  const line = route.line ?? null
  const boardPlace = route.boardPlace ?? null
  const prevAlight = suggestBoardFromPrevAlight(all, todayStr(), hm, 1439)
  // 마지막 탑승의 하차역이 비어 있으면 지금 있는 역을 몰라 추천이 빗나간다. 추정하지 않고 적을 곳을 알려 준다
  const prevRide = observing ? null : lastRide(all, todayStr(), hm)?.trip
  const noAlight = prevRide && prevRide.date === todayStr() && !prevRide.ongoing && !prevRide.alightPlace ? prevRide : null
  const positions = mode === 'subway' ? suggestPositions(all, line, boardPlace, 4) : []
  const seatPlaces = useMemo(() => suggestSeatPlaces(all, evs, { line, mode }), [all, evs, line, mode])
  const known = useMemo(() => knownStations(all, evs), [all, evs])

  const patch = (p: Partial<Route>) => {
    setRoute((r) => ({ ...r, ...p }))
    setCopied(null)
  }
  const switchMode = (m: Mode) => {
    modeChosen.current = true
    setMode(m)
    setRoute({ mode: m })
    setCopied(null)
  }
  const apply = (s: RouteSuggestion) => {
    modeChosen.current = true
    setMode(s.fields.mode ?? mode)
    setRoute({ ...pick(s.fields), mode: s.fields.mode ?? mode })
    setCopied(s.label)
    if (s.templateId) void touchTemplate(s.templateId)
    // 고른 경로의 탑승 버튼은 맨 위 카드에 있다. 다시 찾아 올라가지 않게 보여 준다
    if (!observing) window.scrollTo({ top: 0 })
  }

  const buildDraft = (route: Route = formRoute) => ({
    ...emptyTripDraft(todayStr(), mode),
    purpose: (route.purpose ?? null) as Purpose | null,
    line: route.line ?? null,
    boardPlace: canonicalName(route.boardPlace, known),
    alightPlace: canonicalName(route.alightPlace, known),
    trainOrigin: mode === 'subway' ? (route.trainOrigin ?? null) : null,
    trainDestination: mode === 'subway' ? (route.trainDestination ?? null) : null,
    service: mode === 'subway' ? (route.service ?? null) : null,
    car: mode === 'subway' ? (route.car ?? null) : null,
    door: mode === 'subway' ? (route.door ?? null) : null,
    side: mode === 'subway' ? (route.side ?? null) : null,
    busDoor: mode === 'bus' ? (route.busDoor ?? null) : null,
    waitOrder,
    initialSeat,
    crowding,
    note: note.trim() || null,
    boardTime: timeOverride ?? nowHm(),
  })
  // 중간 착석은 '서서 탑승'일 때만 의미가 있다
  const eventsToSave = initialSeat === 'standing' ? events : []

  const reset = () => {
    setInitialSeat(null)
    setEvents([])
    setCrowding(null)
    setWaitOrder(null)
    setNote('')
    setTimeOverride(null)
    setEditTime(false)
  }

  const rememberLast = async (from: Route = route) => {
    const r = pick({ ...from, alightPlace: null })
    await setSetting(LAST_KEY, r)
    setLast(r)
  }

  /**
   * 관찰 기록 저장: 탑승하지 않았으므로 하차·좌석 정보는 만들지 않는다.
   * 연속 관찰을 위해 교통수단·노선·관찰 장소는 유지하고 열차 구간·위치·혼잡도·비고·시각은 비운다.
   */
  const saveObservation = async () => {
    setBusy(true)
    try {
      const d = buildDraft()
      await saveTrip(
        { ...d, kind: 'observed', ongoing: false, alightPlace: null, alightTime: null, initialSeat: null, seatLogComplete: null },
        [],
      )
      reset()
      setRoute((r) => ({ mode: r.mode, line: r.line ?? null, boardPlace: r.boardPlace ?? null }))
      setCopied(null)
      toast('관찰 기록을 저장했습니다')
    } finally {
      setBusy(false)
    }
  }

  const start = async () => {
    setBusy(true)
    try {
      const trip = await startRide(buildDraft(), eventsToSave)
      await rememberLast()
      reset()
      toastRideStarted(trip)
    } finally {
      setBusy(false)
    }
  }
  /** 카드에 보이는 경로 그대로, 누른 좌석 상태로 한 번에 탑승을 시작한다 */
  const startExpress = async (seat: SeatState) => {
    if (!express || busy) return
    setBusy(true)
    try {
      const trip = await startRide({ ...buildDraft(express.fields), initialSeat: seat }, seat === 'standing' ? eventsToSave : [])
      await rememberLast(express.fields)
      if (express.templateId) await touchTemplate(express.templateId)
      reset()
      toastRideStarted(trip)
    } finally {
      setBusy(false)
    }
  }
  const saveOnly = async () => {
    setBusy(true)
    try {
      await saveTrip({ ...buildDraft(), ongoing: false }, eventsToSave)
      await rememberLast()
      reset()
      toast('하차 기록 없이 저장했습니다')
    } finally {
      setBusy(false)
    }
  }

  const posSummary = [route.car != null || route.door != null ? `${route.car ?? '?'}-${route.door ?? '?'}` : null, route.side ? SIDE_LABEL[route.side] : null, waitOrder ? `${waitOrder}번째` : null]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="page quick">
      <header className="page-head">
        <h1>빠른 기록</h1>
        {observing && <div className="muted">타지 않고 본 것만 남깁니다 · 좌석 상태는 기록하지 않아요</div>}
      </header>

      <div className="seg-pair">
      {/* 0. 기록 종류: 탑승(기본) / 관찰 */}
      <div className="seg" role="group" aria-label="기록 종류">
        {([['ride', '탑승'], ['observed', '관찰']] as const).map(([k, label]) => (
          <button key={k} type="button" className={`seg-btn ${kind === k ? 'is-on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>
            {label}
          </button>
        ))}
      </div>

      {/* 1. 지하철 / 버스 */}
      <div className="seg" role="group" aria-label="교통수단">
        {(Object.keys(MODE_LABEL) as Mode[]).map((m) => (
          <button key={m} type="button" className={`seg-btn ${mode === m ? 'is-on' : ''}`} aria-pressed={mode === m} onClick={() => switchMode(m)}>
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>
      </div>

      {express && <ExpressCard express={express} trips={all} events={evs} onStart={startExpress} />}
      {noAlight && (
        <p className="hint">
          마지막 탑승의 하차 장소가 비어 있어 내린 곳을 추천에 쓰지 못했어요. <Link className="btn-text" to={`/trip/${noAlight.id}`}>하차 장소 적기</Link>
        </p>
      )}

      {choices.length > 0 && (
        <Section title={observing ? '이 시간대 추천' : '자주 타는 경로'}>
          <div className="route-list">
            {(allRoutes ? choices : choices.slice(0, 3)).map((s) => (
              <button key={s.key} type="button" className={`route-row ${copied === s.label ? 'is-on' : ''}`} style={lineVar(s.fields.line, s.fields.mode)} aria-pressed={copied === s.label} onClick={() => apply(s)}>
                <span className="route-row-main">{s.label}</span>
                <small>{s.reasons.slice(0, 2).join(' · ')}</small>
              </button>
            ))}
          </div>
          {choices.length > 3 && !allRoutes && (
            <button type="button" className="btn-text route-more" onClick={() => setAllRoutes(true)}>
              {choices.length - 3}개 더 보기
            </button>
          )}
          {copied && (
            <p className="hint tight">
              ‘{copied}’ {observing ? '값을' : '경로를'} 가져왔어요. 아래에서 바꿀 수 있고, <strong>{observing ? '혼잡도' : '좌석 상태와 혼잡도'}는 지금 상황을 직접 선택</strong>해 주세요.
            </p>
          )}
        </Section>
      )}

      {/* 2~5. 노선, 승차역, 하차역, 열차 운행 출발지·종착역 */}
      <Section title="직접 입력">
        {/* 기록을 읽기 전에는 그리지 않는다: 노선 버튼이 도중에 바뀌면 잘못 누를 수 있다 */}
        {trips && (
          <RoutePicker
            value={toValue(route, mode)}
            history={all}
            historyEvents={evs}
            clearOnLineChange
            prevAlight={observing ? null : prevAlight}
            showAlight={!observing}
            nearTime={observeHm}
            boardLabel={observing ? '관찰' : undefined}
            onChange={(p) => patch(p)}
          />
        )}
      </Section>

      {/* 6. 탑승 시각 */}
      <div className="field" role="group" aria-label={observing ? '관찰 시각 설정' : '탑승 시각 설정'}>
        <div className="field-label">{observing ? '관찰 시각' : '탑승 시각'}</div>
        {editTime ? (
          <>
            <TimeInput label={observing ? '관찰 시각' : '탑승 시각'} value={timeOverride ?? hm} onChange={(t) => setTimeOverride(t)} clearable={false} hideLabel />
            <button type="button" className="btn-text" onClick={() => (setEditTime(false), setTimeOverride(null))}>
              지금으로
            </button>
          </>
        ) : (
          <div className="timerow">
            <strong>지금 ({hm})</strong>
            <button type="button" className="btn-text" onClick={() => (setEditTime(true), setTimeOverride(hm))}>
              수정
            </button>
          </div>
        )}
      </div>

      {/* 7. 칸·문, 좌우, 대기 순서 (필요할 때 펼치기) */}
      <button type="button" className="btn-text more" aria-expanded={more} onClick={() => setMore((m) => !m)}>
        {more ? '위치·대기 순서 접기' : `위치·대기 순서 ${posSummary ? `(${posSummary}) ` : ''}펼치기`}
        {more ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {more && (
        <Section>
          {mode === 'subway' ? (
            <>
              {positions.length > 0 && (
                <div className="field" role="group" aria-label="자주 탄 위치">
                  <div className="field-label">자주 탄 위치</div>
                  <div className="chips">
                    {positions.map((p) => {
                      const on = route.car === p.car && route.door === p.door && (route.side ?? null) === (p.side ?? null)
                      return (
                        <Chip key={`${p.car}-${p.door}-${p.side}`} value={`${p.car}-${p.door}`} selected={on} tone="suggest" onSelect={() => patch({ car: p.car, door: p.door, side: p.side })}>
                          {p.car}-{p.door}
                          {p.side ? ' ' + SIDE_LABEL[p.side] : ''}
                        </Chip>
                      )
                    })}
                  </div>
                </div>
              )}
              <div className="grid2">
                <div className="field">
                  <label className="field-label" htmlFor="q-car">
                    칸 {route.car == null && <span className="unrecorded">미기록</span>}
                  </label>
                  <input id="q-car" type="number" inputMode="numeric" min={1} max={12} value={route.car ?? ''} onChange={(e) => patch({ car: e.target.value ? Number(e.target.value) : null })} />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="q-door">
                    문 {route.door == null && <span className="unrecorded">미기록</span>}
                  </label>
                  <input id="q-door" type="number" inputMode="numeric" min={1} max={6} value={route.door ?? ''} onChange={(e) => patch({ door: e.target.value ? Number(e.target.value) : null })} />
                </div>
              </div>
              <ChipGroup<Side>
                label="좌우 방향"
                options={(Object.keys(SIDE_LABEL) as Side[]).map((s) => ({ value: s, label: SIDE_LABEL[s] }))}
                value={route.side ?? null}
                onChange={(v) => patch({ side: v })}
              />
              <ChipGroup<Service>
                label="운행 종류"
                options={(Object.keys(SERVICE_LABEL) as Service[]).map((s) => ({ value: s, label: SERVICE_LABEL[s] }))}
                value={route.service ?? null}
                onChange={(v) => patch({ service: v })}
              />
            </>
          ) : (
            <ChipGroup<BusDoor>
              label="승차 문"
              options={(Object.keys(BUS_DOOR_LABEL) as BusDoor[]).map((s) => ({ value: s, label: BUS_DOOR_LABEL[s] }))}
              value={route.busDoor ?? null}
              onChange={(v) => patch({ busDoor: v })}
            />
          )}
          <ChipGroup<number>
            label="대기 순서"
            options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: `${n}번째` }))}
            value={waitOrder}
            onChange={setWaitOrder}
          />
          <ChipGroup<Purpose>
            label="목적"
            options={(Object.keys(PURPOSE_LABEL) as Purpose[]).map((p) => ({ value: p, label: PURPOSE_LABEL[p] }))}
            value={route.purpose ?? null}
            onChange={(v) => patch({ purpose: v })}
          />
        </Section>
      )}

      {/* 8~9. 좌석 상태와 중간 착석 (탑승 기록에만) */}
      {!observing && (
      <Section title="좌석">
        <ChipGroup<SeatState>
          label="지금 좌석 상태"
          options={[
            { value: 'standing', label: '서서 탑승' },
            { value: 'seated', label: '앉아서 탑승' },
          ]}
          value={initialSeat}
          onChange={setInitialSeat}
          hint="그때그때 직접 고른 값만 기록됩니다. 건너뛰면 ‘미기록’이에요."
        />
        {initialSeat === 'standing' && <MidSeat events={events} onChange={setEvents} places={seatPlaces} known={known} />}
      </Section>
      )}

      {/* 10. 혼잡도와 비고 */}
      <Section title="혼잡도·비고 (선택)">
        <ChipGroup<Crowding>
          label="혼잡도"
          options={(Object.keys(CROWDING_LABEL) as Crowding[]).map((c) => ({ value: c, label: CROWDING_LABEL[c] }))}
          value={crowding}
          onChange={setCrowding}
        />
        <div className="field">
          <label className="field-label" htmlFor="q-note">
            비고
          </label>
          <input id="q-note" type="text" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" enterKeyHint="done" />
        </div>
      </Section>

      {/* 11. 기록 저장 */}
      <div className={`startbar ${wantsOther && !picked ? 'is-idle' : ''}`}>
        {observing ? (
          <button type="button" className="btn-primary big" onClick={saveObservation} disabled={busy}>
            관찰 기록 저장
          </button>
        ) : (
          <>
            <button type="button" className="btn-primary big" onClick={start} disabled={busy}>
              지금 탑승
            </button>
            <button type="button" className="btn-text" onClick={saveOnly} disabled={busy}>
              하차 기록 없이 저장
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export function QuickPage() {
  const ongoing = useOngoing()
  if (ongoing === undefined) return <div className="page"><p className="muted">불러오는 중…</p></div>
  return ongoing.trip ? <OngoingPanel trip={ongoing.trip} /> : <StartPanel />
}
