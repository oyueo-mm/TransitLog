/**
 * 예시 기록으로 둘러보기: 주소에 ?demo 가 있으면 별도의 저장 공간(TransitLogDemo)에 가상 기록을 채워 보여 준다.
 * 이 브라우저에 있는 실제 기록과 완전히 분리되고, 동기화와 알림은 켜지 않는다.
 */
export const isDemo = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo')

export async function seedDemo(): Promise<void> {
  const [{ demoBackup }, { parseBackup, restoreReplace }, { db }, { getSetting, setSetting }, { todayStr }] = await Promise.all([
    import('../scripts/demo-data.mjs'),
    import('./db/backup'),
    import('./db/db'),
    import('./db/repo'),
    import('./domain/time'),
  ])
  const today = todayStr()
  if ((await getSetting('demoDate', '', db)) === today) return
  const b = demoBackup(today)
  // 오늘 기록은 비워 두어 바로 탑승을 눌러 볼 수 있게 한다
  b.data.trips = b.data.trips.filter((t) => t.date !== today)
  const ids = new Set(b.data.trips.map((t) => t.id))
  b.data.seatEvents = b.data.seatEvents.filter((e) => ids.has(e.tripId))
  b.data.days = b.data.days.filter((d) => d.date !== today)
  const parsed = parseBackup(JSON.stringify(b))
  if (!parsed.ok) throw new Error(parsed.error)
  await restoreReplace(parsed.backup)
  await setSetting('demoDate', today)
}
