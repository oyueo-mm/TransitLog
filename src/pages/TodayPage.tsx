import { Zap } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { alightPlan } from '../domain/alight'
import { dateStr } from '../domain/time'
import { DayView } from './DayView'
import { ExpressCard, nextExpress, startExpressRide } from '../ui/ExpressCard'
import { useAllEvents, useAllTrips, useNow, useOngoing, useSetting, useTemplates } from '../ui/hooks'
import { LiveCard } from '../ui/LiveCard'

const WEEK_MS = 7 * 86_400_000

/** 데이터가 있는데 최근 백업이 없으면 눈에 띄게 알린다 */
export function BackupBanner() {
  const trips = useAllTrips()
  const [last] = useSetting<number | null>('lastBackupAt', null)
  const now = useNow(60_000).getTime()
  if (!trips || trips.length === 0) return null
  const stale = last === null || now - last > WEEK_MS
  if (!stale) return null
  return (
    <Link to="/settings" className="banner warn">
      <strong>백업이 필요해요.</strong>{' '}
      {last === null ? '아직 백업한 적이 없습니다.' : `마지막 백업이 ${Math.floor((now - last) / 86_400_000)}일 전입니다.`} 기기를 바꾸거나 브라우저 데이터를
      지우면 기록이 사라질 수 있어요. ›
    </Link>
  )
}

/** 첫 화면에서 바로 타고, 타고 있으면 바로 이어서 기록한다 */
function RideLead() {
  const nav = useNavigate()
  const ongoing = useOngoing()
  const trips = useAllTrips()
  const events = useAllEvents()
  const templates = useTemplates()
  const now = useNow(30_000)
  if (!ongoing || !trips || !events || !templates) return null
  if (ongoing.trip) return <LiveCard trip={ongoing.trip} events={events.filter((e) => e.tripId === ongoing.trip!.id)} now={now} plan={alightPlan(ongoing.trip, trips)} />
  const express = nextExpress(trips, templates, now)
  if (!express)
    return (
      <div className="lead">
        {trips.length === 0 && (
          <p className="welcome">
            <strong>탈 때 한 번, 내릴 때 한 번.</strong> 앉아서 갔는지 서서 갔는지가 쌓이면 자주 타는 경로와 잘 앉은 자리를 알려 드려요.
          </p>
        )}
        <Link className="btn-primary big lead-cta" to="/quick">
          <Zap size={20} aria-hidden="true" /> 탑승 기록하기
        </Link>
        {trips.length === 0 && (
          <p className="welcome-more">
            <a href="?demo#/stats?view=flow">예시 기록으로 둘러보기</a> · <Link to="/settings">백업 복원</Link> · <Link to="/import">노트 가져오기</Link>
          </p>
        )}
      </div>
    )
  return (
    <div className="lead">
      <ExpressCard
        express={express}
        trips={trips}
        events={events}
        onStart={async (seat) => {
          await startExpressRide(express, seat)
          nav('/quick')
        }}
      />
      <Link className="btn-text lead-other" to="/quick?other">
        다른 경로로 타기 ›
      </Link>
    </div>
  )
}

export function TodayPage() {
  // 앱을 켜 둔 채 자정이 지나면 새 날짜로 넘어간다
  const today = dateStr(useNow(30_000))
  return (
    <>
      <BackupBanner />
      <DayView key={today} date={today} lead={<RideLead />} />
    </>
  )
}
