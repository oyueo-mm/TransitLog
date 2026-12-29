import { useMemo, useState } from 'react'
import { Armchair, PersonStanding } from 'lucide-react'
import { deleteTrip, ongoingTrip, setSetting, startRide, touchTemplate } from '../db/repo'
import { rowsOnRoute, seatOutlook } from '../domain/outlook'
import { routeLabel, suggestRoutes, suggestTransfer, type SuggestedFields } from '../domain/recommend'
import { formatTrainRoute } from '../domain/stations'
import { rideRows } from '../domain/stats'
import { dateStr, nowHm, todayStr } from '../domain/time'
import { BUS_DOOR_LABEL, emptyTripDraft, PURPOSE_LABEL, SERVICE_LABEL, SIDE_LABEL, type Mode, type SeatEvent, type SeatState, type Trip, type RouteTemplate } from '../domain/types'
import { buzz, toast } from './hooks'
import { LineBadge, lineVar } from './LineBadge'
import { hasOutlook, OutlookFacts } from './Outlook'

export const LAST_KEY = 'quick.last'

export interface Express {
  fields: SuggestedFields
  title: string
  reason: string | null
  templateId?: string
}

/** 지금 탈 것 같은 경로: 방금 내린 뒤 갈아탈 경로 > 마지막 하차역·요일·시간대에 맞는 자주 탄 경로 */
export function nextExpress(all: Trip[], templates: RouteTemplate[], now: Date, mode?: Mode): Express | null {
  const hm = nowHm()
  const next = suggestTransfer(all, dateStr(now), hm)
  if (next && (!mode || next.fields.mode === mode)) return { fields: next.fields, title: '바로 갈아타기', reason: `${next.from}에서 내린 뒤 ${next.count}번 이어 탄 경로` }
  // 한 번만 타 본 경로는 버튼 한 번으로 기록할 만큼 확실하지 않으므로 건너뛴다
  const top = suggestRoutes(all, templates, { now, nowHm: hm, mode }, Infinity).find((s) => s.count >= 2 || s.templateId)
  if (!top) return null
  return { fields: top.fields, title: '바로 탑승', reason: top.reasons.slice(0, 2).join(' · '), templateId: top.templateId }
}

/** 탑승 시작을 알린다. 한 번에 저장되는 버튼이라 잘못 눌렀을 때 바로 되돌릴 수 있게 한다 */
export function toastRideStarted(trip: Trip) {
  toast('탑승을 시작했습니다', {
    label: '실행 취소',
    run: async () => {
      if ((await ongoingTrip())?.id !== trip.id) return toast('이미 하차한 탑승이라 되돌리지 못했습니다')
      await deleteTrip(trip.id)
    },
  })
}

/** 추천 경로 그대로 탑승을 시작한다. 좌석 상태는 사용자가 누른 값이다 */
export async function startExpressRide(e: Express, seat: SeatState): Promise<void> {
  const f = e.fields
  const mode = f.mode ?? 'subway'
  const trip = await startRide({ ...emptyTripDraft(todayStr(), mode), ...f, mode, boardTime: nowHm(), initialSeat: seat }, [])
  await setSetting(LAST_KEY, { ...f, mode, alightPlace: null })
  if (e.templateId) await touchTemplate(e.templateId)
  toastRideStarted(trip)
}

/** 승차역에서 하차역까지를 노선 색 선으로 잇는다 */
export function RouteStrip({ from, to }: { from: string | null | undefined; to: string | null | undefined }) {
  return (
    <div className="route-strip">
      <strong>{from ?? '승차역 미기록'}</strong>
      <span className="route-strip-arrow"> → </span>
      <strong>{to ?? '하차역 미정'}</strong>
    </div>
  )
}

export function ExpressCard(props: { express: Express; trips: Trip[]; events: SeatEvent[]; onStart: (seat: SeatState) => Promise<void> }) {
  const { express, trips, events } = props
  const r = express.fields
  const mode = r.mode ?? 'subway'
  const [busy, setBusy] = useState(false)
  const outlook = useMemo(
    () => seatOutlook(rowsOnRoute(rideRows(trips, events), { mode, line: r.line ?? null, boardPlace: r.boardPlace ?? null, alightPlace: r.alightPlace ?? null })),
    [trips, events, mode, r.line, r.boardPlace, r.alightPlace],
  )
  // 위치는 추천하지 않는다. 직접 고른 경로에 사용자가 넣은 위치가 있을 때만 나온다
  const spot = r.car != null || r.door != null ? `${r.car ?? '?'}-${r.door ?? '?'}` : null
  // 누르면 기록될 내용을 빠짐없이 보여 준다
  const detail = [
    formatTrainRoute(r.trainOrigin, r.trainDestination),
    r.service && r.service !== 'normal' ? SERVICE_LABEL[r.service] : null,
    spot,
    r.side ? SIDE_LABEL[r.side] : null,
    r.busDoor ? BUS_DOOR_LABEL[r.busDoor] : null,
    r.purpose ? PURPOSE_LABEL[r.purpose] : null,
  ].filter(Boolean)
  const start = async (seat: SeatState) => {
    if (busy) return
    setBusy(true)
    try {
      await props.onStart(seat)
      buzz()
    } catch {
      toast('탑승을 저장하지 못했습니다. 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="express" aria-label="바로 탑승" style={lineVar(r.line, mode)}>
      <div className="express-head">
        <h2>{express.title}</h2>
        {express.reason && <span className="muted small">{express.reason}</span>}
      </div>
      <div className="express-route">
        {r.line && <LineBadge line={r.line} mode={mode} />}
        {r.boardPlace || r.alightPlace ? <RouteStrip from={r.boardPlace} to={r.alightPlace} /> : !r.line && <strong>{routeLabel({ ...r, mode })}</strong>}
        {detail.length > 0 && <span className="muted small">{detail.join(' · ')}</span>}
      </div>
      <div className="grid2">
        <button type="button" className="btn-primary big" onClick={() => void start('standing')} disabled={busy}>
          <PersonStanding size={20} aria-hidden="true" /> 서서 바로 탑승
        </button>
        <button type="button" className="btn-primary big" onClick={() => void start('seated')} disabled={busy}>
          <Armchair size={20} aria-hidden="true" /> 앉아서 바로 탑승
        </button>
      </div>
      {hasOutlook(outlook) && (
        <details className="outlook-fold">
          <summary>
            이 구간 지난 기록 {outlook.rides}번
            {outlook.immediate.pct !== null && ` · 바로 앉음 ${Math.round(outlook.immediate.pct)}%`}
          </summary>
          <OutlookFacts o={outlook} />
        </details>
      )}
    </section>
  )
}
