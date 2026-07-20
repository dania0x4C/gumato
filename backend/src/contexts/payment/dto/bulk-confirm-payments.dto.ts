import { ArrayMinSize, ArrayMaxSize, IsArray, IsString } from 'class-validator';

export class BulkConfirmPaymentsDto {
  @IsArray()
  @ArrayMinSize(1, { message: '입금확인할 결제를 1건 이상 선택해주세요.' })
  // 한 번에 너무 많은 건을 처리하면 요청 하나가 오래 걸려 타임아웃/부분실패 위험이
  // 커집니다. 관리자 화면은 페이지당 최대 20건이 표시되므로 그보다 넉넉하게 둡니다.
  @ArrayMaxSize(100, { message: '한 번에 최대 100건까지 처리할 수 있습니다.' })
  @IsString({ each: true })
  paymentIds: string[];
}
