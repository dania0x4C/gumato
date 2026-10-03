# 배포 가이드 (서버비 0원)

Oracle Cloud의 "Always Free"(기간 제한 없이 영구 무료) VM 한 대에 `docker-compose.yml`을 그대로 올리고, Caddy가 자동으로 HTTPS 인증서를 발급해주는 구조입니다. 도메인 하나로 프론트(`/`)와 백엔드(`/api/*`)를 같은 오리진에서 서빙하므로 CORS 설정도 필요 없습니다.

```text
사용자 브라우저
      │  HTTPS (443)
      ▼
   Caddy (자동 인증서 발급/갱신)
   ├─ /api/*  → backend:3000
   └─ 그 외    → frontend:3001
                     │
              backend ↔ mysql, redis
```

이 문서는 두 부분으로 나뉩니다.
- **Part A**: 직접 발급/구매/설정해야 하는 것 (계정, VM, 도메인 등 — 저는 대신 할 수 없는 부분입니다)
- **Part B**: 이미 저장소에 준비되어 있는 자동화 (그대로 쓰면 됩니다)

---

## Part A. 직접 준비할 것

### 1. Oracle Cloud 계정 생성
1. https://www.oracle.com/cloud/free/ 에서 가입 (본인 확인용 카드 등록 필요 — Always Free 자원만 쓰면 과금되지 않습니다)
2. 가입 시 선택하는 **홈 리전(Home Region)**은 이후 변경이 사실상 불가능합니다. 한국 이용자 대상 서비스이므로 지연시간이 가장 짧은 **South Korea Central (일본)**을 우선 선택하세요. Always Free ARM 자원은 리전별 실시간 여유에 따라 생성이 안 될 수 있는데, 이건 가입 이후 인스턴스 생성 단계에서 겪는 문제이니 일단 춘천으로 가입하고 아래 2번에서 재시도하며 대응하면 됩니다. (도쿄/오사카는 그다음으로 가까운 대안입니다.)

### 2. Always Free VM 인스턴스 생성
1. 콘솔 → Compute → Instances → **Create Instance**
2. 이미지: **Ubuntu 22.04** (또는 최신 LTS)
3. Shape: **VM.Standard.A1.Flex** (ARM Ampere, Always Free 한도 내 최대 4 OCPU / 24GB RAM까지 무료) — 지금 스택(MySQL+Redis+백엔드+프론트) 전부 한 대에 올리기에 충분합니다.
   - `Out of host capacity` 오류가 뜨면 해당 리전에 무료 ARM 자원이 일시적으로 소진된 것입니다. 다른 가용성 도메인(AD)으로 바꾸거나 잠시 후 다시 시도하세요. (Oracle Always Free의 잘 알려진 특성입니다.)
4. SSH 키: **Save Private Key**로 다운로드해두세요. 이 키를 이후 SSH 접속과 GitHub Actions 배포에 그대로 사용합니다.
5. 생성 후 인스턴스 상세 화면에서 **Public IP Address**를 기록해두세요.

### 3. 방화벽 열기 (2단계 모두 필요)
Oracle은 방화벽이 두 겹입니다. 하나만 열면 계속 접속이 안 됩니다.

**(1) OCI 콘솔의 Security List/Network Security Group**
- 인스턴스 상세 → Subnet 클릭 → Security Lists → Ingress Rules 추가
- `0.0.0.0/0`에서 TCP `80`, `443` 허용 (SSH용 `22`는 보통 기본 생성되어 있습니다)

**(2) VM 내부 OS 방화벽 (iptables)**
Oracle의 Ubuntu 이미지는 OS 레벨에서도 기본적으로 22번 외 포트를 막아둡니다. SSH로 접속한 뒤 아래 명령을 실행하세요.
```bash
sudo iptables -I INPUT -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

### 4. VM에 SSH 접속 + Docker 설치
```bash
chmod 600 ~/Downloads/ssh-key.key   # 다운받은 프라이빗 키
ssh -i ~/Downloads/ssh-key.key ubuntu@<VM_PUBLIC_IP>

# --- 아래부터는 VM 안에서 실행 ---
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker
```

### 5. 저장소 클론 + 환경변수 설정
```bash
git clone https://github.com/dania0x4C/gumato.git ~/gumato
cd ~/gumato

cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
nano backend/.env    # 아래 "환경변수 채우기" 참고
nano frontend/.env

# 저장소 루트에 도메인 지정용 .env 생성 (docker-compose.prod.yml이 읽습니다)
# MYSQL_* 값은 docker-compose.yml의 mysql 컨테이너 자격증명입니다. 기본값(root/gumato)은
# 로컬 개발용이라 운영에서는 반드시 강력한 값으로 바꾸세요 — MYSQL_USER/MYSQL_PASSWORD는
# backend/.env의 DB_USER/DB_PASSWORD와 반드시 같은 값이어야 합니다(둘이 다르면 백엔드가
# DB에 연결하지 못합니다).
cat <<'EOF' > .env
DOMAIN=your-domain.com
MYSQL_ROOT_PASSWORD=change-me-to-a-strong-random-value
MYSQL_USER=gumato
MYSQL_PASSWORD=change-me-to-a-strong-random-value
EOF
```
저장소가 비공개(private)라면 `git clone`에 인증이 필요합니다 — GitHub 저장소 Settings → Deploy keys에 VM의 공개키(`~/.ssh/id_ed25519.pub` 등, 없으면 `ssh-keygen`으로 생성)를 읽기 전용으로 등록하고 SSH 주소(`git@github.com:...`)로 클론하세요.

**환경변수 채우기 (README의 "실제 배포 전 체크리스트" 참고)**
- `backend/.env`: `JWT_SECRET`(랜덤 문자열), `FRONTEND_URL=https://your-domain.com`, `BANK_*`(입금 계좌), `ADMIN_EMAILS`, `TRUST_PROXY=true` (Caddy 뒤에 있으므로 반드시 true), `DB_USER`/`DB_PASSWORD`는 위 저장소 루트 `.env`의 `MYSQL_USER`/`MYSQL_PASSWORD`와 동일한 값. 백엔드는 값을 런타임에 읽으므로 여기 적은 값이 그대로 적용됩니다.
- `frontend/.env`: 참고용으로만 채워두세요 — **`NEXT_PUBLIC_*` 값은 Next.js가 빌드 시점에 JS 번들에 박아넣기 때문에, GHCR에서 이미 완성된 이미지를 받아쓰는 아래 흐름에서는 이 파일의 값이 실제로 반영되지 않습니다.** 실제 운영 도메인 값은 `.github/workflows/ci.yml`의 `PROD_SITE_URL`에서 옵니다(9번 참고, 도메인이 바뀌면 그 값만 바꾸면 됩니다). `NEXT_PUBLIC_COMPANY_*` 같은 사업자정보 항목도 같은 이유로 아직 빌드 인자로 연결되어 있지 않아, 화면에 계속 "(상호명 입력 필요)"로 보인다면 여기가 아니라 `ci.yml`의 build-args를 늘려야 합니다.

### 6. 도메인 구매 + DNS 연결
도메인 자체는 무료가 아닙니다 (연 1만~3만원대). 등록 대행업체(레지스트라) 아무 곳에서나 구매 후, DNS에서 A 레코드만 VM의 Public IP로 연결하면 됩니다.

- **해외 레지스트라** (`.com`/`.shop`/`.store` 등, 카드 결제, 영어 UI): [Namecheap](https://www.namecheap.com), [Cloudflare Registrar](https://www.cloudflare.com/products/registrar/) (마진 없이 원가로 판매, 다만 신규 등록보다 이전 위주) — `.com` 기준 연 $10~15 정도
- **국내 레지스트라** (`.kr`/`.co.kr` 포함, 한국어 지원, 계좌이체 가능): [가비아](https://www.gabia.com), [후이즈](https://www.whois.co.kr) — `.kr`은 연 2~3만원대

구매 절차 공통: 원하는 도메인 검색 → 장바구니 담기 → 결제 → (개인정보 노출 방지를 위해 WHOIS 프라이버시 보호 옵션 켜기 권장) → 구매 완료 후 해당 도메인의 **DNS 관리** 화면에서:
- 레코드 타입: `A`
- 호스트: `@` (또는 공란 — "루트 도메인"을 의미)
- 값: VM의 Public IP
- TTL: 기본값

DNS는 전파에 몇 분~몇 시간 걸릴 수 있습니다. `nslookup your-domain.com`으로 VM IP가 나오는지 확인하세요.

### 7. (선택) 이미지 업로드용 무료 스토리지 — Oracle Object Storage
1. 콘솔 → Storage → Object Storage → **Create Bucket** (Always Free 한도: 20GB)
2. 프로필 → **Customer Secret Keys** → Generate Secret Key (S3 호환 access key/secret key가 발급됩니다)
3. `backend/.env`에 채우기:
   ```
   AWS_S3_BUCKET=<버킷 이름>
   AWS_REGION=<리전 코드, 예: ap-chuncheon-1>
   AWS_ACCESS_KEY_ID=<Customer Secret Key의 access key>
   AWS_SECRET_ACCESS_KEY=<Customer Secret Key의 secret key>
   AWS_S3_ENDPOINT=https://<네임스페이스>.compat.objectstorage.<리전>.oraclecloud.com
   ```
4. 버킷을 Public으로 설정하거나, CDN/커스텀 도메인을 연결했다면 `AWS_S3_PUBLIC_BASE_URL`도 설정하세요.
5. 관리자 화면에서 업로드하면 브라우저가 presigned URL로 이 스토리지 origin에 직접 PUT합니다. 이 origin을 `.github/workflows/ci.yml`의 `PROD_STORAGE_ORIGIN`에도 넣고(프론트 이미지가 이 값을 빌드 시점에 CSP `connect-src`에 박아넣습니다), 코드를 다시 push해 이미지를 새로 빌드해야 합니다 — 빠뜨리면 백엔드는 정상인데 브라우저 콘솔에 `Content-Security-Policy` 에러와 함께 업로드만 조용히 실패합니다 (CORS와는 별개의 방어선이라 CORS만 맞춰서는 해결되지 않습니다).

### 8. 이미지는 서버에서 빌드하지 않습니다 — GitHub Actions가 미리 만들어둠
`main`에 푸시하면 `.github/workflows/ci.yml`이 GitHub의 무료 러너에서 backend/frontend 이미지를 빌드해 `ghcr.io/dania0x4c/gumato/{backend,frontend}:latest`로 올려둡니다(보통 1~2분). **사양이 낮은 VM에서 직접 빌드하는 일은 없습니다** — VM은 완성된 이미지를 내려받아 컨테이너로 띄우기만 합니다. `docker-compose.prod.yml`이 이 두 서비스에 `image:`를 지정해두어, `pull`은 그 이미지를 받고 `up -d`는 (`--build`를 주지 않는 한) 받아둔 이미지를 그대로 씁니다.

GHCR 저장소가 비공개(private) 저장소에 속해 있어 pull에도 로그인이 필요합니다. 9번에서 설정하는 GitHub Actions 배포가 매번 자동으로 로그인까지 처리하므로, 최초 배포도 아래처럼 수동으로 한 번 로그인한 뒤 진행하세요.
```bash
# VM 안에서, ~/gumato 디렉터리에서. <GITHUB_USERNAME>과 <PAT>는 GitHub → Settings →
# Developer settings → Personal access tokens에서 read:packages 권한만 있는 토큰을 새로 만들어 채우세요.
echo '<PAT>' | docker login ghcr.io -u <GITHUB_USERNAME> --password-stdin

docker compose -f docker-compose.yml -f docker-compose.prod.yml pull
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
docker compose ps   # 전부 healthy인지 확인
```
`https://your-domain.com`으로 접속해보세요. Caddy가 첫 요청 시 Let's Encrypt 인증서를 자동 발급합니다 (별도 설정 불필요).

### 9. 이후 업데이트를 GitHub Actions로 자동 배포하기
1. 저장소 Settings → Secrets and variables → Actions → **New repository secret**로 3개 등록:
   - `DEPLOY_HOST`: VM의 Public IP (또는 도메인)
   - `DEPLOY_USER`: `ubuntu`
   - `DEPLOY_SSH_KEY`: 2번에서 다운받은 프라이빗 키 파일의 **전체 내용** (또는 배포 전용으로 새로 만든 키의 프라이빗 키 — 이 경우 그 키의 공개키를 VM의 `~/.ssh/authorized_keys`에 반드시 먼저 추가해야 합니다)
2. 이후 코드를 수정하고 main에 푸시하면 `ci.yml`이 새 이미지를 GHCR에 올려두고, GitHub 저장소 → Actions 탭 → **Deploy** 워크플로우 → **Run workflow** 버튼을 누르면 VM이 `git pull` + GHCR 로그인 + `docker compose pull` + `up -d`만 수행합니다(빌드 없음, 보통 수십 초 이내).
   - main에 푸시할 때마다 자동으로 배포되지는 않습니다 (실서비스라 의도적으로 수동 트리거로 만들었습니다). 자동 배포를 원하면 `.github/workflows/deploy.yml`의 `on:`을 `push: branches: [main]`으로 바꾸세요.
   - **DB 스키마 변경이 있는 배포**: 운영 백엔드는 `synchronize: false`라 엔티티에 추가한 테이블·인덱스가 운영 DB에 자동으로 생기지 않습니다. `backend/docker/mysql-migrations/`에 아직 적용하지 않은 스크립트가 있으면, **배포 전에** VM에서 1회 실행하세요(여러 번 실행해도 안전하게 작성되어 있습니다). 예: `docker exec -i gumato-mysql sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" gumato' < backend/docker/mysql-migrations/2026-10-03-db-tuning.sql` — 이 스크립트를 빠뜨리면 인기순 상품 목록 조회가 `product_sales_stats` 테이블이 없다는 오류로 실패합니다.
   - **배포 중 다운타임**: `docker compose up -d`는 이미지가 실제로 바뀐 서비스의 컨테이너만 내렸다 올립니다 — mysql/redis는 건드리지 않고, backend만 바뀌었다면 frontend는 계속 떠 있습니다(반대도 마찬가지). 바뀐 서비스는 컨테이너가 교체되는 짧은 순간(보통 몇 초, healthcheck 통과까지 포함) 동안만 해당 서비스로의 요청이 실패할 수 있습니다 — 완전한 서비스 중단이 아니라 그 서비스에 한정된 짧은 끊김입니다. 무중단(rolling/blue-green) 배포는 이 규모(서버 1대)에서는 들이는 복잡도 대비 이득이 크지 않아 적용하지 않았습니다.

---

## Part B. 이미 자동화되어 있는 것

- **`docker-compose.yml`**: mysql/redis/backend/frontend 전 서비스 포트를 `127.0.0.1`에만 바인딩 — DB·캐시·앱 포트가 외부에 직접 노출되지 않습니다.
- **`docker-compose.prod.yml`**: `caddy` 서비스가 80/443을 받아 HTTPS 인증서 발급·갱신을 전담하고, 도메인 하나로 프론트/백엔드를 함께 서빙합니다. backend/frontend에는 GHCR의 완성된 이미지를 가리키는 `image:`가 지정되어 있어, VM은 이미지를 직접 빌드하지 않습니다.
- **`deploy/Caddyfile`**: `/api/*`는 backend로, 그 외는 frontend로 라우팅하는 리버스 프록시 규칙.
- **`.github/workflows/deploy.yml`**: 수동 트리거 시 SSH로 VM에 접속해 `git pull` + GHCR 로그인 + `docker compose pull` + `up -d`를 실행하는 배포 워크플로우. 빌드는 하지 않습니다.
- **`.github/workflows/ci.yml`**: push/PR마다 lint·단위테스트·e2e테스트·빌드를 자동 실행하고, `main` push 시에는 backend/frontend 이미지를 GitHub의 러너에서 빌드해 GHCR에 올립니다(빌드는 항상 여기서 끝나고, VM은 결과물만 받습니다). 프론트 이미지는 `PROD_SITE_URL`(현재 `https://gumato.kro.kr`)을 빌드 인자로 박아넣으므로, 도메인이 바뀌면 이 값도 함께 바꿔야 합니다.

## 백업 (권장)
MySQL 데이터는 도커 volume(`mysql_data`)에 저장되어 컨테이너를 내렸다 올려도 유지되지만, VM 자체가 사라지면 함께 사라집니다. 실제 주문 데이터가 쌓이기 시작하면 최소한 아래 같은 방식으로 주기적 백업을 권장합니다.
```bash
# VM에서 cron 등록 예시 (매일 새벽 4시, 7일치 보관)
docker exec gumato-mysql sh -c 'exec mysqldump -uroot -proot gumato' | gzip > ~/backups/gumato-$(date +\%F).sql.gz
find ~/backups -name '*.sql.gz' -mtime +7 -delete
```

## 트러블슈팅
- **도메인 접속이 안 됨**: DNS 전파 확인(`nslookup`) → OCI Security List 확인 → VM 내부 iptables 확인 순서로 점검하세요.
- **배포/재빌드가 몇 분씩 걸림**: `docker compose ... up -d --build`처럼 `--build`가 들어간 명령을 VM에서 직접 실행하고 있지 않은지 확인하세요. 정상 흐름은 `pull` + `up -d`(빌드 없음)입니다 — 8·9번 참고.
- **프론트엔드가 자꾸 `localhost:3000`을 호출함 (`ERR_CONNECTION_REFUSED`)**: Next.js는 `NEXT_PUBLIC_*` 값을 빌드 시점에 JS 번들에 고정합니다. `frontend/.env`를 고쳐도 이미 빌드된 이미지에는 반영되지 않습니다 — `.github/workflows/ci.yml`의 `PROD_SITE_URL`이 올바른 도메인인지 확인하고, 고쳤다면 `main`에 다시 푸시해 이미지를 새로 빌드시킨 뒤 Deploy 워크플로우로 재배포하세요.
- **`docker compose pull`이 GHCR에서 `unauthorized`/`denied`로 실패함**: 저장소가 비공개라 GHCR 패키지도 비공개입니다. GitHub Actions로 배포하면 매 실행마다 자동으로 로그인하지만, VM에서 수동으로 `pull`을 실행한다면 먼저 `docker login ghcr.io`가 되어 있어야 합니다 (8번 참고).
- **Caddy가 인증서를 못 받음**: 80/443이 실제로 외부에서 열려 있어야 Let's Encrypt 검증이 됩니다 (Part A-3 두 단계 모두 확인).
- **`DOMAIN` 관련 에러로 compose가 안 뜸**: 저장소 루트에 `.env` 파일(`DOMAIN=your-domain.com`)이 있는지 확인하세요.
- **backend 로그에 `Access denied for user 'gumato'@...`가 반복됨**: mysql 컨테이너를 최초로 초기화할 때 쓰인 비밀번호(루트 `.env`의 `MYSQL_PASSWORD`)와 backend가 접속에 쓰는 비밀번호가 다른 상태입니다. `docker-compose.yml`의 backend `environment:`가 `DB_USER`/`DB_PASSWORD`를 루트 `.env`의 `${MYSQL_USER}`/`${MYSQL_PASSWORD}`에서 직접 가져오도록 되어 있어(`backend/.env`의 값은 무시됨) 이 둘이 어긋날 일은 이제 구조적으로 없어야 하지만, 그래도 발생한다면:
  - **아직 실제 주문 데이터가 없다면**: `docker compose down` 후 `docker volume rm gumato_mysql_data`로 볼륨을 지우고 다시 `up -d`하면 현재 `.env` 값으로 깨끗하게 재초기화됩니다.
  - **실제 주문 데이터가 있다면 볼륨을 절대 지우지 마세요.** 대신 `docker exec -it gumato-mysql mysql -uroot -p"$MYSQL_ROOT_PASSWORD"`로 접속해 `ALTER USER 'gumato'@'%' IDENTIFIED BY '새 비밀번호';`로 DB 쪽 비밀번호를 원하는 값으로 바꾸고, 그 값을 루트 `.env`의 `MYSQL_PASSWORD`에도 맞춰 적어주면 데이터를 잃지 않고 해결됩니다.
