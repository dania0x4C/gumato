// 다음(카카오) 우편번호 서비스: 별도 API 키 없이 사용 가능한 무료 공개 스크립트입니다.
// https://postcode.map.daum.net/guide

export interface DaumPostcodeResult {
  zonecode: string;
  address: string;
}

interface DaumPostcodeInstance {
  open(): void;
}

declare global {
  interface Window {
    daum?: {
      Postcode: new (options: { oncomplete: (data: DaumPostcodeResult) => void }) => DaumPostcodeInstance;
    };
  }
}

const SCRIPT_SRC = '//t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';

let loadPromise: Promise<void> | null = null;

function loadDaumPostcodeScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('브라우저 환경에서만 사용할 수 있습니다.'));
  }
  if (window.daum?.Postcode) {
    return Promise.resolve();
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loadPromise = null;
      reject(new Error('주소 검색 서비스를 불러오지 못했습니다.'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

export async function openDaumPostcode(): Promise<DaumPostcodeResult> {
  await loadDaumPostcodeScript();

  return new Promise((resolve) => {
    new window.daum!.Postcode({
      oncomplete: (data) => resolve(data),
    }).open();
  });
}
