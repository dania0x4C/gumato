import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { InquiryService } from './inquiry.service';
import { CreateInquiryDto } from './dto/create-inquiry.dto';
import { InquiryQueryDto } from './dto/inquiry-query.dto';
import {
  InquiryResponseDto,
  PaginatedInquiriesResponseDto,
  toInquiryResponseDto,
} from './dto/inquiry-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';

@Controller('api/inquiries')
@UseGuards(JwtAuthGuard)
export class InquiryController {
  constructor(private readonly inquiryService: InquiryService) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async create(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: CreateInquiryDto,
  ): Promise<InquiryResponseDto> {
    const inquiry = await this.inquiryService.create(currentUser.userId, dto);
    return toInquiryResponseDto(inquiry);
  }

  @Get()
  async findAll(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Query() query: InquiryQueryDto,
  ): Promise<PaginatedInquiriesResponseDto> {
    const { items, total } = await this.inquiryService.findAllForUser(currentUser.userId, query);
    return {
      items: items.map(toInquiryResponseDto),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  @Get(':id')
  async findOne(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<InquiryResponseDto> {
    const inquiry = await this.inquiryService.findByIdForUser(currentUser.userId, id);
    return toInquiryResponseDto(inquiry);
  }
}
