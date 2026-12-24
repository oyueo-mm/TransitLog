<p align="center">
  <a href="https://oyueo-mm.github.io/TransitLog/"><img src="docs/images/hero.png" alt="TransitLog. 오늘은 앉아서 갔을까, 서서 갔을까? 버튼 한 번으로 남기는 통학 일지"></a>
</p>

<p align="center">
  <a href="https://oyueo-mm.github.io/TransitLog/"><img src="docs/images/btn-open.png" height="44" alt="앱 열기"></a>
  <a href="https://oyueo-mm.github.io/TransitLog/?demo#/stats?view=flow"><img src="docs/images/btn-demo.png" height="44" alt="예시 기록으로 둘러보기"></a>
  <a href="docs/GUIDE.md"><img src="docs/images/btn-guide.png" height="44" alt="사용 안내"></a>
</p>

<p align="center">
  <a href="https://github.com/oyueo-mm/TransitLog/actions/workflows/ci-deploy.yml"><img src="https://github.com/oyueo-mm/TransitLog/actions/workflows/ci-deploy.yml/badge.svg?branch=main" alt="검사와 배포 상태"></a>
</p>

매일 지하철과 버스로 대학교를 다니며 Samsung Notes에 적던 기록을 더 빠르게 남기려고 만든 앱입니다. 탈 때 버튼을 한 번 누르면, 쌓인 기록이 **어느 칸에서 잘 앉았는지, 어느 역에서 자리가 났는지, 길 위에서 보낸 시간이 얼마인지** 알려 줍니다.

로그인도 서버도 없습니다. 설치하지 않아도 [예시 기록](https://oyueo-mm.github.io/TransitLog/?demo#/stats?view=flow)으로 먼저 둘러볼 수 있고, 홈 화면에 추가하면 지하철에서 연결이 끊겨도 기록할 수 있습니다.

## 20초 시연

<p align="center">
  <a href="https://oyueo-mm.github.io/TransitLog/?demo"><img src="docs/images/demo.gif" width="820" alt="시연 영상: 서서 바로 탑승을 누르고, 6분 뒤 앉았다를 누르고, 하차를 기록한 다음 통계의 흐름과 통학 결산을 본다"></a>
</p>

## 한눈에 보기

| 🚇 바로 탑승 | 🔔 하차 알림 | 🌊 통학의 흐름 | 🎓 통학 결산 |
| :---: | :---: | :---: | :---: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/quick-dark.png"><img src="docs/images/quick.png" width="200" alt="추천 경로 카드에서 서서 바로 탑승, 앉아서 바로 탑승 버튼을 누르는 빠른 기록 화면"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/ride-dark.png"><img src="docs/images/ride.png" width="200" alt="하차 예상 시각이 지나 몇 시에 내렸는지 한 번에 답하는 탑승 중 화면"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/flow-dark.png"><img src="docs/images/flow.png" width="200" alt="어느 역에서 어느 역으로 이어졌는지 띠로 보여 주는 통계의 흐름 화면"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/recap-dark.png"><img src="docs/images/recap.png" width="200" alt="총 탑승 시간과 서서 간 시간을 요약한 통학 결산 화면"></picture> |
| 탈 경로가 먼저 뜨고<br>한 번 누르면 기록 | 내릴 때를 예상해<br>깜빡하지 않게 | 하루·길·좌석이<br>흘러가는 모양 | 학기 동안 길에서<br>보낸 시간 |

<p align="center"><sub>화면 속 노선과 역은 모두 지어낸 이름이고, 기록도 가상 데이터입니다.</sub></p>

## 통학길에 이렇게 씁니다

| | 순간 | 누르는 것 | 남는 것 |
| :---: | --- | --- | --- |
| 1 | 열차에 탈 때 | `서서 바로 탑승` 또는 `앉아서 바로 탑승` | 노선, 역, 탑승 시각 |
| 2 | 자리가 났을 때 | `앉았다` | 앉은 시각과 서서 간 시간 |
| 3 | 내릴 때 | `하차` | 하차 시각, 다음에 갈아탈 경로 추천 |

**하차를 깜빡하지 않게** 타는 동안 알림창에 `탑승 중`이 남고, 평소 걸린 시간이 되면 진동으로 알립니다. 그래도 놓쳤다면 예상 시각으로 한 번에 마치거나 "모름"으로 끝낼 수 있습니다. 휴대폰이 앱을 멈춰 둔 동안에는 진동이 늦을 수 있습니다([자세히](docs/GUIDE.md#하차-알림)).

통계의 흐름 그림과 달력, 하루 타임라인으로 돌아보고, 노선·역·칸·시각·좌석 상태를 조합해 검색할 수도 있습니다. 통학 결산은 이미지로 저장됩니다.

## 시작하기

1. [앱](https://oyueo-mm.github.io/TransitLog/)을 열고 처음 뜨는 안내에서 **설치**를 누릅니다. iPhone은 공유 버튼 → **홈 화면에 추가**입니다. 안내를 닫았다면 `설정·백업 → 앱으로 설치`에서 할 수 있습니다.
2. **빠른 기록**에서 노선과 역을 고르고 좌석 상태를 누른 뒤 `지금 탑승`을 누릅니다.
3. 같은 경로를 두 번 이상 타면 다음부터는 `바로 탑승` 카드가 나옵니다.

Samsung Notes에 적어 둔 기록은 `설정·백업 → PDF 가져오기`로 옮길 수 있습니다. 변환 결과를 원문과 비교해 승인한 것만 저장합니다.

> [!IMPORTANT]
> **기록은 지금 쓰는 브라우저 안에만 저장됩니다.** 브라우저 데이터를 지우거나 기기를 바꾸면 백업 없이는 되살릴 수 없습니다. `설정·백업 → JSON 백업 파일 저장`을 가끔 눌러 주세요. 7일 넘게 백업하지 않으면 앱이 알려 줍니다.

여러 기기의 기록을 합치는 Google Drive 동기화도 있습니다. 배포할 때 OAuth 클라이언트 ID를 [설정](docs/DRIVE-SYNC.md)해야 켜집니다.

## 모르는 것은 모른다고 적습니다

- 기록하지 않은 값은 비워 둡니다. 좌석 정보가 없는 탑승을 "서서 감"으로 세지 않습니다.
- 추천 경로는 버튼을 눌러야 기록되고, 좌석 상태와 혼잡도는 절대 대신 채우지 않습니다.
- 모든 비율에 `(60/145)`처럼 표본 수를 함께 보여 줍니다.

지표의 정확한 정의는 [데이터 원칙과 착석 지표](docs/DATA.md)에 있습니다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [화면별 사용 안내](docs/GUIDE.md) | 입력 항목, 타임라인, 검색, 결산, 알려진 한계 |
| [데이터 원칙과 착석 지표](docs/DATA.md) | 미기록 처리, 비율의 분모 |
| [노트 가져오기](docs/IMPORT.md) | 분석 방식, 개인 단어 제외, 개인 기록 취급 |
| [Google Drive 동기화](docs/DRIVE-SYNC.md) | 병합 규칙, 한계, 배포자 설정 |
| [개발·배포](docs/DEVELOPMENT.md) | 테스트, 배포, 데이터 보관 방식 |

## 개발

React, TypeScript, Vite, Dexie(IndexedDB)로 만든 PWA입니다. Node.js 24에서 검사합니다.

```bash
npm install
npm run dev     # http://localhost:5173/TransitLog/
npm test        # 단위 테스트
npm run e2e     # 브라우저 테스트 (처음 한 번: npx playwright install chromium)
```

<details>
<summary>폴더 구조</summary>

```
src/domain/   시간·좌석·통계·추천·결산 계산 (화면과 분리된 순수 함수)
src/db/       IndexedDB 스키마, 저장, 백업·복원
src/sync/     Google Drive 동기화와 3-way 병합
src/import/   Samsung Notes PDF 분석
src/pages/    화면            src/ui/   공통 컴포넌트
```

</details>

`main`에 올리면 개인정보 검사와 모든 테스트를 통과한 뒤 GitHub Pages에 배포됩니다. 이 저장소는 공개이므로 **실제 기록, 백업 파일, 노트 PDF는 커밋하지 마세요.**
