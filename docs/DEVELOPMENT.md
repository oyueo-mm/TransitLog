# 개발·배포

## 설치와 실행

```bash
npm install
npm run dev        # 개발 서버 (http://localhost:5173)
npm run build      # 타입 검사 + 프로덕션 빌드 (dist/)
npm run preview    # 빌드 결과 확인 (PWA·오프라인은 빌드본에서 동작)
```

## 테스트

```bash
npm run -s verify                # 바뀐 파일의 위험도에 맞는 검사만 골라 실행 (기준: docs/HARNESS.md)
npm test                         # Vitest 단위 테스트 (가상 데이터만 사용)
npx playwright install chromium  # 최초 1회 (또는 PW_CHANNEL=msedge 로 설치된 Edge 사용)
npm run check:privacy            # 개인정보 검사(경로·이력·산출물)
PW_EXECUTABLE=/path/to/chrome npm run e2e   # 이미 설치된 Chromium 을 쓸 때
npm run e2e                      # Playwright: 360px 모바일 + 데스크톱, 오프라인, 백업·복원, 가져오기, 접근성(axe)
```

## 배포 (GitHub Pages)

`main` 브랜치에 push 하면 GitHub Actions(`.github/workflows/ci-deploy.yml`)가 다음을 순서대로 실행하고, **모두 통과해야만** `https://oyueo-mm.github.io/TransitLog/` 에 배포합니다.

1. 개인정보 검사(`scripts/check-privacy.mjs`: 개인 데이터 파일이 저장소·이력·산출물에 없는지)
2. 타입 검사 · 린트 · 단위 테스트(Vitest) · 빌드
3. 브라우저 테스트(Playwright: 360px 모바일·데스크톱, PWA 설치 가능성, 오프라인, 백업·복원, 이관)

- 앱은 `base: '/TransitLog/'`, 매니페스트 `start_url`/`scope`/`id` = `/TransitLog/`, 서비스 워커 범위 = `/TransitLog/` 로 빌드됩니다. 다른 경로에 올리려면 `VITE_BASE=/경로/ npm run build`.
- 라우팅은 HashRouter(`#/quick` 등)라 정적 호스팅에서 새로고침해도 404가 나지 않습니다.
- 배포된 실제 주소를 검증하려면: `E2E_BASE_URL=https://oyueo-mm.github.io/TransitLog/ npx playwright test` (테스트는 임시 브라우저에서 돌아 내 기록에 영향을 주지 않습니다).
- **앱을 업데이트해도 저장된 기록은 지워지지 않습니다.** 서비스 워커 캐시와 IndexedDB 는 별개이며, 스키마 변경은 Dexie `version()` 업그레이드로만 처리합니다(`tests/schema-compat.test.ts` 가 v1 데이터 호환을 검사).

## 화면 캡처와 가상 데이터

README 의 그림은 모두 **가상 데이터**입니다. 화면을 바꾸면 다시 만듭니다.

```bash
npm run build && npx vite preview --port 4173   # 다른 터미널에서
npm run screenshots                             # docs/images 갱신
npm run demo-gif                                # README 시연 영상 갱신 (ffmpeg 필요)
npm run --silent demo-data > private/demo.json  # 직접 눌러 볼 가상 기록 한 학년치 (설정·백업 → 복원, 기록이 없는 브라우저에서)
```

## 데이터 보관 방식

IndexedDB(`TransitLog`)에 용도별로 분리해 저장합니다.

| 테이블 | 내용 |
| --- | --- |
| `trips` | 탑승·놓침·관찰 기록 |
| `seatEvents` | 한 번의 탑승 중 좌석 상태 변화 (`tripId` 로 연결) |
| `days` | 날짜별 일지 (집 출발·학교 도착·학교 출발·귀가) |
| `templates` | 직접 저장한 경로 템플릿 |
| `settings` | 마지막 사용값, 마지막 백업 시각 등 |
| `syncMeta`·`syncBase`·`syncConflicts`·`syncSnapshots` | Google Drive 동기화용 이 기기 전용 상태(스키마 v2에서 추가, 백업에 포함되지 않음) |

- 스키마 버전은 Dexie `version()`(현재 v2: 동기화 테이블만 추가, 기존 데이터 변환 없음)과 백업 파일의 `schemaVersion`(1)으로 관리합니다. 더 새로운 버전의 백업은 거부하고, 이전 버전 백업은 읽을 때 현재 형태로 올립니다.
- 브라우저 데이터 삭제·기기 변경으로 기록을 잃지 않도록 **JSON 백업을 정기적으로** 받아 두세요. 복원은 기본이 **병합**(같은 기록은 건너뛰고 기존 데이터를 덮어쓰지 않음)이며, 전체 교체 복원은 현재 데이터를 먼저 자동으로 내려받은 뒤 진행합니다.
- 착석 가능성 예측을 나중에 붙일 수 있도록 `src/domain/features.ts` 에 특징(feature)·라벨(label) 평면 데이터셋 변환을 마련해 두었습니다. 지금은 단순 통계만 제공합니다.

## 새 버전 적용

서비스 워커가 갱신되면 `src/ui/appUpdate.ts` 가 처리합니다. 사용자가 아직 화면을 건드리지 않았으면 바로 새로고침하고, 그 뒤에는 안내 버튼만 띄웁니다. 입력 중에 저절로 새로고침해 적던 기록을 잃지 않게 하기 위한 것이니 자동 새로고침으로 되돌리지 마세요.
