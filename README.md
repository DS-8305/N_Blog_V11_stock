# N_Blog_V11_stock

자료 준비 → 캡처 → 원고 → 검토 → `post:export` → 사용자가 편집기에서 직접 붙여 넣어 발행하는 흐름입니다. 원본 자료 5장의 순서는 **회사 소개 → 기업현황 → 주가 화면 → 사업분야 → 실적 자료**입니다.

금융 제공자는 검토한 파일을 가져오는 `reviewed_file` 어댑터입니다. 티커만으로 시세를 자동 인증하지 않습니다. 캡처와 금융 검증을 따로 준비한 뒤 원고에서 연결합니다. 사용 허용 근거·종목·기준일·가격 기준이 부족하면 `needs_user`로 중단합니다.

## 설치

Windows 11, Node >=22.12, pnpm 11, Chrome을 사용합니다.

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm typecheck
pnpm build
node dist/cli.js help
```

제한된 Windows 실행 환경에서 임시 폴더의 파일 교체가 막히면 `TEMP`와 `TMP`를 쓰기 가능한 `.runtime/test-temp`로 지정한 뒤 테스트하세요. legacy 카드 모드는 OS 맑은 고딕 또는 `NBLOG_FONT_FILE`/`NBLOG_FONT_FAMILY`가 필요합니다.

## 작업과 캡처 설정

```powershell
$stockJobResult = node dist/cli.js job:init --ticker 009150 --market KRX:KOSPI --issuer-name 삼성전기 | ConvertFrom-Json
$stockJobPath = $stockJobResult.jobPath
node dist/cli.js capture:inspect --job $stockJobPath
```

`workspaces/`의 작업 폴더에 `request.json`, `state.json`, `capture-hints.json`, `source-hints.json`, `provider-data.template.json`을 만듭니다. 기본 `conditions.imageLayout`은 `stock_sources_five_v1`이고 새 작업의 `editorialStyle`은 `reader_focused_v2`입니다. 작성일 또는 검토한 직전 거래일의 금융 자료, 차트·거래량 조사와 사업의 매출·이익 기여 가능성을 준비합니다.

`capture-hints.json`의 5개 source를 실제 UI 확인 결과로 채웁니다. 초기 템플릿은 승인된 자료가 아닙니다.

| 설정 | 기록할 내용 |
|---|---|
| url / hostname / verificationUrl | HTTPS 자료 주소, 허용 호스트, 회사·코드·거래소를 확인할 주소 |
| identitySelector / requiredIdentityLabels | verificationUrl에서 읽는 식별 영역과 회사명·정확한 ticker·거래소 문구 |
| selector / requiredRegionLabels | 실제 캡처 영역 하나와 반드시 보이는 문구 |
| frame | 필요한 경우 부모 iframe selector와 실제 자료 호스트 |
| selection | 기간/탭 버튼 selector와 문구; 클릭 뒤 활성 상태를 검사 |
| sourceDateText / unitText / marketScope | 실제 표시된 날짜·단위·시장 범위; 미표시는 null |
| priceBasis / selectedPeriod | 실제 화면의 가격 기준·기간 표기 그대로(예: 원주가, 1년) |
| financialMapping | 화면 원문과 검토한 금융 근거의 통화·시장·가격 정의·차트 기간 연결 |
| permission / licenseNote | 사용 허용 상태 approved, 구체적인 허용 근거와 출처 이용 조건 |

회사 페이지는 `company`, 국내 네이버페이 화면은 `naverpay` 프로필을 사용합니다. 별도의 verificationUrl을 지정하면 그 페이지에서 종목 식별을 확인하고, 캡처할 회사 페이지에서도 회사명을 확인합니다. 네이버페이는 `stock.naver.com/domestic/stock/<ticker>/...`, 프레임은 검토한 `navercomp.wisereport.co.kr` 호스트와 정확한 `cmp_cd`를 검사합니다. 회사명이 같아도 코드가 다른 우선주를 허용하지 않습니다. 해외 종목은 검토한 다른 자료의 `company` 프로필을 사용하세요.

회사 소개·사업분야·실적 자료의 미표시 날짜를 촬영일로 대신 인증하지 않습니다. 가격·기업현황은 날짜, 단위, 시장 범위가 금융 사실과 일치해야 합니다. KRX와 KRX+NXT는 다르게 취급합니다. '수정주가' 문구만으로 조정 정의를 추정하지 않습니다. 가격 정의가 화면 문구와 다르면 financialMapping.priceBasis에 실제 제공자의 definition과 quote에 연결된 evidenceId를 기록합니다. 근거 ID와 정의가 검증된 quote와 일치해야 합니다. 1년 차트의 극값으로 52주 원천 값을 대신하지 않습니다.

화면의 `억원`은 원화 단위로 읽되 원문을 보존합니다. `1년` 차트는 `financialMapping.period.kind=one_year`로 검토하며, 독립된 52주 수치의 날짜를 차트 날짜로 바꾸지 않습니다. 명시적 기간은 `{kind:'explicit',from:'YYYY-MM-DD',to:'YYYY-MM-DD'}`로 기록하고 실제 표시 기간과 대조합니다. 가격 화면 설정 예시는 아래와 같습니다. placeholder는 실제 검토한 제공자 정의와 근거 ID로 채우세요.

```json
"priceBasis": "원주가",
"selectedPeriod": "1년",
"financialMapping": {
  "currency": "KRW",
  "marketScope": "KRX",
  "priceBasis": {"definition": "<제공자의 실제 가격 정의>", "evidenceId": "<quote 근거 ID>"},
  "period": {"kind": "one_year"}
}
```

```powershell
node dist/cli.js capture:inspect --job $stockJobPath
node dist/cli.js capture:approve --job $stockJobPath --fingerprint <basisFingerprint> --reviewer <검토자명>
```

## Chrome과 캡처

자료 사이트를 캡처할 때만 전용 프로필로 Chrome을 시작합니다. CLI는 실행 중인 Chrome에 연결하며 로그인 보안을 우회하지 않습니다. `--profile`에는 실제 해당 세션의 전용 프로필 절대경로를 지정합니다. 기본 CDP는 **http://127.0.0.1:9223**이며 `--cdp`로 바꿀 수 있습니다.

```powershell
& 'C:\Program Files\Google\Chrome\Application\chrome.exe' --remote-debugging-port=9223 --user-data-dir=C:\BlogChromeProfile
node dist/cli.js capture:run --job $stockJobPath --profile C:\BlogChromeProfile
node dist/cli.js capture:check --job $stockJobPath
```

회사명·코드·시장·호스트·탭 선택·필요 문구·로딩·가림·잘림·PNG 해시를 검사합니다. 부모 프레임이 로딩 중이면 자식 DOM이 읽혀도 중단합니다. 실패한 재캡처는 이전 결과를 재사용하지 않습니다. 캡처 완료는 금융 사실 준비 완료와 별개입니다.

## 금융 사실과 원고 준비

[제공자 계약](docs/provider-contract.md)에 따라 실제 `provider-data.json`과 근거 파일, 사용 허용 근거를 준비합니다. 템플릿의 null을 단순히 verified로 바꾸지 말고 실제 출처·날짜·수치와 대조하세요.

```powershell
node dist/cli.js source:inspect --job $stockJobPath
node dist/cli.js source:approve --job $stockJobPath --fingerprint <financialBasisFingerprint> --reviewer <검토자명>
node dist/cli.js collect:run --job $stockJobPath
node dist/cli.js collect:check --job $stockJobPath
node dist/cli.js post:prepare --job $stockJobPath
```

새 모드의 `collect:run`은 금융 facts와 영수증만 준비해 브라우저가 필요 없습니다. `post:prepare`는 facts와 캡처를 대조해 `assets.json`과 `post.json`을 만들고 이미지 검토 필요(종료코드 3)를 반환합니다. source 모드에서 `render:run`을 실행하면 새 명령을 안내합니다.

PNG 5장과 캡션을 실제로 보고 이미지 fingerprint로 승인합니다. 이후 원고도 읽고 별도로 승인합니다.

```powershell
node dist/cli.js assets:approve --job $stockJobPath --fingerprint <reviewFingerprint> --reviewer <검토자명>
node dist/cli.js post:review-basis --job $stockJobPath
node dist/cli.js post:approve --job $stockJobPath --fingerprint <postBasisFingerprint> --reviewer <검토자명>
node dist/cli.js draft:check --job $stockJobPath
```

새 작업은 검증된 숫자 후킹의 제목 후보 5개, 회사 소개 세 줄, 소제목 5개, 사진 설명 5개, 태그 10개를 만듭니다. 주요 수치 → 차트·거래량 → 구체적인 사업 → 근거 있는 긍정 전망을 작성합니다. 이전 작업은 태그 5개와 기존 원고 규칙을 유지합니다. 본문·소제목·캡션·출처와 줄바꿈 포함 기본 1,200–1,500자(공백 포함, 2026-10-24~ 신규 기준 / 이전 800–1,000자)를 검사하며 제목/태그는 제외합니다. `job:init --length-min <정수> --length-max <정수>`로 지정할 수 있습니다. 원천 사실은 자르지 않고 분량 초과를 보고합니다. `post.json`을 편집하면 다시 검토·승인해야 합니다. [원고 검토 가이드](docs/editorial-guide.md)를 참고하세요.

## 로컬 내보내기와 수동 발행

```powershell
node dist/cli.js post:export --job $stockJobPath
# 다른 위치로 저장할 때
node dist/cli.js post:export --job $stockJobPath --out 'D:\내 원고'
```

기본 출력은 현재 폴더 기준 `workspaces/<선정 제목>/`입니다. `--out`에는 제목 폴더를 만들 **상위 폴더**를 지정하세요. Windows 금지 문자와 제어 문자는 공백으로 바꾸고 연속 공백과 끝의 점을 정리해 최대 120자로 만듭니다. 빈 이름이거나 예약어이면 작업 ID를 씁니다. 같은 이름의 폴더가 이미 있으면 중단하므로 수정본은 다른 상위 폴더를 지정하세요. 별도 출력 위치는 Git 밖이나 Git에서 제외된 경로를 권합니다.

| 파일 | 사용하는 방법 |
| --- | --- |
| `post.txt` | `[제목]` 아래 한 줄을 제목칸에 넣고, `[본문]` 다음부터 `[제목 후보]` 직전의 태그까지만 본문에 붙여 넣습니다. |
| `image_01.png` 등 | `[image_01.png]` 같은 표시를 해당 파일로 교체하세요. 순서는 원고를 따릅니다. 파일 내용으로 PNG·JPEG·WebP를 구분하고 원본 바이트를 보존합니다. |
| `title_candidates.txt` | 제목 후보를 비교합니다. 원고 끝의 `[제목 후보]`와 `[이미지 출처 URL]`은 확인용입니다. |
| `checklist.md` | 중복 검사와 이미지 위치·사진 설명·출처를 확인하고 필요한 설명만 사진 설명칸에 옮깁니다. |

소제목의 `>` 표시는 인용구 스타일로 바꾸세요. 최종 확인과 발행은 사용자가 직접 합니다. 프로그램은 네이버 블로그에 로그인하거나 글쓰기 화면을 열지 않습니다.

명령은 원고와 이미지 검증을 다시 수행합니다. 오류가 있으면 출력 파일을 만들지 않습니다. 성공 JSON의 `status`는 `exported`이며 `exportDir`, `textFile`, `title`, `imageCount`, `reviewed`, `repetition`을 확인할 수 있습니다. 기존 작업 기록도 계속 읽습니다.

### 반복 검사

[설정 파일](config/repetition-rules.json)은 빌드 후에도 수정할 수 있습니다. 현재 `workspaces/`, 작업 폴더의 상위 폴더, 지정한 출력 상위 폴더의 각 하위 폴더에서 `post.json`과 내보낸 `post.txt`를 읽습니다. 파일 수정 시각순으로 동일한 글을 한 번만 세고, 현재 작업과 그 작업의 이전 출력본은 제외합니다. 글이 10개 미만이면 있는 만큼 비교합니다.

공백과 문장부호를 제거한 뒤 두 문장의 편집 거리를 긴 문장 길이로 나눠 1에서 뺀 값을 사용합니다. 기본값은 `similarity: 0.88`입니다. 최근 10개 글과 도입 첫 문장, 각 소제목, 마무리 문장 중 하나라도 기준 이상으로 비슷하면 새로 써야 합니다. 출처 바로 앞 문장도 비교합니다. 마지막 쉼표 뒤의 제목 끝맺음이 겹치거나 설정한 금지 문구가 본문·소제목에 있으면 중단합니다. 최근 질문형 제목이 7개 이상이면 다른 형식을 권합니다.

경고는 출력 JSON과 점검표에서 확인하세요. 원고를 바꾸면 검토를 다시 진행합니다.

`node dist/cli.js job:status --job $stockJobPath`로 상태를 확인합니다. 과거에 이미 입력을 시작한 작업을 다시 수집할 때는 새 작업을 만드세요.

## 기존 작업 호환과 검증 범위

`imageLayout` 없는 기존 작업은 `legacy_cards`입니다. 기존 이미지 역할·승인·입력 fingerprint를 유지합니다. 새 작업에서도 `job:init --image-layout legacy_cards`로 공식 화면 1장·숫자 카드 3장·AI 콘셉트 1장 방식을 선택할 수 있습니다. 이 방식은 기존 `source:approve → collect:run --profile ... → render:run → assets:approve → draft:check → post:export` 흐름과 콘셉트 provenance를 사용합니다.

기존 카드 모드에는 별도의 원고 승인 기록이 없으므로 내보내기 결과는 `reviewed: false`입니다. 직접 원고를 검수하세요.

인증정보, 금융 원천 자료, 실제 캡처와 작업 산출물은 Git 제외 `workspaces/` 또는 `.runtime/`에 보관하세요.

종료코드는 0 성공, 2 검수/실행 실패, 3 자료·설정·검토 필요입니다. 오프라인 테스트와 실제 사이트 캡처 검사는 구분합니다. 실제 사용권·금융 자료·브라우저 연결이 없는 예시 캡처를 승인 자산으로 쓰지 않습니다. [검증 기록](docs/validation/live-checks.md).
