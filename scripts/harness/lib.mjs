// 하네스 스크립트가 함께 쓰는 순수 함수. 파일·네트워크를 건드리지 않아 tests/harness.test.ts 가 그대로 검사한다.
import { createHash } from 'node:crypto'

/**
 * 경로 → 위험도. 위에서부터 처음 맞는 규칙을 쓰고, 어디에도 안 맞으면 L2 로 본다(모르면 올린다).
 * 이 판정은 최소선이다. 내용이 더 위험하면 사람이 올린다. 기준 설명은 docs/HARNESS.md.
 */
const RULES = [
  [3, /^src\/(db|sync|import)\//, '기록 저장·동기화·가져오기'],
  [3, /^src\/domain\/types\.ts$/, '저장되는 기록의 형태'],
  [3, /^src\/pages\/(ImportPage|SettingsPage)\.tsx$|^src\/ui\/(SyncSection\.tsx|syncHooks\.ts)$/, '백업·복원·가져오기·로그인 화면'],
  [3, /^scripts\/(check-privacy\.mjs|import-local\.ts)$|^\.gitignore$|^\.env/, '개인정보 보호 장치'],
  [3, /^\.github\/workflows\//, '배포 파이프라인'],
  [2, /^(AGENTS|CLAUDE)\.md$|^\.claude\//, '작업 지침·권한'],
  [0, /\.md$|^docs\//, '문서'],
  [1, /^src\/(pages|ui)\/.*\.tsx$|^src\/index\.css$|^public\/.*\.(png|svg|ico)$/, '화면'],
  [1, /^tests\//, '단위 테스트'],
]

export function classify(files) {
  const hits = files.map((file) => {
    const rule = RULES.find(([, re]) => re.test(file))
    return { file, level: rule ? rule[0] : 2, why: rule ? rule[2] : '공통 로직·설정' }
  })
  const level = Math.max(0, ...hits.map((h) => h.level))
  return { level, why: [...new Set(hits.filter((h) => h.level === level).map((h) => h.why))], hits }
}

const FAIL = /✘|✗|×|\bFAIL(ED)?\b|\b\w*Error\b|error TS\d+|Expected|Received|Timeout|timed out|##\[error\]/i
const NOISE = /##\[(group|endgroup|debug|warning)\]|node_modules\/|^at |npm (warn|notice)|\bwarning\b/i
const SECRET = /gh[pousr]_\w{20,}|github_pat_\w{20,}|GOCSPX-[\w-]{10,}|ya29\.[\w-]{20,}|eyJ[\w-]{20,}\.[\w-]{10,}/g

/** 긴 로그에서 실패를 설명하는 줄만 고른다. 맞는 줄이 없으면 끝부분을 돌려준다. */
export function extractFailures(log, max = 25) {
  const lines = String(log)
    .split('\n')
    .map((l) => l.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, '').replace(/\x1b\[[0-9;]*m/g, '').trim())
    .filter((l) => l && !NOISE.test(l))
    .map((l) => (l.length > 220 ? l.slice(0, 217) + '...' : l).replace(SECRET, '***'))
  const picked = [...new Set(lines.filter((l) => FAIL.test(l)))].slice(0, max)
  return picked.length ? picked : lines.slice(-Math.min(max, 10))
}

/** 작업 기록(docs/tasks/<이름>.md)의 '- 키: 값' 줄을 읽는다. */
export function parseTask(text) {
  const task = {}
  for (const m of String(text).matchAll(/^- (상태|브랜치|PR|검증|남은 일|모델): *(.*)$/gm)) task[m[1]] ??= m[2].trim()
  return task
}

/** Claude Code transcript(jsonl) 하나의 사용량. 숫자만 세고 대화 내용은 내보내지 않는다. */
export function summarizeTranscript(text) {
  const calls = new Map()
  const tools = new Map()
  for (const line of String(text).split('\n')) {
    let o
    try {
      o = JSON.parse(line)
    } catch {
      continue
    }
    if (o?.type !== 'assistant' || !o.message) continue
    // 응답 하나가 블록마다 여러 줄로 저장되므로 요청 단위로 한 번만 센다
    if (o.message.usage) calls.set(o.requestId ?? o.message.id ?? o.uuid, o.message.usage)
    for (const c of Array.isArray(o.message.content) ? o.message.content : []) {
      if (c?.type !== 'tool_use') continue
      tools.set(c.id, c.name + createHash('sha1').update(JSON.stringify(c.input ?? {})).digest('hex'))
    }
  }
  const sum = { calls: calls.size, input: 0, cacheWrite: 0, cacheRead: 0, output: 0, avgContext: 0, maxContext: 0, repeated: 0 }
  for (const u of calls.values()) {
    const [i, w, r] = [u.input_tokens ?? 0, u.cache_creation_input_tokens ?? 0, u.cache_read_input_tokens ?? 0]
    sum.input += i
    sum.cacheWrite += w
    sum.cacheRead += r
    sum.output += u.output_tokens ?? 0
    sum.maxContext = Math.max(sum.maxContext, i + w + r)
  }
  if (sum.calls) sum.avgContext = Math.round((sum.input + sum.cacheWrite + sum.cacheRead) / sum.calls)
  const same = new Map()
  for (const sig of tools.values()) same.set(sig, (same.get(sig) ?? 0) + 1)
  for (const n of same.values()) if (n >= 3) sum.repeated += n
  return sum
}
