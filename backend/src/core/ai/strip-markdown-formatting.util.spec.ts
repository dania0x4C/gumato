import { stripMarkdownFormatting } from './strip-markdown-formatting.util';

describe('stripMarkdownFormatting', () => {
  it('굵게 표시(**)를 제거하고 내용만 남긴다', () => {
    expect(stripMarkdownFormatting('**엽채류**: 배추')).toBe('엽채류: 배추');
  });

  it('제목 기호(#)를 제거한다', () => {
    expect(stripMarkdownFormatting('# 상품 안내\n내용')).toBe('상품 안내\n내용');
  });

  it('목록 기호(-, *)를 제거한다', () => {
    expect(stripMarkdownFormatting('- 사과\n* 배')).toBe('사과\n배');
  });

  it('마크다운이 없는 일반 텍스트는 그대로 둔다', () => {
    expect(stripMarkdownFormatting('사과는 12,000원입니다.')).toBe('사과는 12,000원입니다.');
  });

  it('짝이 안 맞는 ** 가 우연히 두 번 섞여도 그 사이의 관련 없는 문장을 통째로 삼키지 않는다', () => {
    // 모델이 마크다운을 불완전하게 써서 ** 가 의도치 않게 두 번 나오면, 비탐욕적
    // 정규식이 그 사이 전체(60자 초과)를 굵게 표시로 오인해 지워버리는 문제가 있었습니다
    // — 실제 사용자에게 "글이 중간에 빠진다"는 증상으로 보고된 버그의 유력한 원인.
    const text =
      '이건 좋은 상품** 정말 추천합니다. 이 사이 문장은 60자보다 훨씬 길게 만들어서 절대로 실수로 지워지면 안 되는 중요한 내용입니다. **다음번엔 다른 상품도 준비할게요';
    expect(stripMarkdownFormatting(text)).toBe(text);
  });

  it('60자를 넘는 긴 구간은 굵게 표시로 보지 않고 그대로 둔다', () => {
    const longSpan = '가'.repeat(70);
    const text = `**${longSpan}**`;
    expect(stripMarkdownFormatting(text)).toBe(text);
  });
});
