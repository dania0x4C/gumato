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

// 프로토콜 상대경로(//...)로 두면 로컬 개발(http://localhost)에서는 http://로 풀려서
// CSP의 script-src가 https만 허용하는 것과 어긋나 요청 자체가 막힙니다
// (운영은 https라 우연히 문제가 없었음). 페이지 프로토콜과 무관하게 항상 https로 고정합니다.
// 기존 t1.daumcdn.net 도메인은 2026-11-30에 종료되어 카카오 CDN(t1.kakaocdn.net)으로 옮겼습니다
// (옛 주소로 불러오면 주소검색 창 위에 "도메인 변경" 안내가 뜹니다).
const SCRIPT_SRC = 'https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';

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

// 주소검색 버튼이 있는 화면에서 마운트 시 미리 호출해두면, 실제 클릭 시점엔 스크립트가
// 이미 로드되어 있어 openDaumPostcode()가 완전히 동기적으로 팝업을 열 수 있습니다.
export function preloadDaumPostcodeScript(): void {
  loadDaumPostcodeScript().catch(() => {
    // 프리로드 실패는 조용히 무시합니다 — 클릭 시 openDaumPostcode()가 다시 시도하고,
    // 그때도 실패하면 호출부가 에러 메시지를 보여줍니다.
  });
}

export function openDaumPostcode(): Promise<DaumPostcodeResult> {
  // 스크립트가 이미 로드되어 있으면 await를 거치지 않고(마이크로태스크로도 넘기지 않고)
  // 같은 이벤트 루프 틱 안에서 팝업을 엽니다. 브라우저 팝업 차단기는 "사용자 클릭 처리
  // 중에 동기적으로 호출된 window.open"만 허용하는 경우가 많아서, await 한 번이라도
  // 거치면(비동기로 로드된 뒤에 열면) 클릭과 무관한 팝업으로 판단해 조용히 막을 수
  // 있습니다 — 실제로 로컬(스크립트가 이미 캐시됨)에서는 되고 운영에서는 안 되는
  // 증상으로 나타났습니다.
  if (window.daum?.Postcode) {
    return new Promise((resolve) => {
      new window.daum!.Postcode({
        oncomplete: (data) => resolve(data),
      }).open();
    });
  }

  return loadDaumPostcodeScript().then(
    () =>
      new Promise((resolve) => {
        new window.daum!.Postcode({
          oncomplete: (data) => resolve(data),
        }).open();
      }),
  );
}
