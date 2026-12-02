# EC2 연결과 도메인 설정

이 구성은 한 EC2에서 여러 앱의 주소·데이터를 분리하는 초기 운영용입니다. EC2 생성, 도메인 구매, DNS 변경은 자동으로 실행하지 않습니다. 동접 100명은 목표이며 아직 부하 검증 결과가 아닙니다. 앱별 전용 VM을 생성하지 않습니다.

## 도메인 없이 먼저 연결

Node.js 24가 설치된 PC에서 프로젝트 루트 기준:

```sh
npm run server:setup
npm run server
```

먼저 루트 `.env.example`을 `.env`로 복사합니다. 휴대폰 테스트는 `.env`의 `APP_DOMAIN`을 `http://PC의-LAN-IP:8787`로, `server/config.local.json`의 `host`를 `0.0.0.0`으로 설정합니다. 서버와 Expo를 재시작합니다. 앱 홈 → 연결에서 설정 파일의 토큰만 입력합니다. 서버 주소 입력창은 없고 환경 파일의 도메인이 적용됩니다. 같은 Wi-Fi에서 테스트하며 인터넷에는 HTTPS를 사용합니다. 토큰은 연결 중 메모리에만 유지합니다.

홈의 저장 탭에서 웹 게시하면 `/a/SHA-256해시` 주소가 만들어지고 대시보드로 이동합니다. 해시는 앱·소유자별로 고정되어 재게시해도 유지됩니다. QR 버튼은 서버가 반환한 최신 주소를 코드로 표시합니다. 도메인 설정 전 QR은 LAN에서만 접속할 수 있습니다. 기존 UUID 주소는 해시 주소로 전환하면서 이전 주소도 계속 지원합니다.

## EC2 + 도메인

초기 후보: 서울 리전 Linux t4g.small, gp3 20GB, 고정 공인 IPv4 1개. 기존 월 5만원 견적은 트래픽·환율·세금·백업에 따라 달라집니다. CPU Unlimited 추가 요금을 피하려면 Standard 모드와 CPU 모니터링을 검토하세요. ALB, NAT Gateway, RDS는 이 구성에 포함하지 않습니다.

1. EC2에 Docker Engine과 Compose 플러그인을 준비합니다. 보안 그룹은 HTTP 80, HTTPS 443을 열고 SSH 22는 관리자 IP에만 허용합니다. 8787은 외부에 열지 않습니다.
2. 도메인의 A 레코드를 EC2 고정 IPv4에 연결합니다. 서버를 재생성해도 IP가 유지되도록 관리합니다.
3. 소스를 EC2에 복사합니다. `server/config.local.json`은 `npm run server:setup`으로 만들거나 아래 명령으로 Docker에서 생성할 수 있습니다. 기존 설정은 덮어쓰지 않습니다.

```sh
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work node:24-bookworm-slim node server/setup.mjs
cp .env.example .env
mkdir -p deploy/data
sudo chown 1000:1000 deploy/data server/config.local.json
sudo chmod 700 deploy/data
sudo chmod 600 server/config.local.json .env
```

4. 루트 `.env`에서 `APP_DOMAIN=apps.your-domain.com`을 지정합니다. Compose 배포에서는 프로토콜과 경로를 넣지 않습니다. AI와 결제 키는 이 파일에서만 설정합니다. 같은 도메인을 설정한 환경에서 Expo 앱을 다시 빌드합니다. 앱 공개 설정에는 도메인만 전달하고 AI·결제 비밀 키는 전달하지 않습니다.
5. `server/config.local.json`의 `allowedOrigins`에는 별도 웹 편집기 주소가 있을 때만 정확한 출처를 추가합니다. 공개 앱과 결제 페이지는 같은 출처를 사용하므로 추가할 필요가 없습니다.

```sh
docker compose --env-file .env -f deploy/compose.yaml config --quiet
docker compose --env-file .env -f deploy/compose.yaml up -d --build
curl --fail https://apps.your-domain.com/health
```

Caddy가 인증서를 발급하고 HTTPS를 종료합니다. DNS와 80/443 접근이 맞아야 합니다. 앱 서버는 Docker 내부에서만 접근 가능합니다. Compose는 설정 파일과 데이터 폴더를 분리 마운트하고 로그 회전을 설정합니다.

앱 홈 → 연결에서 본인의 토큰을 입력합니다. 저장 탭 → 웹 게시 → 대시보드 → 웹 열기와 QR을 다른 기기에서 확인합니다.

## 도메인 변경

`.env`의 `APP_DOMAIN`과 DNS를 변경하고 Compose를 다시 적용한 뒤 Expo를 재시작하거나 앱을 다시 빌드합니다. 게시된 앱의 해시는 유지됩니다. 대시보드 새로고침과 QR 열기로 새 주소를 가져옵니다. 이미 인쇄한 QR은 자동 변경되지 않습니다. 인쇄본을 유지하려면 이전 도메인을 유지하고 이전 경로를 새 도메인으로 리다이렉트해야 합니다.

## 데이터·운영 범위

- 단일 프로세스만 동일한 데이터 폴더를 사용합니다. 컨테이너 복제 수를 늘리지 않습니다.
- 앱 데이터와 결제 원장은 `deploy/data`, 인증 토큰은 `server/config.local.json`에 있습니다. 컨테이너를 중지한 상태에서 둘을 함께 백업하고 복원 시험을 합니다.
- 회원가입은 아직 없고, 사용자마다 별도로 발급한 토큰으로 구분합니다. 한 토큰을 여러 사용자에게 나누면 앱·잔액도 공유됩니다. 토큰 교체는 소유자 ID를 바꾸므로 임의 재발급하지 않습니다.
- 월 예산 알림은 지출 상한을 강제로 보장하지 않습니다. 공개 앱 요청 제한, 저장 용량과 AI 사용량도 모니터링합니다.
- 서버 트래픽 표시는 앱 JSON 전송량이며 전체 AWS 청구 트래픽과 다릅니다.
- 배포 파일은 준비됐지만 실제 EC2·HTTPS·결제사·모바일 기기 연결 검증은 계정과 키를 설정한 후 수행해야 합니다.
