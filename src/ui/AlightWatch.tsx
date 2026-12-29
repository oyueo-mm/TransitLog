import { useEffect, useMemo } from 'react'
import { Bell, BellOff } from 'lucide-react'
import { alertStage, alightPlan, type AlightPlan } from '../domain/alight'
import { minutesSince } from '../domain/time'
import type { Trip } from '../domain/types'
import { alertAlight, askAlertPermission, clearRideNotice, setAlertPref, showRiding, useAlertState } from './alightAlert'
import { toast, useAllTrips, useNow } from './hooks'

/** 타고 있는 동안 어느 화면에 있든 알림을 챙긴다 */
export function AlightWatch({ trip }: { trip: Trip }) {
  const trips = useAllTrips()
  const now = useNow(10_000)
  const { pref, permission } = useAlertState()
  const plan = useMemo(() => (trips ? alightPlan(trip, trips) : null), [trip, trips])
  const loaded = !!trips
  useEffect(() => {
    if (loaded && pref !== 'off') void showRiding(trip, plan)
  }, [loaded, pref, permission, trip, plan])
  const stage = pref === 'off' ? null : alertStage(minutesSince(trip.date, trip.boardTime, now), plan, Number(pref))
  useEffect(() => {
    if (stage && plan && alertAlight(trip, plan, stage) && document.visibilityState === 'visible') toast('내릴 때가 됐어요. 내리면 ‘하차’를 눌러 주세요')
  }, [stage, plan, trip])
  return null
}

/** 내렸으면 알림창의 '탑승 중'을 치운다 (다른 기기에서 하차한 경우 포함) */
export function AlightCleanup() {
  useEffect(() => {
    void clearRideNotice()
  }, [])
  return null
}

/** 승차권 안의 한 줄: 하차 예상 시각과 알림 상태 */
export function AlightRow({ plan, trip }: { plan: AlightPlan | null; trip: Trip }) {
  const { pref, permission } = useAlertState()
  const off = pref === 'off' || permission === 'default'
  const turnOn = async () => {
    if (pref === 'off') setAlertPref('0')
    const p = permission === 'default' ? await askAlertPermission() : permission
    if (p === 'denied') toast('브라우저 설정에서 이 사이트의 알림이 막혀 있어요')
  }
  return (
    <div className="alight-row">
      {off ? <BellOff size={18} aria-hidden="true" /> : <Bell size={18} aria-hidden="true" />}
      <span>
        {plan ? <><strong>{plan.time}</strong>쯤 하차 예상{plan.similar && <span className="muted"> · 비슷한 구간 기준</span>}</> : trip.alightPlace ? `이 구간을 ${trip.mode === 'subway' ? '한 번' : '3번'} 타면 하차 시각을 예상해요` : '하차역을 정하면 하차 시각을 예상해요'}
      </span>
      {off && permission !== 'unsupported' && (
        <button type="button" className="btn-small" onClick={() => void turnOn()}>
          하차 알림 켜기
        </button>
      )}
    </div>
  )
}
