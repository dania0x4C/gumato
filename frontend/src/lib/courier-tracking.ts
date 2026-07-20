// 관리자가 배송 등록 시 택배사명을 자유 입력하면, 오탈자 하나로 추적 링크를 만들 수
// 없거나 고객에게 잘못된 택배사로 안내될 수 있었습니다. 자주 쓰는 택배사는 드롭다운으로
// 골라 정확한 이름으로 저장하고, 그 이름으로 조회 링크까지 바로 만들어줍니다.
export interface CourierOption {
  name: string;
  trackingUrl: (trackingNumber: string) => string;
}

export const COURIERS: CourierOption[] = [
  {
    name: 'CJ대한통운',
    trackingUrl: (num) => `https://trace.cjlogistics.com/next/tracking.html?wblNo=${num}`,
  },
  {
    name: '한진택배',
    trackingUrl: (num) =>
      `https://www.hanjin.com/kor/CMS/DeliveryMgr/WaybillResult.do?mCode=MN038&schLang=KR&wblnumText2=${num}`,
  },
  {
    name: '롯데택배',
    trackingUrl: (num) => `https://www.lotteglogis.com/home/reservation/tracking/linkView?InvNo=${num}`,
  },
  {
    name: '로젠택배',
    trackingUrl: (num) => `https://www.ilogen.com/web/personal/trace/${num}`,
  },
  {
    name: '우체국택배',
    trackingUrl: (num) =>
      `https://service.epost.go.kr/trace.RetrieveDomRigiTraceList.comm?sid1=${num}&displayHeader=N`,
  },
];

export const COURIER_NAMES = COURIERS.map((courier) => courier.name);

// 등록된 택배사 목록에 없는 이름(직접 입력한 값 등)은 조회 링크를 만들 수 없으니
// null을 반환해서, 호출부가 링크 대신 일반 텍스트로만 보여주게 합니다.
export const getTrackingUrl = (courier: string, trackingNumber: string): string | null => {
  const match = COURIERS.find((candidate) => candidate.name === courier);
  return match ? match.trackingUrl(trackingNumber) : null;
};
