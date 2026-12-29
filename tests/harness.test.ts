import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { classify, extractFailures, parseTask, summarizeTranscript } from '../scripts/harness/lib.mjs'

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

describe('위험도 판정', () => {
  it.each([
    ['docs/GUIDE.md', 0],
    ['README.md', 0],
    ['src/ui/LineBadge.tsx', 1],
    ['src/index.css', 1],
    ['tests/time.test.ts', 1],
    ['AGENTS.md', 2],
    ['.claude/settings.json', 2],
    ['src/domain/stats.ts', 2],
    ['src/ui/appUpdate.ts', 2],
    ['vite.config.ts', 2],
    ['package-lock.json', 2],
    ['e2e/app.spec.ts', 2],
    ['처음-보는-파일', 2],
    ['src/db/db.ts', 3],
    ['src/sync/merge.ts', 3],
    ['src/import/parser.ts', 3],
    ['src/domain/types.ts', 3],
    ['src/pages/SettingsPage.tsx', 3],
    ['src/ui/SyncSection.tsx', 3],
    ['scripts/check-privacy.mjs', 3],
    ['.gitignore', 3],
    ['.github/workflows/ci-deploy.yml', 3],
  ])('%s 는 L%i', (file, level) => {
    expect(classify([file]).level).toBe(level)
  })

  it('여러 파일이면 가장 높은 수준을 따르고 그 이유만 알린다', () => {
    const r = classify(['README.md', 'src/db/repo.ts', 'src/index.css'])
    expect(r.level).toBe(3)
    expect(r.why).toEqual(['기록 저장·동기화·가져오기'])
  })

  it('바뀐 파일이 없으면 L0', () => {
    expect(classify([])).toEqual({ level: 0, why: [], hits: [] })
  })
})

describe('실패 로그 요약', () => {
  it('원인 줄만 남기고 시각·색·중복을 없앤다', () => {
    const log = [
      '2026-01-01T00:00:00.000Z ✓ tests/a.test.ts',
      '2026-01-01T00:00:00.000Z \x1b[31mAssertionError: expected 1 to be 2\x1b[0m',
      'AssertionError: expected 1 to be 2',
      '    at node_modules/x/y.js:1:1',
    ].join('\n')
    expect(extractFailures(log)).toEqual(['AssertionError: expected 1 to be 2'])
  })

  it('원인 줄을 못 찾으면 끝부분을 보여 준다', () => {
    expect(extractFailures('하나\n둘\n셋', 2)).toEqual(['둘', '셋'])
  })

  it('토큰처럼 보이는 문자열은 가린다', () => {
    expect(extractFailures(`Error: ghp_${'a'.repeat(30)}`)).toEqual(['Error: ***'])
  })
})

describe('작업 기록·사용량', () => {
  it('README 의 예시 형식을 읽는다', () => {
    const t = parseTask(read('docs/tasks/README.md'))
    expect(t.브랜치).toBe('claude/…')
    expect(t.PR).toBe('#12')
    expect(t['남은 일']).toBe('다음에 할 일')
  })

  it('같은 응답이 여러 줄로 저장돼도 한 번만 센다', () => {
    const row = (requestId: string, id: string) =>
      JSON.stringify({
        type: 'assistant',
        requestId,
        message: { usage: { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 5 }, content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'x' } }] },
      })
    const s = summarizeTranscript([row('r1', 't1'), row('r1', 't2'), row('r2', 't3'), '깨진 줄'].join('\n'))
    expect(s).toMatchObject({ calls: 2, input: 20, cacheRead: 180, output: 10, avgContext: 100, maxContext: 100, repeated: 3 })
  })
})

describe('지침 파일', () => {
  // 모든 스레드가 매번 읽으므로 커지면 상세 내용을 docs/ 로 옮긴다
  it('AGENTS.md 는 5KB 를 넘지 않고 CLAUDE.md 는 그것을 불러오기만 한다', () => {
    expect(Buffer.byteLength(read('AGENTS.md'))).toBeLessThanOrEqual(5 * 1024)
    expect(read('CLAUDE.md').trim()).toBe('@AGENTS.md')
  })

  it('AGENTS.md 가 가리키는 파일이 모두 있다', () => {
    const paths = [...read('AGENTS.md').matchAll(/(?:docs|scripts|src)\/[\w./-]+/g)].map((m) => m[0])
    expect(paths.length).toBeGreaterThan(5)
    for (const p of paths) expect(existsSync(new URL(`../${p}`, import.meta.url)), p).toBe(true)
  })
})
