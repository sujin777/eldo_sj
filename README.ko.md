<div align="center">

<a href="https://eldobrowser.com">
  <img src="docs/hero-banner.png" alt="ELDO — One Human. A Full Company. On Autopilot." width="100%" />
</a>

<br />
<br />

<p>
  <a href="#설치-방법-및-빠른-시작"><img src="https://img.shields.io/badge/INSTALL-npx_sujin777%2Feldo-D6892A?style=for-the-badge&labelColor=0B0A09" alt="npx sujin777/eldo 설치" /></a>
  <img src="https://img.shields.io/badge/Node.js-20%2B-141210?style=for-the-badge&logo=node.js&logoColor=F4CE86" alt="Node.js 20+" />
  <img src="https://img.shields.io/badge/Zero_npm_deps-MIT-141210?style=for-the-badge&labelColor=0B0A09&color=141210" alt="Zero npm deps MIT" />
</p>

<p>
  <a href="README.md">English</a> &nbsp;·&nbsp;
  <strong>한국어</strong> &nbsp;·&nbsp;
  <a href="https://github.com/sujin777/eldo">GitHub</a> &nbsp;·&nbsp;
  <a href="https://eldobrowser.com">eldobrowser.com</a>
</p>

<br />

<h3>사람은 단 한 명. 회사는 24시간 완전 자동화.</h3>

<p>
  14명의 자율 AI 직원. 단 하나의 브라우저. <b>열쇠는 대표님 손에.</b><br />
  <sub>Claude Code · Codex · Antigravity · Cursor · Zero npm deps · MIT</sub>
</p>

</div>

<br />

## 설치 방법 및 빠른 시작

> **필수 환경: Node.js 20 이상** — 별도의 `.exe` / `.dmg` 설치 파일을 수동 다운로드할 필요 없이 명령어 한 줄로 ELDO 브라우저 엔진 설치, Windows 브리지/창 표시 패치, AI 에이전트 스킬 동기화까지 자동으로 완료됩니다.

### 1. 한 줄 올인원 설치

```bash
npx sujin777/eldo
```

ELDO 브라우저 엔진이 없는 환경에서 처음 실행하면 자동으로 `setup`이 수행됩니다:
1. 코덱 포함 **ELDO Chromium 엔진**(Windows x64/arm64, macOS arm64/x64)을 `~/.connect-ai/browser/engine`에 자동 다운로드 및 설치
2. 전용 격리 프로필(`~/.connect-ai/browser/profile`) 및 기본 설정 파일 자동 생성
3. **Windows `ext` 모드 UTF-16LE 브리지 패치**(`CAB_NO_BRIDGE` 오류 해결) 및 **창 표시(`windowsHide: false`) 패치** 자동 적용
4. 감지된 AI 코딩 에이전트(Claude Code, Antigravity, Codex, Cursor, `.agents`)에 `eldo-browser` 스킬 일괄 동기화
5. 바탕화면/터미널 원클릭 실행 런처(`~/.connect-ai/browser/Launch-ELDO.cmd` / `launch-eldo.sh`) 자동 생성 및 브라우저 실행

### 2. 선택: 전역 CLI 설치 (`eldo` 명령어로 짧게 사용)

```bash
npm install -g github:sujin777/eldo
eldo setup
```

### 3. 브라우저 실행 · 진단 · 종료 명령어

```bash
npx sujin777/eldo setup                          # 브라우저 엔진 설치 · 패치 · 스킬 동기화 · 실행
npx sujin777/eldo start                          # ELDO 브라우저 실행 (ext 모드 · Windows 브리지 수정 적용)
npx sujin777/eldo start "https://youtube.com"    # 특정 URL로 ELDO 브라우저 바로 열기
npx sujin777/eldo stop                           # 실행 중인 ELDO 브라우저 데몬 종료
npx sujin777/eldo doctor                         # 엔진 · 브리지 패치 · 에이전트 · 라이브 연결 상태 종합 진단
npx sujin777/eldo probe --json                   # 자동화 스크립트용 라이브 HTTP /api/health 상태 확인
npx sujin777/eldo patch                          # Windows ext 모드 브리지/창 표시 패치 수동 점검
```

> **Windows 참고**: AI 에이전트 내부의 격리 터미널에서 `start`를 실행해 창이 화면에 나타나지 않을 때는, 사용자 PowerShell에서 직접 `npx sujin777/eldo start`를 실행하거나 자동 생성된 `%USERPROFILE%\.connect-ai\browser\Launch-ELDO.cmd`를 더블클릭하면 ELDO 브라우저 창이 즉시 표시됩니다.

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
npx sujin777/eldo
```

잠깐 기다리면 ELDO 브라우저와 AI 연결 도구가 알아서 설치돼요. (따로 `.exe` 설치 파일을 찾아 누르지 않아도 돼요!)

#### 2단계 · ELDO 브라우저 켜기
터미널에 아래처럼 입력하고 엔터를 누르세요.

```bash
npx sujin777/eldo start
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
| 처음 설치할 때 (브라우저 + AI 연결 한 번에) | `npx sujin777/eldo` |
| ELDO 브라우저 켜기 | `npx sujin777/eldo start` |
| 원하는 주소로 ELDO 브라우저 바로 열기 | `npx sujin777/eldo start "https://www.youtube.com"` |
| ELDO 브라우저 끄기 | `npx sujin777/eldo stop` |
| 잘 설치됐는지 건강 검진하기 | `npx sujin777/eldo doctor` |
| AI 직원들 목록 구경하기 | `npx sujin777/eldo list` |

### 혹시 잘 안 될 때? (자주 묻는 질문)

- **Q. 실행했는데 브라우저 창이 안 보여요!**  
  AI 채팅창 안의 터미널에서 켰을 때 창이 숨겨질 수 있어요. 직접 **PowerShell**을 열어 `npx sujin777/eldo start`를 입력하거나 `%USERPROFILE%\.connect-ai\browser\Launch-ELDO.cmd`를 더블클릭해 보세요.
- **Q. AI가 중간에 멈추고 로그인해 달라고 해요!**  
  안전하게 지키려고 멈춘 거예요. 열린 ELDO 창에서 직접 로그인한 뒤 AI에게 **"로그인 완료!"**라고 말하면 이어서 일해요.
- **Q. 제대로 연결됐는지 어떻게 알아요?**  
  `npx sujin777/eldo doctor`를 입력했을 때 `Browser Engine`, `ELDO Browser (bridge=true)`에 초록 체크(`✓`)가 뜨면 완벽하게 준비된 거예요!

<p align="center">
  <img src="docs/cli-preview.png" alt="ELDO CLI — 14명의 오픈소스 AI 직원" width="100%" />
</p>

<br />

## 01 · Connect. &nbsp;&nbsp; 02 · Autopilot. &nbsp;&nbsp; 03 · Hold the Keys.

| | |
| :--- | :--- |
| **골드 전용 작업 공간** | AI 직원은 별도 황금 프레임 창에서만 일합니다. 사람 탭은 절대 건드리지 않습니다. |
| **비밀번호·결제 원천 차단** | 인증·2FA·결제 순간엔 자동으로 멈춰 대표님께 제어권을 넘깁니다. |
| **내 PC 전용 세션** | 쿠키와 로그인 정보는 외부 서버로 나가지 않고 내 컴퓨터(`127.0.0.1`) 안에서만 유지됩니다. |

<br />

## 14 Agents · One Browser

### 실무 & 본사 (7) — `Works with ELDO`

| ID | AI 직원 | 역할 |
| :--- | :--- | :--- |
| `hq` | [**Autonomous HQ**](https://github.com/wonseokjung/connect-ai-autonomous-company) | AI 직원 · 오토메이션 · ELDO 통합 본사 OS |
| `developer` | [**AI Developer**](https://github.com/wonseokjung/connect-ai-developer) | 결제(토스·스트라이프 등) · DB · GitHub · 라이브 배포 |
| `accountant` | [**Tax & Hometax**](https://github.com/wonseokjung/connect-ai-accountant) | 홈택스 · 카드 · 영수증 자동 수집 |
| `marketer` | [**24/7 Marketer**](https://github.com/wonseokjung/connect-ai-marketer) | 유튜브 스튜디오 · X · 쓰레드 · 인스타 8인 마케팅 팀 |
| `writer` | [**Autonomous Writer**](https://github.com/wonseokjung/connect-ai-writer) | 트렌드 · 팩트체크 · 내 말투 초안 자동 저장 |
| `analyst` | [**Biz Analyst**](https://github.com/wonseokjung/reversebusiness) | URL 하나로 사업 구조 해부 및 내 버전 기획 |
| `image` | [**AI Image**](https://github.com/wonseokjung/connect-ai-image) | 로컬 ComfyUI + FLUX · 브라우저 이미지 스튜디오 |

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
npx sujin777/eldo hire --team solo-founder --dry-run

# Claude Code · Antigravity · Codex · Cursor에 바로 채용
npx sujin777/eldo hire --team solo-founder --yes
npx sujin777/eldo hire --team browser-crew --yes
npx sujin777/eldo hire --all --yes

# 출근한 AI 직원의 검증된 프롬프트 · 업데이트 · 제거 · 라이브 점검
npx sujin777/eldo prompts --ready
npx sujin777/eldo info marketer
npx sujin777/eldo update --dry-run
npx sujin777/eldo remove marketer --dry-run
npx sujin777/eldo doctor
npx sujin777/eldo probe --json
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
  <sub><b>ELDO</b> · Crafted by <a href="https://www.youtube.com/@CONNECT-AI-LAB">CONNECT AI LAB</a> &amp; <a href="https://www.aicitybuilders.com">AI City Builders</a> · <a href="CONTRIBUTING.md">기여하기</a> · <a href="LICENSE">MIT</a></sub>
</div>
