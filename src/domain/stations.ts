/**
 * 노선 기본값과 역 이름 정규화.
 *
 * 역·행선지의 기본 추천 목록은 두지 않는다. 공개 저장소에 개인의 통학 경로가 드러나지 않게 하기 위해서이며,
 * 추천은 모두 그 기기에 저장된 기록에서만 만든다 (suggest.ts).
 */
/** 기록이 없을 때 노선 버튼에 보여 줄 노선 */
export const DEFAULT_LINES = ['1호선', '2호선', '3호선']

/**
 * 같은 역을 같게 보기 위한 비교 키. 공백을 없애고 끝의 '역'을 뗀다 ('고래언덕역' = '고래언덕' = ' 고래언덕 역').
 * 저장하는 값은 바꾸지 않고, 추천·중복 판단 때만 쓴다.
 */
export function stationKey(name: string | null | undefined): string {
  const s = (name ?? '').normalize('NFC').replace(/\s+/g, '')
  return s.length > 2 && s.endsWith('역') ? s.slice(0, -1) : s
}

export function sameStation(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = stationKey(a)
  return ka !== '' && ka === stationKey(b)
}

/**
 * 같은 역 앞인지. 버스 정류장이나 출구까지 적은 이름도 그 역으로 본다
 * ('고래언덕역 2번 출구' = '고래언덕역(중앙차로)' = '고래언덕'). 지금 있는 곳을 짐작하는 추천에만 쓰고, 기록을 합칠 때는 sameStation 을 쓴다.
 */
export function nearStation(a: string | null | undefined, b: string | null | undefined): boolean {
  const base = (name: string | null | undefined) => {
    const s = (name ?? '').normalize('NFC').replace(/\s+/g, '').replace(/(?<=.)[(.,·/].*$/, '')
    // '…역사문화공원역'처럼 이름 안에 든 '역사'에서는 자르지 않는다
    return stationKey(/^.{2,}?역(?!사)/.exec(s)?.[0] ?? s)
  }
  return sameStation(a, b) || (base(a) !== '' && base(a) === base(b))
}

/**
 * 직접 입력한 이름을 이미 쓰는 표기로 맞춘다. 알려진 표기가 없으면 입력한 그대로(앞뒤 공백만 정리) 둔다.
 * 예: '고래언덕' → 알려진 목록에 '고래언덕역'이 있으면 '고래언덕역'
 */
export function canonicalName(input: string | null | undefined, known: string[]): string | null {
  const v = (input ?? '').normalize('NFC').trim()
  if (!v) return null
  const hit = known.find((k) => sameStation(k, v))
  return hit ?? v
}

/** '행'을 붙여 읽기 좋게 (이미 '행'이나 '방향'으로 끝나면 그대로) */
export function destLabel(d: string | null | undefined): string {
  if (!d) return ''
  return /(행|방향)$/.test(d) ? d : `${d}행`
}

/**
 * 열차 운행 구간 표시. 한쪽만 알아도 표시하고, 출발지와 종착역이 같아도(순환 운행) 그대로 보여 준다.
 *   산호마을 → 무지개끝행 / 꼬마별 → 꼬마별행 / 뭉게섬 출발 / 새털섬행
 */
export function formatTrainRoute(origin: string | null | undefined, destination: string | null | undefined): string | null {
  const o = origin?.trim() || null
  const d = destination?.trim() || null
  if (o && d) return `${o} → ${destLabel(d)}`
  if (o) return `${o} 출발`
  if (d) return destLabel(d)
  return null
}
