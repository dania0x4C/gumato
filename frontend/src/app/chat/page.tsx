'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { APP_NAME } from '@/lib/constants';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

// 기존 쇼핑몰 화면((shop) 레이아웃)과 완전히 분리된 독립 페이지입니다. 홈 화면의 진입
// 버튼에서 팝업 창(window.open)으로 열립니다 — 챗봇 코드에 문제가 생겨도 기존 쇼핑몰
// 페이지에는 전혀 영향을 주지 않습니다.
export default function ChatPage(): JSX.Element {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const message = input.trim();
    if (!message || isSending) {
      return;
    }
    setError(null);
    setInput('');
    setMessages((current) => [...current, { role: 'user', text: message }]);
    setIsSending(true);
    try {
      const { data } = await apiClient.post<{ answer: string }>('/api/chat', { message });
      setMessages((current) => [...current, { role: 'assistant', text: data.answer }]);
    } catch (err) {
      setError(getErrorMessage(err, '답변을 받아오지 못했습니다. 잠시 후 다시 시도해주세요.'));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="mx-auto flex h-screen max-w-md flex-col p-4">
      <h1 className="mb-3 text-lg font-bold">{APP_NAME} 상담 챗봇</h1>
      <p className="mb-4 text-xs text-gray-500">
        상품과 자주 묻는 질문에 대해 답변해드려요. 그 외 문의는 1:1 문의를 이용해주세요.
      </p>

      <div className="mb-4 flex-1 overflow-y-auto rounded border border-gray-200 p-3">
        {messages.length === 0 ? (
          <p className="text-sm text-gray-400">궁금한 상품에 대해 물어보세요.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {messages.map((message, index) => (
              <li
                key={index}
                className={`max-w-[85%] rounded px-3 py-2 text-sm ${
                  message.role === 'user'
                    ? 'ml-auto bg-brand-600 text-white'
                    : 'bg-gray-100 text-gray-800'
                }`}
              >
                {message.text}
              </li>
            ))}
          </ul>
        )}
        {isSending && <p className="mt-2 text-xs text-gray-400">답변 작성 중...</p>}
      </div>

      {error && <p className="mb-2 text-xs text-red-500">{error}</p>}

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="메시지를 입력하세요"
          maxLength={300}
          className="flex-1 rounded border border-gray-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={isSending}
          className="rounded bg-brand-600 px-4 py-2 text-sm font-medium text-white disabled:bg-gray-300"
        >
          전송
        </button>
      </form>
    </div>
  );
}
