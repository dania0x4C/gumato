import { Inquiry } from '../domain/inquiry.entity';
import { InquiryStatus } from './inquiry-status.enum';

export interface InquiryResponseDto {
  id: string;
  title: string;
  content: string;
  answer: string | null;
  answeredAt: Date | null;
  status: InquiryStatus;
  createdAt: Date;
}

export interface PaginatedInquiriesResponseDto {
  items: InquiryResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export const toInquiryResponseDto = (inquiry: Inquiry): InquiryResponseDto => ({
  id: inquiry.id,
  title: inquiry.title,
  content: inquiry.content,
  answer: inquiry.answer,
  answeredAt: inquiry.answeredAt,
  status: inquiry.answer ? InquiryStatus.ANSWERED : InquiryStatus.PENDING,
  createdAt: inquiry.createdAt,
});
