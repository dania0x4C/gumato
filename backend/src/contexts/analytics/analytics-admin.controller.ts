import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { RevenueQueryDto } from './dto/revenue-query.dto';
import {
  CategoryRevenueDto,
  ProductGroupDetailDto,
  ProductGroupRevenueDto,
  RevenuePeriodDto,
} from './dto/revenue-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { UserRole } from '../user/domain/user-role.enum';

@Controller('api/admin/analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AnalyticsAdminController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('revenue')
  async getRevenue(@Query() query: RevenueQueryDto): Promise<RevenuePeriodDto[]> {
    return this.analyticsService.getRevenueByPeriod(query);
  }

  @Get('products')
  async getProductRevenue(): Promise<ProductGroupRevenueDto[]> {
    return this.analyticsService.getProductRevenueRanking();
  }

  @Get('categories')
  async getCategoryRevenue(): Promise<CategoryRevenueDto[]> {
    return this.analyticsService.getCategoryRevenueRanking();
  }

  @Get('products/:groupKey')
  async getProductGroupDetail(
    @Param('groupKey') groupKey: string,
    @Query() query: RevenueQueryDto,
  ): Promise<ProductGroupDetailDto> {
    return this.analyticsService.getProductGroupDetail(groupKey, query);
  }
}
