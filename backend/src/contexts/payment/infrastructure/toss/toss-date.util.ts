// 토스 응답의 날짜는 두 형식이 섞여 옵니다. approvedAt/canceledAt은 오프셋이 붙은 ISO 8601
// (2024-01-01T10:00:00+09:00)이고, 가상계좌 dueDate는 오프셋 없는 KST 시각
// (2024-01-01T23:59:59)입니다. 오프셋 없이 new Date()로 읽으면 서버 타임존(보통 UTC)
// 기준으로 해석되어 입금기한이 9시간 어긋나므로 KST로 고정해 읽습니다.
export const parseTossDate = (value: string | null | undefined): Date | null => {
  if (!value) {
    return null;
  }
  const hasOffset = /([+-]\d{2}:?\d{2}|Z)$/.test(value);
  const date = new Date(hasOffset ? value : `${value}+09:00`);
  return Number.isNaN(date.getTime()) ? null : date;
};
