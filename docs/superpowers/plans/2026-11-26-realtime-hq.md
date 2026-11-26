# 실시간 본진 생산 개편 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 새 수치·실시간 본진 생산/요새·경제 증가·안전한 배합 입력·4단계 깃발을 구현한다.
**Architecture:** Game 생산/요새/피격 분기를 공통화하고 입력·깃발 기하를 순수 로컬 모듈로 분리한다.
**Tech Stack:** 오프라인 HTML/CSS/JS, node:test.
**Spec:** ../specs/2026-11-26-realtime-hq-design.md

## Global Constraints
실제 Desktop 개발 폴더, 기존 공장 턴제 보존, 신규 재료최소1·상한보유량, RT 유저무제한/AI10초3기, HQ양측3기, RT만120초수입증가, 외부 의존성/자동커밋/푸시 없음.

## Review Focus
- 10초 AI 한도·120/240초 수입 경계와 이지20초 지급.
- 실시간 요새 사망 제거·최후 피격·5초 공격 간격·정상 점령.
- 직접입력·+5 잔량·0보유·생산중 보유량 변동에도 무효 배합을 결제하지 않음.
- 크기별 깃발 체력·도로 배치·반대 방향 겹침·드래그 선택.
- 남겨 둔 공장 턴제와 본진 턴제의 이동/공격/생산 회귀.

### Task 1: 엔진·AI (js/engine.js, js/ai.js, tests/realtime-hq.test.cjs 및 기존 규칙 테스트)
- [x] 새 수치·생산·요새·피격·주기 테스트 RED 확인.
- [x] 공통 생산/요새·RT AI구간 한도·경제·AI 최소재료 구현.
- [x] 의도적으로 바뀐 기존 수치 기대값과 삭제된 RT 공장 테스트를 현행 비교 모드로 이관하여 GREEN 확인.

### Task 2: 배합 입력·깃발 (js/recipe-controls.js, js/flags.js, js/app.js, index.html, styles.css, tests/app.test.cjs 및 새 순수 모듈 테스트)
- [x] 입력 경계·4단계 기하·UI 동작 테스트 RED 확인.
- [x] 보유량 표시·증감/+5·클램프·RT 생산 패널·다각형/크기/체력/위치 구현.
- [x] 전체 테스트와 실제 브라우저 검증.

### Task 3: 인계·통합
- [x] 현행 기획·README·AGENTS·별도 패치노트 갱신.
- [x] 독립 검토 및 모드/난이도 시뮬레이션·구문·파일 의존성 검증.
- [x] 결과·남은 사람 플레이 평가 기록. 커밋·푸시 없음.

## 완료 기록
신규12개 엔진 경계·4개 순수 모듈 검증 및 화면 회귀를 구현. 최종136개 통과. 독립검토 P2(큰 깃발4기 행겹침)는 RED→GREEN 확인 후 수정.5개 스크립트 구문/공백 검사,12회 대전 승패 종료,브라우저 생산창/직접입력/+5/큰별/RT즉시생산 확인. 실시간 생산과 요새 확장은 완료했고 별도 업로드는 하지 않았다.
