'use client';

import { useEffect, useState } from 'react';
import { ChatIcon, CloseIcon } from '@/components/icons';
import { ChatPanel } from '@/components/chat/chat-panel';

// AI 상담 버튼과 화면 안 상담 패널입니다. 예전에는 별도 창(window.open)으로 열었지만, 쇼핑
// 화면을 떠나지 않고 바로 묻고 답을 볼 수 있도록 화면 위에 겹쳐 띄웁니다.
// 모바일에서는 화면을 꽉 채우고, 넓은 화면에서는 버튼 위에 떠 있는 카드로 보여줍니다.
export function ChatLaunchButton(): JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  // 한 번 연 뒤에는 닫아도 패널을 언마운트하지 않아 대화 내용이 유지됩니다.
  const [hasOpened, setHasOpened] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const open = (): void => {
    setHasOpened(true);
    setIsOpen(true);
  };

  return (
    <>
      {hasOpened && (
        <div
          role="dialog"
          aria-label="AI 상담"
          aria-hidden={!isOpen}
          className={`fixed inset-0 z-50 overflow-hidden bg-gray-50 sm:absolute sm:inset-auto sm:bottom-[72px] sm:right-0 sm:h-[min(620px,calc(100dvh-140px))] sm:w-[380px] sm:rounded-[28px] sm:shadow-float ${
            isOpen ? '' : 'hidden'
          }`}
        >
          <ChatPanel onClose={() => setIsOpen(false)} />
        </div>
      )}
      <button
        type="button"
        onClick={() => (isOpen ? setIsOpen(false) : open())}
        className={`flex h-14 w-14 items-center justify-center rounded-full shadow-float transition-colors ${
          isOpen ? 'bg-gray-100 text-gray-700 hover:bg-gray-200' : 'bg-brand-600 text-white hover:bg-brand-700'
        }`}
        aria-label={isOpen ? 'AI 상담 닫기' : 'AI 상담 열기'}
        aria-expanded={isOpen}
      >
        {isOpen ? <CloseIcon className="h-6 w-6" /> : <ChatIcon className="h-7 w-7" />}
      </button>
    </>
  );
}
