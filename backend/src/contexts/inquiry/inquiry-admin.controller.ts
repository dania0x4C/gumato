import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { InquiryService } from './inquiry.service';
import { AdminInquiryQueryDto } from './dto/admin-inquiry-query.dto';
import { AnswerInquiryDto } from './dto/answer-inquiry.dto';
import {
  AdminInquiryResponseDto,
  PaginatedAdminInquiriesResponseDto,
  toAdminInquiryResponseDto,
} from './dto/admin-inquiry-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';
import { UserRole } from '../user/domain/user-role.enum';

@Controller('api/admin/inquiries')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class InquiryAdminController {
  constructor(private readonly inquiryService: InquiryService) {}

  @Get()
  async findAll(@Query() query: AdminInquiryQueryDto): Promise<PaginatedAdminInquiriesResponseDto> {
    const { items, total } = await this.inquiryService.findAllForAdmin(query);
    return {
      items: items.map(toAdminInquiryResponseDto),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<AdminInquiryResponseDto> {
    const inquiry = await this.inquiryService.findByIdForAdmin(id);
    return toAdminInquiryResponseDto(inquiry);
  }

  @Patch(':id/answer')
  async answer(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AnswerInquiryDto,
  ): Promise<AdminInquiryResponseDto> {
    const inquiry = await this.inquiryService.answer(id, dto.answer, currentUser.email);
    return toAdminInquiryResponseDto(inquiry);
  }
}
