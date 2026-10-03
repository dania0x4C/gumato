import { API_BASE_URL } from './constants';

export interface ChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

interface ChatStreamHandlers {
  onDelta: (delta: string) => void;
  onDone: (result: { id: string; answer: string }) => void;
  onError: (message: string) => void;
}

// axios(apiClient)는 브라우저에서 응답 본문을 스트리밍으로 읽기 까다로워서, SSE 응답은
// fetch로 직접 처리합니다(백엔드 ai-chat.controller.ts의 SSE 파싱 방식과 대응).
export async function streamChatMessage(
  message: string,
  history: ChatHistoryItem[],
  handlers: ChatStreamHandlers,
): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ message, history }),
  });

  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => null);
    handlers.onError(body?.message ?? '답변을 받아오지 못했습니다. 잠시 후 다시 시도해주세요.');
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });

    let frameEnd = buffer.indexOf('\n\n');
    while (frameEnd !== -1) {
      const frame = buffer.slice(0, frameEnd);
      buffer = buffer.slice(frameEnd + 2);

      for (const line of frame.split('\n')) {
        if (!line.startsWith('data:')) {
          continue;
        }
        const event = JSON.parse(line.slice(5).trim()) as {
          delta?: string;
          done?: boolean;
          id?: string;
          answer?: string;
          error?: string;
        };
        if (event.error) {
          handlers.onError(event.error);
        } else if (event.done) {
          handlers.onDone({ id: event.id ?? '', answer: event.answer ?? '' });
        } else if (event.delta !== undefined) {
          // event.delta로 진리값 체크를 하면(falsy check) 빈 문자열 delta가 조용히
          // 버려집니다 — 드물지만 실제로 빈 텍스트 조각을 보내는 경우가 있어 undefined
          // 여부만 확인합니다(이번에 겪은 "중간에 글자가 빠짐" 증상의 유력한 원인).
          handlers.onDelta(event.delta);
        }
      }

      frameEnd = buffer.indexOf('\n\n');
    }
  }
}
