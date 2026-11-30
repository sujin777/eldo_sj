<div align="center">

<a href="https://github.com/sujin777/eldo_sj">
  <img src="docs/hero-banner.png" alt="eldo_sj by sujin777 — 개인용 AI 브라우저 & 비서" width="100%" />
</a>

<br />
<br />

<p>
  <a href="#설치-방법-및-빠른-시작"><img src="https://img.shields.io/badge/INSTALL-npx_sujin777%2Feldo__sj-D6892A?style=for-the-badge&labelColor=0B0A09" alt="npx sujin777/eldo_sj 설치" /></a>
  <img src="https://img.shields.io/badge/Node.js-20%2B-141210?style=for-the-badge&logo=node.js&logoColor=F4CE86" alt="Node.js 20+" />
  <img src="https://img.shields.io/badge/Zero_npm_deps-MIT-141210?style=for-the-badge&labelColor=0B0A09&color=141210" alt="Zero npm deps MIT" />
</p>

<p>
  <a href="README.md">English</a> &nbsp;·&nbsp;
  <strong>한국어</strong> &nbsp;·&nbsp;
  <a href="https://github.com/sujin777/eldo_sj">sujin777/eldo_sj</a> &nbsp;·&nbsp;
  <a href="https://github.com/sujin777">@sujin777</a>
</p>

<br />

<h3>사람은 단 한 명. 회사는 24시간 완전 자동화.</h3>

<p>
  13명의 오픈소스 AI 직원. 단 하나의 브라우저. <b>열쇠는 대표님 손에.</b><br />
  <sub>Claude Code · Codex · Antigravity · Cursor · Zero npm deps · MIT</sub>
</p>

</div>

<br />

## 설치 방법 및 빠른 시작

> **필수 환경: Node.js 20 이상** — 별도의 `.exe` / `.dmg` 설치 파일을 수동 다운로드할 필요 없이 명령어 한 줄로 ELDO 브라우저 엔진 설치, Windows 브리지/창 표시 패치, AI 에이전트 스킬 동기화까지 자동으로 완료됩니다.

### 1. 한 줄 올인원 설치 (기본: 삭제 후 클린 재설치 · 개인정보 100% 보존)

```bash
npx sujin777/eldo_sj
```

`npx sujin777/eldo_sj setup` 실행 시 **기본으로 기존 프로그램/엔진/확장 캐시를 삭제한 뒤 깔끔하게 재설치**하며, **사용자의 개인정보는 절대 삭제하지 않고 100% 보존**합니다:
- **삭제 후 새로 설치되는 항목**: `engine/`(Chromium 엔진), `bridge-ext/`, `theme-ext/`, `search-ext/`, 런처 스크립트 (`--keep-engine` 옵션으로 엔진 재다운로드 생략 가능)
- **항상 보존되는 개인정보**: `profile/`(로그인 쿠키·즐겨찾기·방문기록), `profiles/`(멀티 계정 프로필), `config.json`, `auth-state.json`, `routines.json`, `~/.connect-ai/assistant/`(`USER.md`, `SOUL.md`, `MEMORY.md`, `calendar.json`, `voice/` 성문 벡터·감사 로그, 대화 기록, 커스텀 플러그인)

1. 코덱 포함 **ELDO Chromium 엔진**(Windows x64/arm64, macOS arm64/x64)을 `~/.connect-ai/browser/engine`에 자동 다운로드 및 설치
2. 전용 격리 프로필(`~/.connect-ai/browser/profile`) 및 개인 AI 비서 워크스페이스(`~/.connect-ai/assistant`) 자동 준비
3. **Windows `ext` 모드 UTF-16LE 브리지 패치**(`CAB_NO_BRIDGE` 오류 해결) 및 **창 표시(`windowsHide: false`) 패치** 자동 적용
4. 감지된 AI 코딩 에이전트(Claude Code, Antigravity, Codex, Cursor, `.agents`)에 `eldo-browser` 스킬 일괄 동기화
5. **바탕화면 바로가기(`ELDO Browser.lnk` / `.command` / `.desktop`)** 및 런처(`~/.connect-ai/browser/Launch-ELDO.cmd`) 자동 생성 후 브라우저 실행 (`--no-shortcut`으로 생략 가능)

### 2. 선택: 전역 CLI 설치 (`eldo` 명령어로 짧게 사용)

```bash
npm install -g github:sujin777/eldo_sj
eldo setup
```

### 3. 브라우저 실행 · 진단 · 종료 명령어

```bash
npx sujin777/eldo_sj setup                          # 브라우저 엔진 설치 · 패치 · 스킬 동기화 · 실행
npx sujin777/eldo_sj start                          # ELDO 브라우저 실행 (ext 모드 · Windows 브리지 수정 적용)
npx sujin777/eldo_sj start "https://youtube.com"    # 특정 URL로 ELDO 브라우저 바로 열기
npx sujin777/eldo_sj stop                           # 실행 중인 ELDO 브라우저 데몬 종료
npx sujin777/eldo_sj doctor                         # 엔진 · 브리지 패치 · 에이전트 · 라이브 연결 상태 종합 진단
npx sujin777/eldo_sj probe --json                   # 자동화 스크립트용 라이브 HTTP /api/health 상태 확인
npx sujin777/eldo_sj patch                          # Windows ext 모드 브리지/창 표시 패치 수동 점검
```

> **Windows 참고**: AI 에이전트 내부의 격리 터미널에서 `start`를 실행해 창이 화면에 나타나지 않을 때는, 사용자 PowerShell에서 직접 `npx sujin777/eldo_sj start`를 실행하거나 자동 생성된 `%USERPROFILE%\.connect-ai\browser\Launch-ELDO.cmd`를 더블클릭하면 ELDO 브라우저 창이 즉시 표시됩니다.

<br />

## 아이도 따라 할 수 있는 ELDO 브라우저 사용법

### ELDO 브라우저가 뭐예요?
크롬(Chrome)처럼 인터넷을 보는 브라우저인데, **나를 도와주는 AI 친구 전용 방(황금색 테두리 창)**이 하나 더 있는 특별한 브라우저예요.

- **내 탭은 안전해요**: AI 친구는 황금색 테두리가 쳐진 자기 창에서만 일하고, 내가 보고 있는 탭은 건드리지 않아요.
- **비밀번호·결제는 나만 할 수 있어요**: 로그인 비밀번호, 문자 인증번호, 결제 버튼은 AI가 절대 누르지 않고 나에게 물어봐요.
- **내 컴퓨터 안에서만 기억해요**: 로그인 정보는 다른 회사 서버로 보내지 않고 내 컴퓨터에만 보관돼요.

### 딱 4단계로 따라 해 보세요!

#### 1단계 · 설치하기 (딱 한 줄!)
컴퓨터에서 **터미널**을 열어요. (Windows에서는 시작 메뉴에서 `PowerShell` 검색해서 열기!)  
아래 글자를 그대로 복사해서 붙여넣고 **엔터(Enter)**를 누르세요.

```bash
npx sujin777/eldo_sj
```

잠깐 기다리면 ELDO 브라우저와 AI 연결 도구가 알아서 설치돼요. (따로 `.exe` 설치 파일을 찾아 누르지 않아도 돼요!)

#### 2단계 · ELDO 브라우저 켜기
터미널에 아래처럼 입력하고 엔터를 누르세요.

```bash
npx sujin777/eldo_sj start
```

> 💡 Windows에서는 탐색기에서 `%USERPROFILE%\.connect-ai\browser\Launch-ELDO.cmd` 파일을 더블클릭해서 바로 켤 수도 있어요!

#### 3단계 · 내가 딱 한 번만 로그인하기
열린 ELDO 브라우저 창에서 **유튜브, 구글, 네이버, 인스타그램** 등 AI가 도와줬으면 하는 사이트에 **평소처럼 직접 로그인**해 두세요.  
한 번만 로그인해 두면 다음부터는 AI 친구가 같은 브라우저에서 바로 일할 수 있어요!

#### 4단계 · 이제 AI에게 말로 부탁하기!
ELDO 브라우저가 켜진 상태에서 AI(Antigravity, Claude Code, Codex, Cursor 등)에게 평소 말하듯 시켜 보세요.

- *"ELDO 브라우저로 이 유튜브 영상에 '안녕하세요!'라고 댓글 달아 줘"*
- *"ELDO 브라우저로 오늘 할 일 정리해서 초안 써 줘"*
- *"이 사이트 내용을 요약해서 정리해 줘"*

그러면 화면에 **황금색 테두리 창("AI 작업 중")**이 뜨고 AI가 클릭·글쓰기를 척척 해 줘요. 일이 끝나면 AI가 자기가 열었던 탭만 깔끔하게 닫고 끝나요!

### 자주 쓰는 명령어 한눈에 보기

| 이럴 때 쓰세요 | 입력할 명령어 |
| :--- | :--- |
| 처음 설치할 때 (브라우저 + AI 연결 한 번에) | `npx sujin777/eldo_sj` |
| ELDO 브라우저 켜기 | `npx sujin777/eldo_sj start` |
| 원하는 주소로 ELDO 브라우저 바로 열기 | `npx sujin777/eldo_sj start "https://www.youtube.com"` |
| 유튜브·네이버·구글 로그인 페이지 바로 열기 | `npx sujin777/eldo_sj login youtube` |
| 지금 어떤 사이트에 로그인됐는지 확인하기 | `npx sujin777/eldo_sj auth status` |
| 크롬 즐겨찾기(북마크) 모두 ELDO로 가져오기 | `npx sujin777/eldo_sj import bookmarks --browser chrome --all-profiles` |
| 내 PC에 설치된 브라우저·북마크 목록 보기 | `npx sujin777/eldo_sj import list` |
| 회사/개인 계정 프로필 따로 만들기·바꾸기 | `npx sujin777/eldo_sj profile create work` · `profile use work` |
| 스마트폰 원격 제어 & 음성·일정 대시보드 켜기 | `npx sujin777/eldo_sj mobile --port 8765 --https` |
| 회사·외부(LTE/5G) 원격 접속 (Tailscale 개인 HTTPS VPN) | `npx sujin777/eldo_sj mobile --tailscale` · `remote setup` |
| 본인 목소리 인증(SpeechBrain) 설치·상태 확인 | `npx sujin777/eldo_sj voice setup` · `voice status` |
| 일정 추가·조회 · Google 캘린더 양방향 동기화 | `npx sujin777/eldo_sj calendar list` · `calendar sync` |
| 21종 실전 수익화 플랫폼 자동화 벤치마크 실행 | `npx sujin777/eldo_sj benchmark` |
| ELDO 브라우저 끄기 | `npx sujin777/eldo_sj stop` |
| 잘 설치됐는지 건강 검진하기 | `npx sujin777/eldo_sj doctor` |
| AI 직원들 목록 구경하기 | `npx sujin777/eldo_sj list` |

### 혹시 잘 안 될 때? (자주 묻는 질문)

- **Q. 실행했는데 브라우저 창이 안 보여요!**  
  AI 채팅창 안의 터미널에서 켰을 때 창이 숨겨질 수 있어요. 직접 **PowerShell**을 열어 `npx sujin777/eldo_sj start`를 입력하거나 `%USERPROFILE%\.connect-ai\browser\Launch-ELDO.cmd`를 더블클릭해 보세요.
- **Q. AI가 중간에 멈추고 로그인해 달라고 해요!**  
  안전하게 지키려고 멈춘 거예요. 열린 ELDO 창에서 직접 로그인한 뒤 AI에게 **"로그인 완료!"**라고 말하면 이어서 일해요.
- **Q. 제대로 연결됐는지 어떻게 알아요?**  
  `npx sujin777/eldo_sj doctor`를 입력했을 때 `Browser Engine`, `ELDO Browser (bridge=true)`에 초록 체크(`✓`)가 뜨면 완벽하게 준비된 거예요!

<br />

## 확장형 개인 AI 비서 & 스마트폰 원격 활용 (nanobot 아키텍처 기반)

[`HKUDS/nanobot`](https://github.com/HKUDS/nanobot)의 경량·확장형 설계를 반영해 **내 PC 안에서 24시간 일하는 개인 AI 비서**와 **스마트폰 원격 제어(Mobile PWA)**를 기본 내장했습니다.

### 1. 개인 AI 비서 워크스페이스 (`~/.connect-ai/assistant/`, 재설치 시 보존)
- **`SOUL.md`**: 비서의 성격과 행동 원칙
- **`USER.md`**: 내 호칭·언어·선호 스타일
- **`MEMORY.md`**: 장기 기억 (대화로 `"기억해: ..."`라고 말하면 자동 누적)
- **`HEARTBEAT.md` / `schedules.json`**: 주기적 점검 체크리스트 및 예약 작업
- **`sessions/*.jsonl`**: 토픽별 대화 기록
- **`plugins/*.mjs`**: `.mjs` 파일 하나만 넣으면 자동으로 새 도구가 추가되는 **드롭인 확장 플러그인**

```bash
# 개인 AI 비서 초기화 및 대화 (API 키 없이도 offline 로컬 도구 모드로 바로 작동!)
npx sujin777/eldo_sj assistant init
npx sujin777/eldo_sj assistant chat "브라우저 상태 확인해 줘"
npx sujin777/eldo_sj assistant chat "북마크에서 유튜브 찾아줘"
npx sujin777/eldo_sj assistant memory add "매일 아침 9시 유튜브 댓글 확인"
npx sujin777/eldo_sj assistant plugins

# 자유 대화(LLM) 연결 — Ollama(무료 로컬) · OpenAI · OpenRouter 자유 교체
npx sujin777/eldo_sj assistant config --provider ollama --model llama3.2 --base-url http://127.0.0.1:11434/v1
```

#### 나만의 확장 플러그인 만들기 (10줄)
`~/.connect-ai/assistant/plugins/my-tool.mjs` 파일을 만들면 별도 설정 없이 즉시 인식됩니다:
```js
export default {
  name: "today_brief",
  description: "오늘 날짜와 메모를 반환합니다.",
  async run({ name = "대표님" } = {}) {
    return { greeting: `안녕하세요 ${name}, 오늘도 화이팅!`, date: new Date().toISOString() };
  },
};
```

### 2. 스마트폰에서 ELDO 브라우저 & AI 비서 사용하기 (Mobile PWA · HTTPS 지원)
```bash
# 스마트폰 원격 서버 + SpeechBrain 고속 검증 서버 통합 시작 (Wi-Fi 마이크용 --https / 외부 접속용 --tailscale)
npx sujin777/eldo_sj mobile --port 8765 --https
npx sujin777/eldo_sj mobile --tailscale          # 회사·카페·LTE/5G에서 집 PC 원격 제어 (Tailscale 개인 HTTPS)
npx sujin777/eldo_sj remote setup                # Tailscale 자동 설치 · `eldo remote status`로 연결 상태 확인
# PC에서 ego-lite로 바로 열려면 프로젝트 폴더의 Run.bat (또는 Run.bat --https / Run.bat --tailscale) 실행!
```
1. 터미널에 출력된 **`Phone (Wi-Fi)` 주소**를 스마트폰 브라우저(Safari / Chrome)에서 엽니다. (`--https` 사용 시 자체 서명 인증서 경고를 1회 수락하면 Wi-Fi 마이크 녹음과 PWA 설치가 모두 활성화됩니다.)
2. 화면에 표시된 **6자리 PIN**으로 안전하게 페어링합니다 (무단 기기 접근 차단).
3. iPhone Safari / Android Chrome의 **'홈 화면에 추가'**를 누르면 스마트폰 앱처럼 쓸 수 있습니다!
   - **💬 AI 비서**: 스마트폰에서 토픽별 채팅 · 빠른 음성 지시(`🎙️`) · 기억 저장 · 플러그인 실행
   - **🎙️ 음성·일정**: 본인 목소리 등록·인증(`SpeechBrain ECAPA-TDNN`) · 1회용 동적 챌린지 · 일정 추가/삭제 · Google 캘린더 동기화
   - **🌐 브라우저**: PC ELDO에서 URL 열기(데스크톱/모바일 화면 선택), 가져온 크롬 북마크 검색·원터치 열기, Google 이메일·로그인 상태 확인, 멀티 프로필 전환
   - **🧠 기억·설정**: 장기 기억(`MEMORY.md`) 조회·저장, LLM 공급자 설정, 확장 플러그인 목록
   - **✅ 승인**: 로그인·2FA·결제 승인 요청을 스마트폰에서 원터치 승인/거절
4. PC에서도 모바일 전용 화면(인스타그램·쓰레드·모바일 네이버 등)으로 열고 싶을 때:
   ```bash
   npx sujin777/eldo_sj start "https://m.youtube.com" --mobile
   ```

### 3. 서비스 로그인 · Google 이메일 표시 · 멀티 계정 프로필 · 크롬 즐겨찾기 가져오기
```bash
# 1단계: 서비스별 로그인 상태 확인 · 로그인된 Google 이메일 표시 & 원클릭 로그인 열기 (비밀번호는 직접 입력)
npx sujin777/eldo_sj auth status
npx sujin777/eldo_sj google --refresh   # 로그인된 Google 이메일 및 계정·월렛·비밀번호 관리자 정상 링크 표시
npx sujin777/eldo_sj login youtube
npx sujin777/eldo_sj login naver

# 2단계: 회사/개인 멀티 계정 프로필 분리
npx sujin777/eldo_sj profile create work --desc "회사 계정"
npx sujin777/eldo_sj profile use work
npx sujin777/eldo_sj profile list

# 크롬(또는 Edge/Brave)의 모든 즐겨찾기를 ELDO로 안전하게 가져오기 (기존 북마크 자동 백업 + 중복 제거)
npx sujin777/eldo_sj import list
npx sujin777/eldo_sj import bookmarks --browser chrome --all-profiles

# 21종 실전 수익화 자동화 플랫폼 벤치마크 직접 실행
npx sujin777/eldo_sj benchmark --dry-run
npx sujin777/eldo_sj benchmark
```

<br />

### 4. 본인 목소리 인증 (SpeechBrain ECAPA-TDNN) · 음성 지시 · 일정 관리

ELDO 브라우저 및 스마트폰 Mobile PWA(`🎙️ 음성·일정` 탭, 툴바 팝업 **「🎙️ 본인 음성 지시 · 일정 관리」**)에 **본인 목소리만 통과하는 3단계 화자 인증(Speaker Verification) 파이프라인**을 기본 내장했습니다.

1. **사전 등록 (Enrollment)**: 브라우저에서 `AudioWorklet` + 에너지 기반 **VAD 무음 제거**로 16kHz 모노 `.wav` 음성을 5~10초 녹음 → **`SpeechBrain (ECAPA-TDNN, speechbrain/spkrec-ecapa-voxceleb)`** 모델이 192차원 성문 임베딩 벡터를 추출해 로컬(`~/.connect-ai/assistant/voice/`)에 안전하게 저장합니다.
2. **1차 관문 (본인 화자 검증)**: 음성 지시 시 전송된 `.wav`의 코사인 유사도(기본 `0.35`, 조절 가능)를 계산해 **기준 미만(타인 목소리)이면 HTTP 403으로 즉시 차단**하고 `audit.jsonl`에 기록합니다.
3. **2차 관문 (리플레이 공격 방어 + Gemini 오디오 직접 입력 + 일정·브라우저 실행)**:
   - 호출어(`엘도`, `eldo`, `오늘` 또는 오늘 날짜) 및 선택형 **1회용 2자리 동적 숫자 챌린지**(한국어 발음 인식 포함)로 녹음 파일 우회(Replay Attack)를 방지합니다.
   - 통과된 `.wav`를 별도 STT 없이 **Gemini API(`gemini-2.5-flash`)에 직접 전달**해 일정 추가·조회·삭제 및 ELDO 브라우저·AI 비서 지시를 한 번에 실행합니다. (`GEMINI_API_KEY`가 없어도 로컬 한국어 일정 파서로 즉시 동작)
   - 등록된 일정은 `~/.connect-ai/assistant/calendar.json`에 보존되며, **Google Calendar API v3 양방향 OAuth 동기화(`eldo calendar connect` · `sync`)**, **1클릭 Google 캘린더 등록 링크**, **`.ics` 내보내기**를 지원합니다.

```bash
# 1) SpeechBrain (ECAPA-TDNN) 독립 venv(~/.connect-ai/voice-venv) 설치 및 모델 워밍업
npx sujin777/eldo_sj voice setup
npx sujin777/eldo_sj voice status

# 2) HTTPS 스마트폰 PWA + SpeechBrain 고속 검증 서버 통합 자동 실행 (Wi-Fi 마이크 녹음 지원!)
npx sujin777/eldo_sj mobile --port 8765 --https   # https://<내PC-IP>:8765/#voice

# 3) Google 캘린더 양방향 OAuth 연결 & 동기화 (선택)
npx sujin777/eldo_sj calendar connect
npx sujin777/eldo_sj calendar sync

# 4) 터미널에서 일정 직접 관리
npx sujin777/eldo_sj calendar add "팀 미팅" --date 2026-11-30 --time 15:00
npx sujin777/eldo_sj calendar list
npx sujin777/eldo_sj calendar delete "팀 미팅"
```

### 5. 영상 재생 속도 호버 조절 오버레이 (내장 브라우저 확장)

YouTube, Shorts, 넷플릭스, 네이버 TV, 인강, X, Instagram 등 **모든 HTML5 `<video>` 웹사이트**에서 별도 확장 설치 없이 바로 동작합니다 (`assets/google-fix-ext/video-speed.js`):

- **자동 숨김 호버 UX**: 평소에는 완전히 숨겨져(`opacity: 0`) 영상 시청을 방해하지 않으며, **영상 오른쪽 상단에 마우스를 올릴 때만** 나타나고 마우스가 벗어나면 즉시 사라집니다.
- **세밀한 배속 조절**: `−` / `+` 버튼은 **`0.05x` 단위(`0.05x ~ 4.0x`)**로 조절되며, 중앙 배속 배지 클릭 시 `1.0x`로 즉시 초기화됩니다.
- **원클릭 프리셋 & 단축키**: `0.5x` · `1x` · `1.25x` · `1.5x` · `2x` · `3x` 원클릭 버튼, 전체화면 모드 지원, 키보드 단축키(`[`: `-0.05x`, `]`: `+0.05x`, `\`: `1.0x` 초기화).

<br />

## 21종 실전 수익화 자동화 플랫폼 실측 테스트 결과 (`2026-11-29`)

Windows 11 + `eldo_sj` v1.3.0 (`ext` 모드 · `bridge: true`, 봇 차단/CAPTCHA 우회 없이 정직하게 실행) 기준 실측 결과입니다.  
**요약: `20 / 21 통과` · `1건 보안 확인 감지(우회 금지)` · `0건 오류`**

| # | 분류 | 플랫폼 | 결과 | 응답(ms) | 실측 비고 |
| :--- | :--- | :--- | :--- | ---: | :--- |
| 1 | 이커머스·소싱 | **쿠팡 (Coupang)** | ✅ 통과 | 7306 | 정상 수집 (`쿠팡!`, 홈 워밍업 + 인코딩 URL + DOM 안정화, 256자 · 링크 3개) |
| 2 | 이커머스·소싱 | **Amazon US 베스트셀러** | ✅ 통과 | 4017 | 정상 수집 (`Amazon.com Best Sellers`, 8,221자 · 링크 366개) |
| 3 | 이커머스·소싱 | **네이버 데이터랩 쇼핑인사이트** | ✅ 통과 | 3756 | 정상 수집 (1,287자 · 링크 272개) |
| 4 | 이커머스·소싱 | **Google Trends KR** | ✅ 통과 | 4555 | 정상 수집 (1,882자 · 링크 11개) |
| 5 | 크리에이터·SNS·블로그 | **YouTube Studio** | ✅ 통과 | 3634 | 로그인 세션 정상 접근 (링크 13개) |
| 6 | 크리에이터·SNS·블로그 | **유튜브 키워드 벤치마킹** | ✅ 통과 | 6399 | 정상 수집 (1,986자 · 링크 84개) |
| 7 | 크리에이터·SNS·블로그 | **유튜브 댓글 실시간 모니터링** | ✅ 통과 | 4379 | 정상 접근 + 댓글 작성 실증 완료 |
| 8 | 크리에이터·SNS·블로그 | **X (트위터)** | ✅ 통과 | 5776 | 정상 접근 (244자 · 링크 17개) |
| 9 | 크리에이터·SNS·블로그 | **네이버 블로그** | ✅ 통과 | 3629 | 정상 수집 (89,034자 · 링크 236개) |
| 10 | 크리에이터·SNS·블로그 | **Threads (쓰레드)** | ✅ 통과 | 5506 | 정상 접근 (843자 · 링크 29개, 쓰기는 1회 로그인 필요) |
| 11 | 크리에이터·SNS·블로그 | **Instagram (인스타그램)** | ✅ 통과 | 4344 | 정상 접근 (715자 · 링크 18개, 쓰기는 1회 로그인 필요) |
| 12 | 크리에이터·SNS·블로그 | **Reddit (레딧)** | ✅ 통과 | 3192 | 정상 수집 (238자 · 링크 6개) |
| 13 | 프리랜서·B2B·정부지원·해외 | **크몽 (Kmong)** | ✅ 통과 | 3696 | 정상 수집 (5,402자 · 링크 134개) |
| 14 | 프리랜서·B2B·정부지원·해외 | **위시켓 (Wishket)** | ✅ 통과 | 5686 | 정상 수집 (3,705자 · 링크 64개) |
| 15 | 프리랜서·B2B·정부지원·해외 | **기업마당 (Bizinfo)** | ✅ 통과 | 3228 | 정상 수집 (2,128자 · 링크 86개) |
| 16 | 프리랜서·B2B·정부지원·해외 | **K-Startup (창업지원포털)** | ✅ 통과 | 5999 | 정상 수집 (6,147자 · 링크 185개) |
| 17 | 프리랜서·B2B·정부지원·해외 | **Gumroad (해외 디지털 상품)** | ✅ 통과 | 4510 | 정상 수집 (3,903자 · 링크 101개) |
| 18 | 프리랜서·B2B·정부지원·해외 | **Product Hunt** | 🛡️ 보안 확인 | 3540 | 봇 확인 페이지 감지 (원칙상 우회하지 않고 중단) |
| 19 | 프리랜서·B2B·정부지원·해외 | **Google Docs** | ✅ 통과 | 8750 | 로그인 세션 정상 접근 (1,594자 · 링크 7개) |
| 20 | 프리랜서·B2B·정부지원·해외 | **국세청 홈택스** | ✅ 통과 | 5390 | 정상 접근 (간편인증/공동인증서는 사람 핸드오프) |
| 21 | 프리랜서·B2B·정부지원·해외 | **Obsidian 마크다운 클리핑** | ✅ 통과 | 3246 | 정상 수집 (2,338자 · 링크 47개) |

<details>
<summary><b>전체 변경 이력 (Changelog · v1.2.0 → v1.3.0)</b></summary>

<br />

- **자동화 특화 SDK & CLI 고도화**: `EldoError` 구조화 에러 코드, 라이브 HTTP `/api/health` 점검(`probeEldo` · `eldo probe`), 클라이언트 정책 가드레일(`readOnly` · `blockedPaths`), 지수 백오프 재시도, HITL 대기 헬퍼(`waitForReady` · `waitForApproval`), CRLF 대응 `Last-Event-ID` SSE 자동 재연결, 전체 TypeScript `.d.ts` 선언 및 멀티 OS GitHub Actions CI 추가
- **올인원 브라우저 자동 설치 · 클린 재설치 · Windows 버그 전량 패치**:
  - 별도 `.exe`/`.dmg` 수동 설치 없이 `npx sujin777/eldo_sj`로 ELDO Chromium 엔진 자동 설치
  - 설치 시 기존 엔진/확장 캐시만 **삭제 후 클린 재설치**(Windows `EPERM` 파일 잠금 자동 해소)하며 **개인정보(`profile`, `profiles`, 쿠키, 즐겨찾기, `assistant/` 기억) 100% 보존**
  - **Windows `ext` 모드 UTF-16LE 확장 ID 패치**(`CAB_NO_BRIDGE` 완전 해결, `bridge: true` 실증) 및 창 표시(`windowsHide: false`) 패치
  - 설치 시 **바탕화면 바로가기(`ELDO Browser.lnk` / `.command` / `.desktop`, OneDrive 바탕화면 자동 인식)** 생성
- **Google 서비스 차단 수정 & 로그인 이메일 표시 + 팝업·영상 속도 조절 고도화**:
  - `ungoogled-chromium`의 `9oo91e.qjz9zk` 차단 링크를 실제 `google.com`(`myaccount`, `wallet`, `passwords`)으로 자동 리다이렉트하는 MV3 확장(`assets/google-fix-ext`) 내장
  - 로그인된 Google 이메일 자동 감지 및 표시(`eldo google`, `eldo auth status`, 브라우저 툴바 팝업, 모바일 UI) + 툴바 팝업에 **샴페인 골드 리빙 오라** 및 **「대시보드 ↗」** 원클릭 버튼 추가
  - **영상 재생 속도 호버 조절 오버레이 (`video-speed.js`)**: YouTube 등 모든 HTML5 `<video>` 재생 시 영상 **우측 상단에 마우스를 올릴 때만 나타나고 마우스가 벗어나면 자동 숨김**되는 Shadow DOM 속도 조절 바(`−`/`+` **`0.05x` 단위 · `0.05x~4.0x`**, `1.0x` 초기화, `0.5x~3.0x` 프리셋, 전체화면 대응, 단축키 `[` `]` `\`) 내장
- **1·2단계 인증 · 멀티 프로필 · 크롬 즐겨찾기 전체 가져오기**:
  - 11개 주요 서비스 인증 레지스트리(`registry/services.json`), `eldo login`, `eldo auth status`
  - 멀티 계정 격리 프로필(`eldo profile create/use/list/delete`)
  - Chrome · Edge · Brave · Ego Lite 북마크 자동 탐색 및 중복 제거·자동 백업 가져오기(`eldo import bookmarks`)
- **`HKUDS/nanobot` 기반 확장형 개인 AI 비서 & 스마트폰 Mobile PWA**:
  - 개인 워크스페이스(`SOUL.md` · `USER.md` · `MEMORY.md` · `HEARTBEAT.md` · `sessions/*.jsonl` · `plugins/*.mjs` 드롭인 확장) + Ollama/OpenAI/OpenRouter/Offline 모드 지원
  - Wi-Fi 6자리 PIN 보안 페어링 **스마트폰 Mobile PWA**(`eldo mobile` · `Run.bat`) 및 PC 모바일 뷰포트 모드(`eldo start --mobile`)
- **원천 저장소(`sujin777/eldo` `e4a1385`) 동기화 & 21종 벤치마크 러너 추가**:
  - `three` AI 직원 누락 `install` 인자 반영, Windows Node 26 `DEP0190` 경고 제거, `eldo benchmark` 21종 자동화 테스트 러너 추가
- **본인 목소리 보안 인증 (`SpeechBrain ECAPA-TDNN`) · Gemini 오디오 · 일정 관리 & P0~P2 고도화**:
  - **P0 (스마트폰 HTTPS & 독립 venv 통합 기동)**: `sdk/eldo-tls.mjs` 로컬 SAN 자체 서명 HTTPS 인증서 자동 생성(`eldo mobile --https`로 Wi-Fi 스마트폰 마이크·PWA 허용), `~/.connect-ai/voice-venv` 독립 Python 가상환경 설치(`eldo voice setup`), `eldo mobile` 실행 시 SpeechBrain FastAPI 서버 자동 기동·종료 통합
  - **P1 (Google 캘린더 양방향 동기화 · AudioWorklet + VAD · 1회용 동적 챌린지)**: `sdk/eldo-gcal.mjs` Google Calendar API v3 OAuth 2.0 양방향 동기화(`eldo calendar connect` / `sync`), `assets/mobile-ui/pcm-worklet.js` AudioWorklet 녹음기 + 클라이언트/서버 에너지 기반 VAD 무음 제거, 1회용 2자리 동적 숫자 챌린지(한국어 발음 인식 포함) 리플레이 방어
  - **P2 (모듈화 & 벤치마크 DOM 안정화)**: Mobile PWA 프론트엔드를 `assets/mobile-ui/`로 분리(상단 원클릭 **「🤖 비서 호출 · 📅 일정 확인·수정 · 🎙️ 음성 지시」** 퀵바 + 일정 인라인 **`✏️ 수정` / `📋 등록·수정 확인`** + 확장 팝업 원클릭 호출 버튼 추가), CLI `voice`/`calendar` 명령을 `bin/commands/voice-calendar.mjs`로 모듈화, `sdk/eldo-benchmark.mjs`에 홈 워밍업·리다이렉트 내성·DOM 안정화 대기 적용으로 쿠팡·Amazon US 포함 **20/21 통과** 달성
- **ELDO · 작업지시 & `Open Space` (2x2 사각 바둑판 새 스페이스 생성 · PC 음성인식) 통합**:
  - `ELDO · 작업실` 옆 브라우저 툴바에 전용 골드 마이크 아이콘(`ELDO · 작업지시`)과 **2x2 사각 바둑판(`⊞`) 아이콘(`ELDO · Open Space`)**을 나란히 배치 (`Alt+Shift+C` 작업지시 / `Alt+Shift+N` 새 스페이스)
  - **`ELDO · Open Space` (`assets/open-space-ext`)**: Ego Lite 상단의 사각 바둑판(`⊞`) 버튼처럼 클릭 시 팝업 없이 즉시 **`N Spaces` 전체 그리드 화면(`spaces-grid.html` · 실시간 창 썸네일 미리보기 + `+` 새 스페이스 카드 + 이름 변경/닫기)**이 열림(`Alt+Shift+O` / `Alt+Shift+N`)
  - ELDO(ungoogled-chromium)에서도 100% 작동하는 **PC 마이크 16kHz WAV → Gemini 오디오 직접 음성인식**(`POST /api/voice/pc-command`) 및 선택형 SpeechBrain 본인 목소리 인증 통합, 자동화 테스트 **23종(`npm test`)** 전량 통과
- **회사·외부(LTE/5G) 안전 원격 접속 (`Tailscale` 개인 HTTPS VPN 통합)**:
  - `sdk/eldo-tunnel.mjs`, `bin/commands/remote.mjs` 추가: `eldo remote setup/status/login/connect/off` 및 `eldo mobile --tailscale` 한 줄로 집 PC를 회사·외부 스마트폰에서 정식 HTTPS(`https://<pc>.ts.net`)로 원격 제어 (`Run.bat --tailscale` 지원)

</details>

<p align="center">
  <img src="docs/cli-preview.png" alt="ELDO CLI — 13명의 오픈소스 AI 직원" width="100%" />
</p>

<br />

## 01 · Connect. &nbsp;&nbsp; 02 · Autopilot. &nbsp;&nbsp; 03 · Hold the Keys.

| | |
| :--- | :--- |
| **골드 전용 작업 공간** | AI 직원은 별도 황금 프레임 창에서만 일합니다. 사람 탭은 절대 건드리지 않습니다. |
| **비밀번호·결제 원천 차단** | 인증·2FA·결제 순간엔 자동으로 멈춰 대표님께 제어권을 넘깁니다. |
| **내 PC 전용 세션** | 쿠키와 로그인 정보는 외부 서버로 나가지 않고 내 컴퓨터(`127.0.0.1`) 안에서만 유지됩니다. |

<br />

## 13 Open-Source Agents · One Browser

### 브라우저 연동 실무 AI 직원 (6) — `Works with ELDO`

| ID | AI 직원 | 역할 |
| :--- | :--- | :--- |
| `developer` | [**AI Developer**](https://github.com/wonseokjung/connect-ai-developer) | 결제(토스·스트라이프 등) · DB · GitHub · 라이브 배포 |
| `accountant` | [**Tax & Hometax**](https://github.com/wonseokjung/connect-ai-accountant) | 홈택스 · 카드 · 영수증 자동 수집 |
| `marketer` | [**24/7 Marketer**](https://github.com/wonseokjung/connect-ai-marketer) | 유튜브 스튜디오 · X · 쓰레드 · 인스타 8인 마케팅 팀 |
| `writer` | [**Autonomous Writer**](https://github.com/wonseokjung/connect-ai-writer) | 트렌드 · 팩트체크 · 내 말투 초안 자동 저장 |
| `analyst` | [**Biz Analyst**](https://github.com/wonseokjung/reversebusiness) | URL 하나로 사업 구조 해부 및 내 버전 기획 |
| `image` | [**AI Image**](https://github.com/wonseokjung/connect-ai-image) | 로컬 ComfyUI + FLUX · 브라우저 이미지 스튜디오 |

> **Autonomous HQ (`hq`)를 찾으시나요?**  
> 구 `hq` 본사 에이전트는 비공개 전환 후 독립 데스크톱 앱 **[OPCT (https://opct.ai)](https://opct.ai)** 로 별도 출시되었습니다 (macOS · Windows 무료 설치). 위 13명의 오픈소스 AI 직원은 그대로 MIT 오픈소스로 무료 설치하실 수 있습니다.

### 크리에이티브 & 스튜디오 (7)

| ID | AI 직원 | 역할 |
| :--- | :--- | :--- |
| `slides` | [**Slide Deck**](https://github.com/wonseokjung/connect-ai-slides-web) | 3D 모션 웹 슬라이드 & 실제 파워포인트(`.pptx`) |
| `three` | [**3D Web**](https://github.com/wonseokjung/connect-ai-three) | Three.js 인터랙티브 3D 웹 & 영상 생성 |
| `motion` | [**Motion Graphics**](https://github.com/wonseokjung/connect-ai-motion) | 촬영 없이 83종 씬으로 16:9 · 9:16 모션 영상 |
| `video-motion` | [**Video Motion**](https://github.com/wonseokjung/connect-ai-video-motion) | 얼굴·손을 피해 빈 공간에만 80종 그래픽 배치 |
| `xr` | [**WebXR**](https://github.com/wonseokjung/connect-ai-xr) | Meta Quest 패스스루 AR · VR 쇼룸 |
| `product-photo` | [**Product Photo**](https://github.com/wonseokjung/connect-ai-product-photo) | 폰 사진 → 원본 라벨 유지 스튜디오 상품컷 |
| `localizer` | [**Localizer**](https://github.com/wonseokjung/connect-ai-localizer) | 영어 · 일본어 · 스페인어 네이티브 현지화 |

<br />

<details>
<summary><b>팀 채용 명령어 &amp; 실전 프롬프트</b></summary>

<br />

```bash
# 1인 기업 핵심 팀 채용 미리보기 (기본 dry-run)
npx sujin777/eldo_sj hire --team solo-founder --dry-run

# Claude Code · Antigravity · Codex · Cursor에 바로 채용
npx sujin777/eldo_sj hire --team solo-founder --yes
npx sujin777/eldo_sj hire --team browser-crew --yes
npx sujin777/eldo_sj hire --all --yes

# 출근한 AI 직원의 검증된 프롬프트 · 업데이트 · 제거 · 라이브 점검
npx sujin777/eldo_sj prompts --ready
npx sujin777/eldo_sj info marketer
npx sujin777/eldo_sj update --dry-run
npx sujin777/eldo_sj remove marketer --dry-run
npx sujin777/eldo_sj doctor
npx sujin777/eldo_sj probe --json
```

</details>

<details>
<summary><b>아키텍처 &amp; 함께 공개된 도구</b></summary>

<br />

<p align="center">
  <img src="docs/ecosystem-diagram.svg" alt="ELDO 아키텍처" width="100%" />
</p>

- [**connect-ai**](https://github.com/wonseokjung/connect-ai) — Ollama 기반 로컬 오프라인 AI 코딩 에이전트
- [**blender-mcp-vibecoding**](https://github.com/wonseokjung/blender-mcp-vibecoding) — 블렌더 MCP 3D 바이브코딩

</details>

<br />

<div align="center">
  <sub><b>eldo_sj</b> · Maintained by <a href="https://github.com/sujin777">@sujin777</a> (<a href="https://github.com/sujin777/eldo_sj">sujin777/eldo_sj</a>) · Based on ELDO by <a href="https://www.youtube.com/@CONNECT-AI-LAB">CONNECT AI LAB</a> · <a href="CONTRIBUTING.md">기여하기</a> · <a href="LICENSE">MIT</a></sub>
</div>
