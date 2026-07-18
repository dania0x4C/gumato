'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';

// 루트 레이아웃 자체에서 발생한 렌더링 오류를 잡는 특수 파일입니다. 루트 레이아웃을
// 완전히 대체하므로 <html>/<body>를 직접 포함해야 합니다.
export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}): JSX.Element {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ko">
      <body>
        <div style={{ padding: '2rem', textAlign: 'center' }}>
          <p>일시적인 오류가 발생했습니다. 잠시 후 다시 시도해주세요.</p>
        </div>
      </body>
    </html>
  );
}
