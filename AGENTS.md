# V11 stock development

Read docs/data-policy.md before changing collection, financial validation, rendering or writing.
Keep account data, provider responses, screenshots and job artifacts in ignored workspaces/ or .runtime/.
자료 준비 → 캡처 → 원고 → 검토 → `post:export` → 사용자가 편집기에서 직접 붙여 넣어 발행.

네이버 로그인·편집기 조작·공개 발행은 하지 않는다. Chrome CDP 9223과 Playwright는 자료 캡처에만 사용한다. 내보내기는 원고 및 이미지 승인을 확인한 뒤 로컬 파일만 만든다.
Do not substitute fixtures for live financial evidence. Missing evidence, permission, identity, dates or required legacy concept image provenance must stop with needs_user.
Run pnpm test, pnpm typecheck and pnpm build. Record live checks separately from offline tests.

New jobs use stock_sources_five_v1: five original-ratio source_screenshot assets. Keep financial verification separate from capture. Require current capture, image and manuscript reviews. Missing imageLayout means legacy_cards; preserve saved fingerprints.
Capture standards:
- Domestic stocks (LG유플러스 표준, 2026-10-24~): 1) 공홈 소개/비전, 2) FnGuide WiseReport v2(`navercomp.wisereport.co.kr/v2/company/c1010001.aspx?cmp_cd={티커}`, 새 페이지) 기업개요·시세표·주요주주 풀 카드 — `#pArea` 요소 boundingBox 기준 상단부터 최대 680px, 3) 네이버페이 증권 1년 일봉 인터랙티브 차트(차트 컨테이너 boundingBox 동적 추출), 4) 공홈 주요 사업/제품 포트폴리오, 5) 같은 v2 페이지 Financial Summary 연간·분기 재무제표 — `#finSummary` 상단~`#cTB00 + div` 하단 요소 박스(최대 620px). 고정 좌표 clip·v3(theme) URL·`#cTB25` 스크롤 금지; 2·5번은 `requiredRegionLabels`(2: 시세 및 주주현황·주요주주 / 5: Financial Summary·연간·분기) 필수, '투자의견 컨센서스'·'추정실적 컨센서스'가 캡처 영역 텍스트에 있으면 거부(capture-hints `forbiddenRegionLabels`·`extent`, capture:init 기본값).
- US stocks (네이버페이 증권 모바일 표준): 1) 공홈 소개/비전, 2) 네이버페이 증권 모바일 시세·대금·시총·52주범위 그리드 풀 카드(680x680 등 넉넉하게), 3) 네이버페이 증권 모바일 '일봉' 선택 일봉 캔들 및 거래량 차트(주의: 상단 고정/플로팅 헤더 약 100px에 탭바와 캔들 윗부분이 가려지지 않도록 window.scrollTo({ top: docTop - 110 }) 스크롤 후 5분봉/일봉 탭바부터 캔들, 거래량, 차트자세히보기까지 680x340~360 카드를 상하 여백과 함께 온전히 캡처), 4) 공홈 정규 제품 포트폴리오, 5) 네이버페이 증권 모바일 주요재무 연간/분기 실적표('원화로 환산' 체크, 680x720).
캡처 원칙: 1) 2, 3, 5번 등 금융 데이터 이미지는 영역을 타이트하게 자르지 말고 무조건 크게 넉넉하게 캡처할 것! 사용자가 발행 전 에디터에서 수동으로 자를 수 있으므로, 이미지가 작거나 윗부분/아랫부분이 잘리는 것보다 상하 여백과 탭 바를 충분히 포함하여 큼직하게 전체 카드가 다 나오는 것이 최우선. 특히 모바일 차트는 상단 플로팅 헤더 오버랩을 반드시 회피할 것! 2) 모든 캡처 이미지 오른쪽 끝에 브라우저 세로 스크롤바(페이지 조정 바)가 절대 찍히지 않도록 캡처 전 CSS(`::-webkit-scrollbar { display: none !important; } html, body { scrollbar-width: none !important; }`)를 주입하고 우측 끝 스크롤바 트랙(15~16px)이 클립 영역에 들어가지 않도록 완벽히 제거할 것!
Captions must never include the word '촬영'; use natural date or '기준' notation instead (e.g. '2026.10.13 기준' or '2026.10.13').
Article length standard (2026-10-24~): New jobs (asOfDate >= 2026-10-24) require article length strictly between 1,200 and 1,500 characters including spaces (공백 포함 1,200~1,500자, 순수 글자 수 약 1,000~1,200자); legacy jobs remain 800~1,000 characters.
Paragraph formatting: 1) '자료 출처' 문구 시작 전 앞 단락에서 한 줄 줄바꿈(빈 줄) 추가, 2) 해시태그 시작 전 앞 단락에서 한 줄 줄바꿈(빈 줄) 추가.
Titles must follow docs/high-ctr-title-rules.md: core search keyword + 1 single standout verified metric/catalyst + curiosity trigger. Never cram multiple metrics (e.g. 매출·영업익·PER·PBR) into one title. For US stocks, always include both the Korean company name and ticker in parentheses (e.g. '어플라이드 머티어리얼즈(AMAT)'). For price swings, prefer intuitive drop/gain metrics (e.g. '고점 대비 반토막', '3배 급등') over raw price range spans.
Title candidates: produce exactly 5, each in a DIFFERENT frame (label the frame of each candidate when reporting): 1) 사건 도입형 (e.g. '실적 발표 다음 날, OO에 무슨 일이'), 2) 숫자 대비형 (e.g. '매출 11조인데 주가는 반토막, OO'), 3) 독자 관점형 (e.g. 'OO 들고 있다면 볼 숫자 3가지'), 4) 회의적 질문형 (e.g. 'OO 주가, 다시 오를 수 있을까?'), 5) 기타 1개 (실적 역설형·밸류에이션형 등 위 4개와 겹치지 않는 틀).
Title endings: the same ending (last comma-separated phrase, e.g. '지금이 바닥일까?', '지금 들어가도 될까?') may appear at most once among the 5 candidates. Compare recent local manuscripts and exported articles. Every number in every candidate must map to a verified fact. Leave playful memes/metaphors for user manual customization. Validation: new jobs (asOfDate >= 2026-10-24) require five_titles_required and no title_ending_repeated; legacy jobs may keep 7 candidates.
도입 문장, 소제목 문구, 마무리 문장, 제목 틀을 글마다 바꾼다. 회사 소개 → 시세와 규모 → 차트와 거래량 → 주요 사업 → 실적과 전망의 다섯 구역과 이미지 순서는 유지하고 종목별로 검증된 사실에 맞춰 소제목을 새로 쓴다.

제목 후보는 `title_candidates.txt`와 `post.txt`의 별도 `[제목 후보]` 구역에만 둔다. 본문은 태그에서 끝난다. 본문에 작업 메모, 후보, 선택 표시, 프레임을 넣지 않는다. 사진 설명은 `checklist.md`에만 기록한다.

최근 10개 글의 도입, 소제목, 마무리, 출처 바로 앞 문장과 제목 끝맺음을 검사한다. 질문형 제목이 7개 이상이면 경고한다. `config/repetition-rules.json`에 있는 상투적 도입·소제목과 금지 표현을 본문에 쓰지 않는다.
