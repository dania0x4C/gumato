import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

// 토스 결제창이 successUrl로 리다이렉트하며 붙여주는 값(orderId, paymentKey, amount)을
// 프론트가 그대로 전달합니다. orderId는 우리가 결제 시작 때 넘긴 providerOrderId입니다.
export class TossConfirmDto {
  @IsString()
  @IsNotEmpty({ message: '결제 정보가 올바르지 않습니다.' })
  orderId: string;

  @IsString()
  @IsNotEmpty({ message: '결제 승인 정보가 올바르지 않습니다.' })
  paymentKey: string;

  @IsInt()
  @Min(0)
  amount: number;
}

// 예전 카드 결제 성공 페이지(/payments/card/success)가 보내던 형태입니다. 배포 직전에 결제창을
// 연 고객이 있을 수 있어 남겨둡니다(그때는 payment.id를 토스 orderId로 썼습니다).
export class LegacyCardConfirmDto {
  @IsString()
  @IsNotEmpty({ message: '결제 정보가 올바르지 않습니다.' })
  paymentId: string;

  @IsString()
  @IsNotEmpty({ message: '결제 승인 정보가 올바르지 않습니다.' })
  paymentKey: string;

  @IsInt()
  @Min(0)
  amount: number;
}
