import pino from 'pino';

// 구조화된(JSON) 로그를 표준출력(stdout)에 씁니다. Docker의 기본 로그 드라이버가 stdout을
// 그대로 수집하므로, 별도 로그 파일이나 에이전트 설정 없이 `docker logs`로 바로 조회하거나
// 이후 어떤 로그 수집기(Loki, CloudWatch 등)로도 그대로 넘길 수 있습니다.
export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    // 기본값은 숫자 레벨(30, 50 등)이라 사람이 읽기 어렵습니다 — "info"/"error" 문자열로.
    level: (label) => ({ level: label }),
  },
});
