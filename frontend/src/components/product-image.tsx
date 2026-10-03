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
        className={`${className} flex items-center justify-center bg-gray-100 text-gray-300`}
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
