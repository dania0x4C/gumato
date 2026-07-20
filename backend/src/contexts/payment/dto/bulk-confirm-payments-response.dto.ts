export interface BulkConfirmPaymentsResponseDto {
  confirmed: string[];
  failed: { paymentId: string; reason: string }[];
}
