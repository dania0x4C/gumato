// 나이스페이 날짜는 ISO 8601이지만 오프셋에 콜론이 없고(2021-10-05T16:56:34.000+0900),
// 해당 없음은 "0"으로 옵니다. 오프셋이 없으면 KST로 읽습니다(서버 타임존이 UTC여도
// 입금기한이 9시간 어긋나지 않게).
export const parseNicepayDate = (value: string | null | undefined): Date | null => {
  if (!value || value === '0') {
    return null;
  }
  let normalized = value.trim().replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  if (!/([+-]\d{2}:\d{2}|Z)$/.test(normalized)) {
    normalized = `${normalized}+09:00`;
  }
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
};
