'use client';

import { ChatPanel } from '@/components/chat/chat-panel';

// 예전 팝업 창 방식에서 쓰던 주소입니다. 지금은 쇼핑 화면 안 패널로 열지만, 이 주소로 직접
// 들어오는 경우를 위해 같은 상담 화면을 전체 화면으로 보여줍니다.
export default function ChatPage(): JSX.Element {
  return (
    <div className="mx-auto h-[100dvh] max-w-md">
      <ChatPanel />
    </div>
  );
}
