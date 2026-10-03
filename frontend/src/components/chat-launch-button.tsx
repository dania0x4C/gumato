'use client';

import { ChatIcon } from '@/components/icons';

// 챗봇은 쇼핑몰 화면과 분리된 별도 창(/chat)으로 엽니다 — 챗봇 쪽에 문제가 생겨도 쇼핑
// 화면에는 영향을 주지 않습니다.
export function ChatLaunchButton(): JSX.Element {
  const openChat = (): void => {
    window.open('/chat', 'gumato-chat', 'width=420,height=640');
  };

  return (
    <button
      type="button"
      onClick={openChat}
      className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-600 text-white shadow-float hover:bg-brand-700"
      aria-label="상담 챗봇 열기"
    >
      <ChatIcon className="h-7 w-7" />
    </button>
  );
}
