# 커스텀 앱 스튜디오

React Native / Expo SDK 58 GUI 앱 제작기와 Node.js 웹 게시 서버.

## 실행

Node.js 24 권장. 프로젝트 폴더에서 npm install 후 npx expo start --go --clear.
웹 편집기는 npm run web. 별도 터미널에서 npm run server:setup 후 npm run server.
루트 .env에서 APP_DOMAIN, OPENAI_API_KEY, OPENAI_MODEL을 설정합니다. .env가 없으면 .env.example을 복사합니다.
기본 서버 주소는 http://localhost:8787, 접속 토큰은 server/config.local.json에 있습니다. 도메인은 Expo 시작/빌드 시 적용되며 사용자에게 주소 입력을 요구하지 않습니다.
휴대폰 연결 및 외부 배포 준비 사항은 server/README.md를 참고하세요.

## 구현

- 다중 앱 저장, 템플릿, 가져오기/백업, 기존 데이터 이전.
- 위젯 배치와 인스펙터, 길게 누르기, 전체 화면 미리보기.
- 반원 메뉴, 하단 탭, Android 시스템 바 숨김 및 안전 영역.
- 공유 서버 게시, 앱별 URL, 구동/중지, 저장 초안과 게시본 분리.
- 소유자 토큰 격리, 요청/저장 한도, 접속 횟수와 응답 데이터 전송량.
- 불필요한 사용법 설명 제거. 최종 단계에서 최초 이용자 튜토리얼로 통합 예정.
- AI 요청 → 생성 결과 미리보기 → 새 앱으로 저장. 취소 및 결과 검증 포함.

- 상단 원형 메뉴의 AI 한 줄 편집 명령, 변경안 미리보기/적용/되돌리기.
- 최신 게시 주소 QR, 주소 공유, 도메인 변경 시 QR 재생성.
- AI 크레딧 충전/차감/사용 내역/미사용 전액 환불, 토스 테스트 결제 연동.
- EC2용 Docker Compose와 HTTPS 프록시 설정. 실제 서버 생성/도메인 구매는 하지 않음.
- 홈 하단 저장 / 대시보드 탭. 운영 상태, 누적 접속, 오늘/30일 방문자, 앱 전송량, 7일 접속 추이.
- 도메인/a/SHA-256해시 주소. 기존 UUID 링크 호환 유지.

방문자는 익명 브라우저 쿠키 기준이며 사람 수·실시간 동접자가 아닙니다. 한국 시간으로 일별 집계하고 최근 30일 식별자만 보존합니다. 전송량은 앱 JSON 응답이며 이미지/CDN/HTML 등 전체 트래픽과 다릅니다. 기존 기록의 방문자 통계는 새 집계 시작 이후부터 표시합니다.

EC2 연결은 deploy/README.md, AI는 server/AI.md, 결제 설정·제약은 server/BILLING.md를 참고하세요.
공개 상용 운영, 스토어 인앱결제와 회원가입은 완료 상태가 아닙니다. 현재 단일 프로세스와 사용자별 토큰으로 동작합니다.
자원 할당은 공유 서버 내부의 저장 공간과 요청 한도를 뜻하며 VM 생성은 아닙니다.

## 검증

npm test: 앱·서버·AI·결제 원장 테스트. AI/결제 공급자는 응답 모형을 사용하며 실제 API 호출은 미검증입니다.
Android Hermes / 웹 번들 생성 검증을 별도로 수행합니다.
Babel 구문 변환과 웹 런타임 구문 검사 통과.
현재 환경의 loopback 접속이 EACCES로 차단되어 실제 HTTP 처리 함수와 파일
저장소를 직접 호출하여 검증했습니다. 실제 네트워크·브라우저·실물 기기는 미검증입니다.

## 소스

- App.js: 홈, 편집, 미리보기, 서버 연결.
- src/model.mjs, projects.mjs: 스키마/저장/이전.
- src/hold.mjs, viewport.mjs: 제스처/배율.
- src/publishing.mjs: 게시 API 클라이언트.
- server/: 게시 API와 읽기 전용 웹 런타임.
- PROJECT_RULES.md: 제품 원칙과 튜토리얼 방침.
