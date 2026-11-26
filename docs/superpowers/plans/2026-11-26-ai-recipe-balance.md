# AI 배합·이동 밸런스 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** AI15상한·2종 배합·탱커1/3초과·빵3개이동보너스·아군타일보너스삭제를 구현하고 GitHub에 올린다.
**Architecture:** 공통 생산 배합 검증과 API상한, AI의 제한 배합 생성, UI0입력/2종가용, 공통stats·이동시간을 수정한다.
**Tech Stack:** 로컬HTML/JS/CSS, Node 내장검증, 기존Git원격.
**Spec:** ../specs/2026-11-26-ai-recipe-balance-design.md

## Global Constraints
실제Desktop폴더 사용. 기존모드 유지. 사용자수치와 추가답변 적용. 사용자 명시 요청으로 이번 변경 커밋·푸시 허용.

## Review Focus
- AI 풍부/비대칭/2종/1종 자원에서15이하·2종을 지키고 상한 초과 API요청은 무차감.
- 0보유한 재료와 직접0입력·버튼으로1종만 남겼을 때 생산 검증 및 상한 보존.
- 정확히1/3은일반, 초과는탱커. 빵2→3·5→6 및 최종4경계.
- 아군/중립/적 이동 시간이 같고 깃발·턴제 경로가 실제스탯에 맞음.
- 원격 기본브랜치·새복제·전체테스트·로컬의존성 일치.

### Task 1: 규칙/AI
- [x] tests/ai-recipe-balance.test.cjs 신규실패와 기존밸런스 기대값을 확인한다.
- [x] engine생산검증·cap·stats·moveDuration 및 ai제한분할 구현 후 회귀통과.
### Task 2: 생산창/안내
- [x] 0입력·두종보유·한종거부·도움말 테스트 RED→GREEN.
- [x] 순수controls·app·HTML·현행기획/README/AGENTS/패치노트 갱신.
### Task 3: 검토/배포
- [x] 독립검토·구문·전체회귀·모드별대전·브라우저 검증.
- [x] 기존기본브랜치 일반푸시·새클론 테스트와 최신기능 확인·결과기록.

## 실행 기록
코드/화면/문서 반영 완료. 최종153개 테스트 통과. 독립 검토 중요 결함 없음 및27,783배합 조합 검산.12회 대전 승패 종료. 크레딧 중단 후 같은 승인 절차로 브라우저 생산/분류/속도 확인을 마쳤다. 구현 커밋 b4b693643517d7c67e662ace9dcf6a5a21e3d0ed를 기존 원격 기본브랜치에 업로드했다. 새 복제본에서도153개 테스트·최신규칙 스모크·상대경로 CSS/JS6개 확인을 통과했다.
