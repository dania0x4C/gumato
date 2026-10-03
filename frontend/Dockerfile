# syntax=docker/dockerfile:1

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

FROM node:20-alpine AS builder
WORKDIR /app
ARG NEXT_PUBLIC_API_BASE_URL
ARG NEXT_PUBLIC_APP_NAME
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_STORAGE_ORIGIN
# 토스페이먼츠 클라이언트 키(공개용)입니다. 비어 있으면 카드 결제 선택지가 숨겨집니다.
ARG NEXT_PUBLIC_TOSS_CLIENT_KEY
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL
ENV NEXT_PUBLIC_APP_NAME=$NEXT_PUBLIC_APP_NAME
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_STORAGE_ORIGIN=$NEXT_PUBLIC_STORAGE_ORIGIN
ENV NEXT_PUBLIC_TOSS_CLIENT_KEY=$NEXT_PUBLIC_TOSS_CLIENT_KEY
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S gumato && adduser -S gumato -G gumato
COPY --from=builder /app/public ./public
COPY --from=builder --chown=gumato:gumato /app/.next/standalone ./
COPY --from=builder --chown=gumato:gumato /app/.next/static ./.next/static
USER gumato
EXPOSE 3001
ENV PORT=3001
# Docker가 컨테이너 시작 시 HOSTNAME을 컨테이너 ID로 자동 설정하는데,
# Next.js standalone 서버는 이 값으로 바인딩 주소를 결정합니다.
# 그대로 두면 컨테이너 내부에서 localhost로 접근이 안 되므로(healthcheck 등) 명시적으로 0.0.0.0으로 고정합니다.
ENV HOSTNAME="0.0.0.0"
CMD ["node", "server.js"]
