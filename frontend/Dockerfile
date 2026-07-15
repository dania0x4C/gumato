# syntax=docker/dockerfile:1

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

FROM node:20-alpine AS builder
WORKDIR /app
ARG NEXT_PUBLIC_API_BASE_URL
ARG NEXT_PUBLIC_APP_NAME
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL
ENV NEXT_PUBLIC_APP_NAME=$NEXT_PUBLIC_APP_NAME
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
CMD ["node", "server.js"]
