'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error-message';
import { streamChatMessage } from '@/lib/chat-stream';
import { APP_NAME } from '@/lib/constants';
import { ChatIcon, ChevronLeftIcon, CloseIcon, LeafIcon } from '@/components/icons';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  // assistant 메시지에만 있습니다 — 피드백(👍/👎) 전송 시 어떤 대화 기록인지 식별하는 데 씁니다.
  logId?: string;
  feedback?: 'up' | 'down' | null;
}

type ChatView = 'home' | 'chat';

function BrandAvatar({ size = 'md' }: { size?: 'md' | 'lg' }): JSX.Element {
  const box = size === 'lg' ? 'h-14 w-14' : 'h-10 w-10';
  const icon = size === 'lg' ? 'h-7 w-7' : 'h-5 w-5';
  return (
    <span className={`flex ${box} shrink-0 items-center justify-center rounded-full bg-brand-600 text-white`}>
      <LeafIcon className={icon} strokeWidth={2.2} />
    </span>
  );
}

// 쇼핑 화면 안에서 열리는 AI 상담 패널입니다. 별도 창을 띄우지 않고 화면 위에 겹쳐 보여주며,
// 패널을 닫아도 대화 내용은 유지됩니다(부모가 언마운트하지 않고 숨기기만 함).
// onClose가 없으면 단독 페이지(/chat)로 쓰는 경우입니다.
export function ChatPanel({ onClose }: { onClose?: () => void }): JSX.Element {
  const [view, setView] = useState<ChatView>('home');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // 새 메시지·스트리밍 글자가 붙을 때마다 맨 아래로 스크롤합니다.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, view]);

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

  const closeButton = onClose && (
    <button
      type="button"
      onClick={onClose}
      className="flex h-10 w-10 items-center justify-center rounded-full text-gray-500 hover:bg-gray-200"
      aria-label="상담창 닫기"
    >
      <CloseIcon className="h-5 w-5" />
    </button>
  );

  return (
    <div className="flex h-full flex-col bg-gray-50">
      {view === 'home' ? (
        <div className="flex-1 overflow-y-auto px-5 pb-6 pt-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <BrandAvatar size="lg" />
              <span className="text-[22px] font-black tracking-tighter text-gray-900">{APP_NAME}</span>
            </div>
            {closeButton}
          </div>

          <div className="mt-6 rounded-3xl bg-white p-5 shadow-[0_2px_12px_rgba(25,25,24,0.05)]">
            <div className="flex gap-3">
              <BrandAvatar />
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900">{APP_NAME} AI 상담</p>
                <p className="mt-1 text-[15px] leading-relaxed text-gray-800">
                  안녕하세요, {APP_NAME}입니다.
                  <br />
                  무엇을 도와드릴까요?
                </p>
              </div>
            </div>
            <div className="mt-5 rounded-2xl bg-gray-50 px-4 py-3.5">
              <p className="text-sm font-bold text-gray-900">이런 걸 물어보세요</p>
              <ul className="mt-1.5 flex flex-col gap-1 text-[14px] text-gray-600">
                <li>· 상품 원산지·보관방법</li>
                <li>· 배송비와 무료배송 기준</li>
                <li>· 취소·환불 규정</li>
              </ul>
            </div>
            <button type="button" onClick={() => setView('chat')} className="btn btn-lg btn-primary mt-5 w-full">
              <ChatIcon className="h-5 w-5" />
              {messages.length > 0 ? '대화 이어하기' : '문의하기'}
            </button>
          </div>

          <p className="mt-5 text-center text-[13px] text-gray-400">
            AI가 24시간 답변해요. 주문·결제 문제는{' '}
            <Link href="/inquiries" className="font-semibold text-gray-600 underline" onClick={onClose}>
              1:1 문의
            </Link>
            를 이용해주세요.
          </p>
        </div>
      ) : (
        <>
          <div className="flex h-14 shrink-0 items-center gap-1 border-b border-gray-100 bg-white px-2">
            <button
              type="button"
              onClick={() => setView('home')}
              className="flex h-10 w-10 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100"
              aria-label="상담 홈으로"
            >
              <ChevronLeftIcon className="h-5 w-5" />
            </button>
            <BrandAvatar />
            <p className="ml-1 flex-1 text-[15px] font-bold">{APP_NAME} AI 상담</p>
            {closeButton}
          </div>

          <div ref={listRef} className="flex-1 overflow-y-auto bg-white px-4 py-5">
            <ul className="flex flex-col gap-3">
              <li className="max-w-[85%]">
                <div className="rounded-2xl rounded-bl-md bg-gray-100 px-4 py-2.5 text-[15px] leading-relaxed text-gray-800">
                  궁금한 상품이나 배송·환불에 대해 편하게 물어보세요.
                </div>
              </li>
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
          </div>

          {error && <p className="error-text bg-white px-4 pb-2">{error}</p>}

          <form
            onSubmit={handleSubmit}
            className="flex shrink-0 gap-2 border-t border-gray-100 bg-white px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3"
          >
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="메시지를 입력하세요"
              maxLength={300}
              className="field flex-1"
              autoFocus
            />
            <button type="submit" disabled={isSending || !input.trim()} className="btn btn-primary">
              전송
            </button>
          </form>
        </>
      )}
    </div>
  );
}
