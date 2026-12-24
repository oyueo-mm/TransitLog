/**
 * 가상의 통학 기록 한 학년치를 만든다 (README 화면 캡처·수동 점검용).
 * 실제 기록이 아니다: 고정 시드 난수로 만들며 노선·역·행선지는 모두 지어낸 이름이다.
 * 공개되는 화면이므로 실제 역 이름을 쓰지 않는다 (tests/demoData.test.ts 가 확인).
 *
 *   node scripts/demo-data.mjs [끝나는 날짜 YYYY-MM-DD] > private/demo.json
 */
const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function demoBackup(endDate = ymd(new Date())) {
  let seed = 20260302
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1))
  const pickOne = (a) => a[int(0, a.length - 1)]
  const hm = (m) => `${pad(Math.floor(((m % 1440) + 1440) % 1440 / 60))}:${pad(((m % 60) + 60) % 60)}`

  const end = new Date(`${endDate}T00:00:00`)
  const trips = []
  const seatEvents = []
  const days = []
  let n = 0

  const ride = (date, at, o) => {
    const id = `demo-${++n}`
    const created = new Date(`${date}T${hm(at)}:00`).getTime()
    const seated = rnd() < o.seatChance
    const alight = at + o.minutes + int(-2, 4)
    trips.push({
      id, date, kind: 'ride', mode: 'subway', purpose: o.purpose, ongoing: false,
      line: o.line, boardPlace: o.from, alightPlace: o.to, boardTime: hm(at), alightTime: hm(alight), reportedDurationMin: null,
      trainOrigin: o.origin ?? null, trainDestination: o.dest ?? null, service: o.service ?? 'normal',
      car: o.car, door: o.door, side: 'left', busDoor: null, waitOrder: int(1, 4),
      initialSeat: rnd() < 0.05 ? null : seated ? 'seated' : 'standing', seatLogComplete: true,
      crowding: o.busy ? pickOne(['crowded', 'very_crowded', 'normal']) : pickOne(['free', 'normal', 'normal']),
      delayMinutes: rnd() < 0.05 ? int(3, 15) : null, incident: null, note: null, naFields: [], source: 'manual', importKey: null,
      createdAt: created, updatedAt: created,
    })
    const last = trips.at(-1)
    if (last.initialSeat === 'standing' && rnd() < o.laterChance) {
      const [place, frac] = pickOne(o.stops)
      seatEvents.push({ id: `demo-e${n}`, tripId: id, time: hm(at + Math.round(o.minutes * frac)), state: 'seated', place, note: null, createdAt: created + 1 })
    }
    return alight
  }

  for (let back = 290; back >= 0; back--) {
    const d = new Date(end)
    d.setDate(d.getDate() - back)
    const wd = d.getDay()
    const vacation = back > 110 && back < 175
    if (wd === 0 || wd === 6 || (vacation && rnd() < 0.93) || rnd() < 0.1) continue
    const date = ymd(d)
    const leave = (wd % 2 ? 7 * 60 + 20 : 8 * 60 + 35) + int(-6, 8)
    const spot = pickOne([[3, 2, 0.12], [10, 3, 0.45], [10, 3, 0.45], [7, 1, 0.2]])
    let t = ride(date, leave + 9, { purpose: 'to_school', line: '구름선', from: '구름나루역', to: '고래언덕역', minutes: 7, seatChance: 0.35, laterChance: 0.05, stops: [['조약구름역', 0.4]], car: 4, door: 2, dest: '새털섬', origin: '뭉게섬' })
    // 가끔은 다른 곳에서 내리거나 들렀다 간다
    const detour = back > 0 ? rnd() : 1
    if (detour < 0.12) t = ride(date, t + int(5, 9), { purpose: 'to_school', line: '고래선', from: '고래언덕역', to: '도토리숲역', minutes: 38, seatChance: spot[2], laterChance: 0.5, stops: [['종이배역', 0.4], ['솜이불역', 0.6]], car: spot[0], door: spot[1], dest: '무지개끝', origin: '산호마을', busy: true })
    else {
      t = ride(date, t + int(5, 9), { purpose: 'to_school', line: '고래선', from: '고래언덕역', to: '별사탕역', minutes: 44, seatChance: spot[2], laterChance: 0.55, stops: [['종이배역', 0.4], ['솜이불역', 0.55], ['도토리숲역', 0.9]], car: spot[0], door: spot[1], dest: pickOne(['무지개끝', '오로라만']), origin: pickOne(['산호마을', '해파리만']), busy: true })
      t = ride(date, t + int(3, 6), { purpose: 'to_school', line: '별빛선', from: '별사탕역', to: '달토끼대역', minutes: 12, seatChance: 0.1, laterChance: 0.1, stops: [['유성우역', 0.8]], car: 6, door: 3, dest: '꼬마별', origin: '꼬마별', busy: true })
    }
    const arrive = t + int(8, 12)
    const back1 = (wd === 5 ? 15 * 60 : 18 * 60) + int(-10, 25)
    if (back > 0) {
      t = ride(date, back1 + 10, { purpose: 'from_school', line: '별빛선', from: '달토끼대역', to: '별사탕역', minutes: 12, seatChance: 0.2, laterChance: 0.1, stops: [['유성우역', 0.2]], car: 1, door: 1, dest: '꼬마별', origin: '꼬마별', busy: true })
      const stop = rnd()
      if (stop < 0.16) t = ride(date, t + int(4, 9), { purpose: 'from_school', line: '고래선', from: '별사탕역', to: '솜이불역', minutes: 21, seatChance: 0.2, laterChance: 0.4, stops: [['도토리숲역', 0.2]], car: spot[0], door: spot[1], dest: '산호마을', origin: '무지개끝' })
      else if (stop < 0.26) t = ride(date, t + int(4, 9), { purpose: 'from_school', line: '구름선', from: '별사탕역', to: '조약구름역', minutes: 52, seatChance: 0.5, laterChance: 0.4, stops: [['유성우역', 0.3]], car: 2, door: 1, dest: '뭉게섬', origin: '새털섬' })
      else {
        t = ride(date, t + int(4, 9), { purpose: 'from_school', line: '고래선', from: '별사탕역', to: '고래언덕역', minutes: 45, seatChance: 0.22, laterChance: 0.65, stops: [['도토리숲역', 0.08], ['솜이불역', 0.45], ['종이배역', 0.6]], car: spot[0], door: spot[1], dest: pickOne(['산호마을', '해파리만', '진주해변']), origin: '무지개끝', busy: wd !== 5 })
        t = ride(date, t + int(5, 10), { purpose: 'from_school', line: '구름선', from: '고래언덕역', to: '구름나루역', minutes: 7, seatChance: 0.4, laterChance: 0.05, stops: [['조약구름역', 0.6]], car: 2, door: 4, dest: '뭉게섬', origin: '새털섬' })
      }
    }
    days.push({ date, homeDepart: hm(leave), schoolArrive: hm(arrive), schoolDepart: back > 0 ? hm(back1) : null, homeArrive: back > 0 ? hm(t + 8) : null, note: null, updatedAt: d.getTime() })
  }
  const settings = [{ key: 'lastBackupAt', value: end.getTime() + 86_400_000 }]
  return { app: 'TransitLog', schemaVersion: 1, exportedAt: new Date().toISOString(), data: { trips, seatEvents, days, templates: [], settings } }
}

if (globalThis.process?.argv?.[1]?.endsWith('demo-data.mjs')) process.stdout.write(JSON.stringify(demoBackup(process.argv[2])))
