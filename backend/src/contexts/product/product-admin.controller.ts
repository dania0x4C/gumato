import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ProductService } from './product.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { AdminProductQueryDto } from './dto/admin-product-query.dto';
import { CreateProductOptionDto } from './dto/create-product-option.dto';
import { UpdateProductOptionDto } from './dto/update-product-option.dto';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { CreateUploadUrlDto } from './dto/create-upload-url.dto';
import {
  AdminProductResponseDto,
  toAdminProductResponseDto,
} from './dto/admin-product-response.dto';
import { AdminPaginatedProductsResponseDto } from './dto/admin-paginated-products-response.dto';
import {
  AdminProductOptionResponseDto,
  toAdminProductOptionResponseDto,
} from './dto/product-option-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../core/guards/authenticated-user.interface';
import { UserRole } from '../user/domain/user-role.enum';
import {
  STORAGE_SERVICE,
  StorageService,
  UploadUrlResult,
} from '../../core/storage/storage.interface';
import { AppSettingsService } from '../settings/app-settings.service';

@Controller('api/admin/products')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class ProductAdminController {
  constructor(
    private readonly productService: ProductService,
    @Inject(STORAGE_SERVICE) private readonly storageService: StorageService,
    private readonly appSettingsService: AppSettingsService,
  ) {}

  private async getLowStockThreshold(): Promise<number> {
    const settings = await this.appSettingsService.get();
    return settings.lowStockThreshold;
  }

  @Post('uploads/presign')
  async createUploadUrl(@Body() dto: CreateUploadUrlDto): Promise<UploadUrlResult> {
    return this.storageService.createUploadUrl(dto.fileName, dto.contentType, dto.fileSize);
  }

  @Get()
  async findAll(@Query() query: AdminProductQueryDto): Promise<AdminPaginatedProductsResponseDto> {
    const { items, total } = await this.productService.findAllForAdmin(query);
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const lowStockThreshold = await this.getLowStockThreshold();
    return {
      items: items.map((item) => toAdminProductResponseDto(item, lowStockThreshold)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  @Post()
  async create(
    @Body() dto: CreateProductDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<AdminProductResponseDto> {
    const product = await this.productService.create(dto, currentUser.email);
    return toAdminProductResponseDto(product, await this.getLowStockThreshold());
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<AdminProductResponseDto> {
    const product = await this.productService.update(id, dto, currentUser.email);
    return toAdminProductResponseDto(product, await this.getLowStockThreshold());
  }

  @Patch(':id/deactivate')
  async deactivate(
    @Param('id') id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<{ success: boolean }> {
    await this.productService.deactivate(id, currentUser.email);
    return { success: true };
  }

  @Get(':id/options')
  async findOptions(@Param('id') id: string): Promise<AdminProductOptionResponseDto[]> {
    const options = await this.productService.findOptionsForProduct(id);
    return options.map(toAdminProductOptionResponseDto);
  }

  @Post(':id/options')
  async createOption(
    @Param('id') id: string,
    @Body() dto: CreateProductOptionDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<AdminProductOptionResponseDto> {
    const option = await this.productService.createOption(id, dto, currentUser.email);
    return toAdminProductOptionResponseDto(option);
  }

  @Patch(':id/options/:optionId')
  async updateOption(
    @Param('id') id: string,
    @Param('optionId') optionId: string,
    @Body() dto: UpdateProductOptionDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<AdminProductOptionResponseDto> {
    const option = await this.productService.updateOption(id, optionId, dto, currentUser.email);
    return toAdminProductOptionResponseDto(option);
  }

  // 재고는 최종 수량이 아니라 변동량(+입고/-폐기 등)으로만 바꿉니다.
  @Post(':id/stock-adjustments')
  async adjustStock(
    @Param('id') id: string,
    @Body() dto: AdjustStockDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<{ stockBefore: number; stockAfter: number }> {
    return this.productService.adjustStock(id, null, dto, currentUser.email);
  }

  @Post(':id/options/:optionId/stock-adjustments')
  async adjustOptionStock(
    @Param('id') id: string,
    @Param('optionId') optionId: string,
    @Body() dto: AdjustStockDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<{ stockBefore: number; stockAfter: number }> {
    return this.productService.adjustStock(id, optionId, dto, currentUser.email);
  }

  @Patch(':id/options/:optionId/deactivate')
  async deactivateOption(
    @Param('id') id: string,
    @Param('optionId') optionId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<{ success: boolean }> {
    await this.productService.deactivateOption(id, optionId, currentUser.email);
    return { success: true };
  }
}
