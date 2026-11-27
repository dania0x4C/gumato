# 로컬 개발 서버 실행 가이드

## 1. DB/Redis (Docker)

```bash
cd /Users/ljm8350/github/gumato
docker compose up -d mysql redis
```

`mysql` 컨테이너가 `healthy` 상태가 될 때까지 기다립니다(`docker ps`로 STATUS 확인, 보통 10~20초).
데이터는 `mysql_data` 볼륨에 저장되어 있어서, 컨테이너를 껐다 켜도(`docker compose down`,
`-v` 옵션 없이) 데이터는 그대로 남습니다. `-v`를 붙이면 데이터가 전부 삭제되니 주의하세요.

## 2. 백엔드

```bash
cd /Users/ljm8350/github/gumato/backend
npm install          # package.json이 바뀌었을 때만
npm run start:dev    # http://localhost:3000, 파일 변경 시 자동 재시작
```

**"Cannot find module dist/main" 에러가 나면**: 첫 컴파일 타이밍 문제입니다.
`rm -f tsconfig.tsbuildinfo tsconfig.build.tsbuildinfo` 실행 후 다시 `npm run start:dev`.

**"이미 포트를 쓰고 있다"는 에러가 나면**: `lsof -i :3000 -sTCP:LISTEN`으로 이미 떠있는
프로세스를 찾아서 `kill <PID>` 후 다시 실행하세요.

## 3. 프론트엔드

```bash
cd /Users/ljm8350/github/gumato/frontend
npm install           # package.json이 바뀌었을 때만
npm run dev            # http://localhost:3001
```

**CSS가 하나도 안 먹고 페이지가 밋밋하게 보이면**: 개발 서버를 오래 켜두면(핫리로드가 수십~
수백 번 누적되면) 빌드 캐시가 깨지는 경우가 있습니다. 서버를 끄고(`Ctrl+C`) 아래처럼
캐시를 지운 뒤 다시 켜세요.

```bash
rm -rf .next
npm run dev
```

`next.config.mjs`를 수정했을 때도 반드시 서버를 재시작해야 반영됩니다(핫리로드 안 됨).

## 4. 확인

```bash
curl http://localhost:3000/api/health   # {"status":"ok",...}
curl http://localhost:3001/             # 200
```

## 5. 자주 겪는 문제

- **`.env` 파일을 실수로 `.env.example`로 덮어썼다면**: git으로 복구 불가능합니다(`.env`는
  `.gitignore`에 있어 커밋된 적이 없음). 실제 값을 다시 채워 넣어야 합니다 — 값을 모르겠으면
  각 서비스(Anthropic Console, Solapi, 나이스페이 등)에서 다시 발급받으세요.
- **도커 컨테이너가 여러 개 떠서 이상하게 동작한다면**: `docker ps`로 `gumato-backend`라는
  컨테이너가 떠 있는지 확인하세요. 로컬에서 `npm run start:dev`로 직접 백엔드를 띄우는 동안
  같은 이름의 도커 컨테이너가 같이 떠 있으면 어느 쪽이 요청을 받는지 뒤섞여서 최신 코드가
  아니라 예전 이미지가 응답할 수 있습니다. `docker stop gumato-backend`로 정지하세요
  (mysql/redis 컨테이너는 그대로 둬도 됩니다).