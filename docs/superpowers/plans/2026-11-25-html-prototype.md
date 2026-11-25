# 파일 실행형 HTML 프로토타입 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. 사용자 승인에 따라 이 세션에서 연속 실행한다. 커밋·푸시는 수행하지 않는다.

**Goal:** 35타일 실시간 점령·생산·전투를 index.html 더블클릭으로 플레이 검증한다.
**Architecture:** 브라우저와 Node 양쪽에서 실행할 수 있는 순수 JavaScript 시뮬레이션을 화면과 분리한다. 상대 경로의 일반 script와 CSS만 사용하며 fetch·ES module·CDN·서버 의존성을 두지 않는다. 시뮬레이션은 0.05초 고정 간격으로 계산한다.
**Tech Stack:** HTML, CSS, JavaScript, SVG, Node 내장 node:test (개발 검증에만 사용).
**Spec:** ../../GAME_SPEC.md 및 현재 대화의 2026-11-25 확정 사항.

## Global Constraints
- 실제 개발 폴더 C:\Users\User\Desktop\Q3_햄타디. 앱 등록 경로는 개발 경로가 아니다.
- 전체 폴더 이동 후 index.html 더블클릭으로 오프라인 실행. 별도 설치·빌드 없음.
- 레시피별 문양 공유, 다른 레시피 문양 중복 금지. 시작 유닛만 빈 깃발.
- 설치비는 레시피 1회분, 첫 유닛은 추가 비용 없이 10초 뒤 제공.
- 동시 본진 점령은 시각 차이 0.5초 이내 유저 승리. 화면은 가독성 중심.
- 7×5 엇갈린 사각 타일, 6방향 최단 이동, 10초 수입·생산·점령.
- 코드 주석 영어, 기획·보고 한국어. 외부 아트·엔진·의존성 설치 없음.

## Review Focus
- 생산 완료와 다음 선불 지불이 같은 시점이어도 첫 유닛 비용을 중복 차감하지 않는다.
- 이동 명령으로 중간 타일을 통과하면 점령을 강요하지 않으며 전투 중 후퇴할 수 없다.
- 생산·점령의 일시 중단과 초기화 조건을 구분한다.
- 동시 공격의 사망·초과 피해·탱커 우선 순서가 정확해야 한다.
- 로컬 file URL 실행, 깃발별 선택, Shift 선택, 드래그·우클릭 조작이 동작해야 한다.

### Task 1: 문서 및 시뮬레이션
Files: docs/GAME_SPEC.md, docs/LOCAL_HANDOFF.md, AGENTS.md, docs/patches/2026-11-25-html-prototype.md, js/engine.js, tests/engine.test.cjs.
Interfaces: Game({difficulty, ai, rng}), game.step(seconds), game.command(ids,tileId), game.buildFactory(side,tileId,recipe), game.demolishFactory(side,tileId); exported stats(recipe), neighbors(col,row), recipeKey(recipe).
- [x] 먼저 수치·맵·생산·점령·전투·동시 승패 실패 테스트 작성 및 node --test 실행.
- [x] 시뮬레이션 구현 후 같은 테스트 전부 통과.

### Task 2: AI와 화면
Files: js/ai.js, js/app.js, styles.css, index.html, README.md.
Interfaces: AI.update(game, side); app은 Game 상태를 SVG 타일·개별 깃발과 자원 UI로 표시하고 조작을 Game API에 전달.
- [x] AI의 수입 대응 건설·가까운 점령·3칸 방어를 실제 시뮬레이션으로 확인.
- [x] 타일 선택, 공장 건설/철거, 추천 레시피, 상세/다중 선택, 깃발 체력 채우기, 생산 진행·정지 표시 구현.
- [x] 새 게임의 일반·이지 선택 및 실제 UI 조작을 임시 HTTP에서 확인. 상대 경로와 네트워크 비의존성을 정적 확인.
- [ ] 실제 file URL 실행 확인은 내장 브라우저 URL 정책으로 미수행. 이 한계를 패치노트와 최종 보고에 명시한다.

### Task 3: 통합 검증·인계
- [x] node --test 및 JavaScript 구문 검사.
- [x] 규칙과 코드의 독립 검토, 주요 문제는 재현 테스트 후 수정.
- [x] 실제 브라우저 확인 범위와 미수행을 패치노트에 기록.
- [x] README에 전체 폴더 이동·압축 해제·더블클릭 실행·조작 설명 기록.


## 실행 기록
- Task 1: 문서 반영과 엔진 구현 완료. 최초 27개 실패 확인 후 구현, 27개 통과.
- Task 2: AI와 화면 구현 완료. AI 및 도착 경계 5개 실패 확인 후 32개 통과.
- Task 3: 독립 검토·추가 회귀·브라우저 검증 완료. 경계 회귀 실패 확인 후 전체 42개 통과. 파일 URL 직접 실행만 정책상 확인 불가로 보고.
- 사용자 승인에 따라 이 세션에서 연속 실행했다. 계획 재승인·커밋·푸시·별도 worktree는 수행하지 않았다.
- 전체 검토자가 제시한 중요 문제는 재현 테스트 후 모두 수정했다. 세부 판단과 검증 범위는 HTML 프로토타입 패치노트에 보존했다.
