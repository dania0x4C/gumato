'use client';

import { useState } from 'react';
import { LeafIcon } from '@/components/icons';

export function ProductImage({
  src,
  alt,
  className,
}: {
  src: string | null;
  alt: string;
  className: string;
}): JSX.Element {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        // 사진 없음 표시에는 흰 배경 섞기(mix-blend) 효과가 필요 없어, 색이 한 번 더 어두워지지 않게 뺍니다.
        className={`${className.replace('mix-blend-multiply', '')} flex items-center justify-center bg-gray-100 text-gray-300`}
        role="img"
        aria-label={`${alt} (이미지 준비 중)`}
      >
        <LeafIcon className="h-1/4 max-h-16 w-1/4 max-w-16" strokeWidth={1.5} />
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} onError={() => setFailed(true)} className={className} />
  );
}
