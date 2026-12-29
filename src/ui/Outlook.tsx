import { OUTLOOK_MIN, type SeatOutlook } from '../domain/outlook'
import { MIN_SAMPLE } from '../domain/coverage'
import type { Ratio } from '../domain/stats'
import { formatDuration } from '../domain/time'
import { SIDE_LABEL } from '../domain/types'

function Pct({ r }: { r: Ratio }) {
  return (
    <>
      <strong>{Math.round(r.pct ?? 0)}%</strong> <span className="muted">({r.num}/{r.den})</span>
    </>
  )
}

/** 같은 구간의 지난 기록 요약. 표본이 없는 항목은 아예 표시하지 않는다 */
export function OutlookFacts({ o, showPositions = true }: { o: SeatOutlook; showPositions?: boolean }) {
  const best = o.positions[0]
  const bestWait = best?.minutesToSeat.median ?? null
  const places = o.seatPlaces.slice(0, 3)
  const compare = o.positions.length >= 2
  return (
    <ul className="outlook" data-testid="outlook">
      {o.immediate.den > 0 && (
        <li>
          <span>탈 때 바로 앉음</span>
          <span><Pct r={o.immediate} /></span>
        </li>
      )}
      {o.satLater.den > 0 && (
        <li>
          <span>서서 탔다가 도중에 앉음</span>
          <span>
            <Pct r={o.satLater} />
            {o.minutesToSeat.median !== null && <span className="muted"> · 보통 {Math.round(o.minutesToSeat.median)}분 뒤</span>}
          </span>
        </li>
      )}
      {places.length > 0 && (
        <li>
          <span>자리가 난 곳</span>
          <span>{places.map((p) => `${p.place} ${p.count}번`).join(' · ')}</span>
        </li>
      )}
      {showPositions && compare && (
        <li>
          <span>잘 앉은 위치</span>
          <span>
            <strong>{best.car}-{best.door}</strong>
            {best.side && ` ${SIDE_LABEL[best.side]}`} <Pct r={best.seat} />
            {bestWait !== null && <span className="muted"> · 앉은 날은 보통 {bestWait < 1 ? '바로' : `${Math.round(bestWait)}분 뒤`}</span>}
          </span>
        </li>
      )}
      {o.duration.median !== null && (
        <li>
          <span>탑승 시간</span>
          <span>
            보통 <strong>{formatDuration(Math.round(o.duration.median))}</strong> <span className="muted">({o.duration.n}번)</span>
          </span>
        </li>
      )}
      {o.rides < MIN_SAMPLE && <li className="outlook-caution">기록이 {o.rides}번뿐이라 참고만 하세요</li>}
    </ul>
  )
}

export const hasOutlook = (o: SeatOutlook) => o.rides >= OUTLOOK_MIN
