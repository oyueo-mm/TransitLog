import type { Recap } from '../domain/recap'
import { hoursText } from '../domain/recap'
import { badges, commuterType, movies } from '../domain/recapStory'

/** 결산 공유 이미지(1080×1350). 역·노선·날짜별 동선은 넣지 않고 유형과 합계만 그린다 */
export async function recapImage(r: Recap, title: string): Promise<Blob | null> {
  const W = 1080
  const H = 1350
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d')
  if (!c) return null
  const font = (px: number, weight = 700) => `${weight} ${px}px system-ui, 'Noto Sans KR', 'Malgun Gothic', sans-serif`
  const text = (s: string, x: number, y: number, px: number, color: string, weight = 700) => {
    c.font = font(px, weight)
    c.fillStyle = color
    c.fillText(s, x, y)
  }
  c.fillStyle = '#1f4fd1'
  c.fillRect(0, 0, W, H)
  const type = commuterType(r)
  text(`나의 통학 결산 · ${title}`, 80, 130, 36, '#cfdcff')
  text(type.name, 76, 250, 88, '#ffffff', 800)
  text(type.line, 80, 315, 38, '#cfdcff', 500)
  text('지하철·버스에서 보낸 시간', 80, 420, 34, '#cfdcff', 500)
  text(hoursText(r.rideMinutes.sum), 72, 560, 140, '#ffffff', 800)
  const movie = movies(r.rideMinutes.sum)
  if (movie) text(movie, 80, 625, 38, '#cfdcff', 500)

  const tiles: Array<[string, string]> = [
    ['탑승', `${r.rides.toLocaleString('ko-KR')}번`],
    ['이동한 날', `${r.days}일`],
    ['서서 간 시간', r.standing.n ? hoursText(r.standing.sum) : '기록 없음'],
    ['앉아서 간 시간', r.seated.n ? hoursText(r.seated.sum) : '기록 없음'],
    ['타자마자 앉은 비율', r.seat.immediate.pct === null ? '기록 없음' : `${Math.round(r.seat.immediate.pct)}%`],
    ['모은 배지', `${badges(r).filter((b) => b.earned).length}개`],
  ]
  tiles.forEach(([k, v], i) => {
    const x = 80 + (i % 2) * 470
    const y = 670 + Math.floor(i / 2) * 200
    c.fillStyle = '#ffffff'
    c.beginPath()
    c.roundRect(x, y, 450, 180, 28)
    c.fill()
    text(k, x + 32, y + 62, 30, '#566073', 500)
    text(v, x + 32, y + 135, 60, '#1c2025', 800)
  })
  text('TransitLog', 80, 1310, 32, '#ffffff')
  c.textAlign = 'right'
  text(`${location.host}${import.meta.env.BASE_URL}`.replace(/\/$/, ''), W - 80, 1310, 28, '#cfdcff', 500)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}
