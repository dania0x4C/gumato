import { createHmac, randomBytes } from 'crypto';

// 솔라피 API는 요청마다 HMAC-SHA256 서명을 요구합니다. SMS/카카오 알림톡 모두 동일한
// /messages/v4/send 엔드포인트와 인증 방식을 사용합니다.
// https://developers.solapi.com/references/authentication/api-key
export const SOLAPI_MESSAGE_ENDPOINT = 'https://api.solapi.com/messages/v4/send';

export const buildSolapiAuthorizationHeader = (apiKey: string, apiSecret: string): string => {
  const date = new Date().toISOString();
  const salt = randomBytes(16).toString('hex');
  const signature = createHmac('sha256', apiSecret)
    .update(date + salt)
    .digest('hex');
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
};
