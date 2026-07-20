import { Inquiry } from '../domain/inquiry.entity';
import { InquiryStatus } from './inquiry-status.enum';

export interface AdminInquiryResponseDto {
  id: string;
  title: string;
  content: string;
  answer: string | null;
  answeredAt: Date | null;
  status: InquiryStatus;
  authorName: string;
  authorEmail: string;
  createdAt: Date;
}

export interface PaginatedAdminInquiriesResponseDto {
  items: AdminInquiryResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export const toAdminInquiryResponseDto = (inquiry: Inquiry): AdminInquiryResponseDto => ({
  id: inquiry.id,
  title: inquiry.title,
  content: inquiry.content,
  answer: inquiry.answer,
  answeredAt: inquiry.answeredAt,
  status: inquiry.answer ? InquiryStatus.ANSWERED : InquiryStatus.PENDING,
  authorName: inquiry.user.name,
  authorEmail: inquiry.user.email,
  createdAt: inquiry.createdAt,
});
