'use client';

// 홈 화면에 대한 유일한 최소 변경점입니다 — 기존 (shop) 레이아웃/헤더는 건드리지 않고,
// 이 버튼 하나만 별도 창(팝업)으로 챗봇 페이지(/chat)를 엽니다.
export function ChatLaunchButton(): JSX.Element {
  const openChat = (): void => {
    window.open('/chat', 'gumato-chat', 'width=420,height=640');
  };

  return (
    <button
      type="button"
      onClick={openChat}
      className="fixed bottom-6 right-6 z-40 rounded-full bg-brand-600 px-4 py-3 text-sm font-medium text-white shadow-lg"
    >
      상담 챗봇
    </button>
  );
}
