import { createHmac, timingSafeEqual } from 'crypto';

// 토스 웹훅 서명 검증입니다. 문서 기준: 헤더 tosspayments-webhook-signature 값은
// "v1:<base64>"가 쉼표로 여러 개 올 수 있고, `${원문 본문}:${tosspayments-webhook-transmission-time}`을
// 웹훅 보안 키로 HMAC-SHA256한 값과 하나라도 같으면 정상입니다. 전송 시각이 5분 넘게 차이나면
// 재전송 공격으로 보고 거절합니다.
export const WEBHOOK_SIGNATURE_MAX_SKEW_MS = 5 * 60 * 1000;

const parseTransmissionTime = (value: string): number | null => {
  const asNumber = Number(value);
  if (Number.isFinite(asNumber) && value.trim() !== '') {
    // 초 단위/밀리초 단위 모두 허용합니다.
    return asNumber < 1e12 ? asNumber * 1000 : asNumber;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
};

export const verifyTossWebhookSignature = (input: {
  rawBody: string;
  signatureHeader: string | undefined;
  transmissionTimeHeader: string | undefined;
  securityKey: string;
  now?: number;
}): { ok: true } | { ok: false; reason: string } => {
  const { rawBody, signatureHeader, transmissionTimeHeader, securityKey } = input;
  if (!signatureHeader || !transmissionTimeHeader) {
    return { ok: false, reason: '서명 헤더가 없습니다.' };
  }
  const sentAt = parseTransmissionTime(transmissionTimeHeader);
  if (
    sentAt !== null &&
    Math.abs((input.now ?? Date.now()) - sentAt) > WEBHOOK_SIGNATURE_MAX_SKEW_MS
  ) {
    return { ok: false, reason: '전송 시각이 5분 넘게 차이납니다.' };
  }

  const expected = createHmac('sha256', securityKey)
    .update(`${rawBody}:${transmissionTimeHeader}`)
    .digest();
  const matches = signatureHeader
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.startsWith('v1:'))
    .some((part) => {
      const candidate = Buffer.from(part.slice(3), 'base64');
      return candidate.length === expected.length && timingSafeEqual(candidate, expected);
    });
  return matches ? { ok: true } : { ok: false, reason: '서명이 일치하지 않습니다.' };
};
