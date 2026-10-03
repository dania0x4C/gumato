'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { streamChatMessage } from '@/lib/chat-stream';
import { APP_NAME } from '@/lib/constants';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  // assistant 메시지에만 있습니다 — 피드백(👍/👎) 전송 시 어떤 대화 기록인지 식별하는 데 씁니다.
  logId?: string;
  feedback?: 'up' | 'down' | null;
}

// 기존 쇼핑몰 화면((shop) 레이아웃)과 완전히 분리된 독립 페이지입니다. 홈 화면의 진입
// 버튼에서 팝업 창(window.open)으로 열립니다 — 챗봇 코드에 문제가 생겨도 기존 쇼핑몰
// 페이지에는 전혀 영향을 주지 않습니다.
export default function ChatPage(): JSX.Element {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateAssistantMessage = (index: number, updater: (message: ChatMessage) => ChatMessage): void => {
    setMessages((current) => {
      const next = [...current];
      next[index] = updater(next[index]);
      return next;
    });
  };

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const message = input.trim();
    if (!message || isSending) {
      return;
    }
    setError(null);
    setInput('');
    // 백엔드가 문맥을 이해하려면 지금까지의 대화를 함께 보내야 합니다 — 최신 메시지 하나만
    // 보내면 매 질문이 독립된 단발성 질문으로 처리되어 대화가 이어지지 않습니다.
    const history = messages.map((m) => ({ role: m.role, content: m.text }));
    // user 메시지, 그리고 실시간으로 채워질 빈 assistant 자리를 함께 추가합니다.
    const assistantIndex = messages.length + 1;
    setMessages((current) => [...current, { role: 'user', text: message }, { role: 'assistant', text: '' }]);
    setIsSending(true);

    try {
      await streamChatMessage(message, history, {
        onDelta: (delta) => {
          updateAssistantMessage(assistantIndex, (m) => ({ ...m, text: m.text + delta }));
        },
        onDone: ({ id, answer }) => {
          // 스트리밍 중엔 원문 그대로 보여주다가, 끝나면 PII 마스킹/마크다운 제거가 적용된
          // 최종본으로 교체합니다(ai-chat.service.ts의 출력 가드레일과 짝을 이루는 처리).
          updateAssistantMessage(assistantIndex, () => ({
            role: 'assistant',
            text: answer,
            logId: id,
            feedback: null,
          }));
        },
        onError: (message) => setError(message),
      });
    } catch (err) {
      setError(getErrorMessage(err, '답변을 받아오지 못했습니다. 잠시 후 다시 시도해주세요.'));
    } finally {
      setIsSending(false);
    }
  };

  const handleFeedback = async (index: number, feedback: 'up' | 'down'): Promise<void> => {
    const target = messages[index];
    if (!target.logId || target.feedback) {
      return;
    }
    updateAssistantMessage(index, (m) => ({ ...m, feedback }));
    try {
      await apiClient.patch(`/api/chat/logs/${target.logId}/feedback`, { feedback });
    } catch {
      // 피드백 전송 실패는 대화 자체에 영향을 주지 않는 부가 기능이라 조용히 되돌립니다.
      updateAssistantMessage(index, (m) => ({ ...m, feedback: null }));
    }
  };

  return (
    <div className="mx-auto flex h-screen max-w-md flex-col bg-white">
      <header className="bg-brand-600 px-5 pb-5 pt-6 text-white">
        <p className="text-sm font-semibold text-brand-100">{APP_NAME} 상담</p>
        <h1 className="mt-0.5 text-xl font-extrabold tracking-tight text-white">무엇을 도와드릴까요?</h1>
        <p className="mt-1 text-[13px] text-white/75">
          상품과 자주 묻는 질문에 답변해드려요. 그 외 문의는 1:1 문의를 이용해주세요.
        </p>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-5">
        {messages.length === 0 ? (
          <p className="mx-auto mt-10 w-fit rounded-full bg-gray-100 px-4 py-2 text-sm text-gray-500">
            궁금한 상품에 대해 물어보세요
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {messages.map((message, index) => (
              <li key={index} className={message.role === 'user' ? 'ml-auto max-w-[85%]' : 'max-w-[85%]'}>
                <div
                  className={`whitespace-pre-wrap px-4 py-2.5 text-[15px] leading-relaxed ${
                    message.role === 'user'
                      ? 'rounded-2xl rounded-br-md bg-brand-600 text-white'
                      : 'rounded-2xl rounded-bl-md bg-gray-100 text-gray-800'
                  }`}
                >
                  {message.text || (isSending && index === messages.length - 1 ? '···' : '')}
                </div>
                {message.role === 'assistant' && message.logId && (
                  <div className="mt-1 flex gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => handleFeedback(index, 'up')}
                      disabled={!!message.feedback}
                      className={message.feedback === 'up' ? 'text-brand-700' : 'text-gray-400'}
                      aria-label="도움이 됐어요"
                    >
                      👍
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFeedback(index, 'down')}
                      disabled={!!message.feedback}
                      className={message.feedback === 'down' ? 'text-brand-700' : 'text-gray-400'}
                      aria-label="도움이 안 됐어요"
                    >
                      👎
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <p className="error-text px-4 pb-2">{error}</p>}

      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-gray-100 px-4 py-3">
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="메시지를 입력하세요"
          maxLength={300}
          className="field flex-1"
        />
        <button
          type="submit"
          disabled={isSending}
          className="btn btn-primary"
        >
          전송
        </button>
      </form>
    </div>
  );
}
