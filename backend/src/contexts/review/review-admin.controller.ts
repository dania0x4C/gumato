import { Controller, Delete, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ReviewService } from './review.service';
import { AdminReviewQueryDto } from './dto/admin-review-query.dto';
import {
  AdminPaginatedReviewsResponseDto,
  toAdminReviewResponseDto,
} from './dto/admin-review-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';
import { UserRole } from '../user/domain/user-role.enum';

@Controller('api/admin/reviews')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class ReviewAdminController {
  constructor(private readonly reviewService: ReviewService) {}

  @Get()
  async findAll(@Query() query: AdminReviewQueryDto): Promise<AdminPaginatedReviewsResponseDto> {
    const { items, total } = await this.reviewService.findAllForAdmin(query);
    return {
      items: items.map(toAdminReviewResponseDto),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<{ success: boolean }> {
    await this.reviewService.removeAsAdmin(id, currentUser.email);
    return { success: true };
  }
}
