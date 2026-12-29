// Claude Code transcript 의 실측 사용량. 숫자만 출력하고 대화 내용은 내보내지 않는다.
//   node scripts/harness/tokens.mjs [파일 또는 폴더]   (기본: ~/.claude/projects)
// 전달한 transcript 만 센다. 다른 스레드·프로젝트 합계·요금은 여기서 알 수 없다.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { summarizeTranscript } from './lib.mjs'

const collect = (p) =>
  statSync(p).isDirectory() ? readdirSync(p).flatMap((f) => collect(join(p, f))) : p.endsWith('.jsonl') ? [p] : []
const k = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : `${(n / 1e3).toFixed(1)}k`)

const target = process.argv[2] ?? join(homedir(), '.claude', 'projects')
if (!existsSync(target)) {
  console.log(`transcript 없음: ${target} (이 환경에서는 측정할 수 없습니다)`)
  process.exit(0)
}
for (const f of collect(target)) {
  const s = summarizeTranscript(readFileSync(f, 'utf8'))
  if (!s.calls) continue
  console.log(
    `${basename(f, '.jsonl').slice(0, 8)}: 호출 ${s.calls} · 컨텍스트 평균 ${k(s.avgContext)} 최대 ${k(s.maxContext)} · ` +
      `입력 ${k(s.input)} 캐시쓰기 ${k(s.cacheWrite)} 캐시읽기 ${k(s.cacheRead)} 출력 ${k(s.output)} · 같은 호출 3회 이상 ${s.repeated}`,
  )
}
