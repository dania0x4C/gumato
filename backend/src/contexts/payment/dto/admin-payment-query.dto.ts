import { IsOptional, IsString } from 'class-validator';

// 관리자 주문 목록 화면이 현재 페이지에 보이는 주문들의 결제 정보만 필요로 하므로,
// 콤마로 구분된 주문 id 목록을 받습니다. 비어있으면 빈 배열을 반환합니다.
export class AdminPaymentQueryDto {
  @IsOptional()
  @IsString()
  orderIds?: string;
}
