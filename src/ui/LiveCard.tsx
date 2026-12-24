import { Link } from 'react-router-dom'
import type { AlightPlan } from '../domain/alight'
import { currentSeat } from '../domain/seatLog'
import { formatDuration, minutesSince } from '../domain/time'
import type { SeatEvent, Trip } from '../domain/types'
import { LineBadge, lineVar } from './LineBadge'

/** 첫 화면에 보이는 '탑승 중' 카드. 누르면 좌석 변화와 하차를 기록하는 화면으로 간다 */
export function LiveCard({ trip, events, now, plan }: { trip: Trip; events: SeatEvent[]; now: Date; plan: AlightPlan | null }) {
  const seat = currentSeat(trip, events)
  const elapsed = minutesSince(trip.date, trip.boardTime, now)
  const due = !!plan && elapsed !== null && elapsed >= plan.minutes
  return (
    <Link to="/quick" className="live-card" style={lineVar(trip.line, trip.mode)}>
      <span className="live-card-top">
        <span className="live-dot" aria-hidden="true" />
        <strong>탑승 중</strong>
        {elapsed !== null && <span className="muted">{formatDuration(elapsed)}째</span>}
      </span>
      <span className="live-card-route">
        <LineBadge line={trip.line} mode={trip.mode} />
        {(trip.boardPlace || trip.alightPlace) && <strong>{trip.boardPlace ?? '?'}{trip.alightPlace && ` → ${trip.alightPlace}`}</strong>}
      </span>
      <span className="live-card-foot">
        <span className="muted">
          {trip.boardTime} 승차{plan && ` · ${plan.time}쯤 하차 예상`}{seat && ` · ${seat === 'seated' ? '앉아 있음' : '서 있음'}`}
        </span>
        <strong className="live-card-go">{due ? '내리셨나요? 하차 기록 ›' : '좌석·하차 기록 ›'}</strong>
      </span>
    </Link>
  )
}
