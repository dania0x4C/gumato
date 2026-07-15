import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ProductService } from './product.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import {
  AdminProductResponseDto,
  toAdminProductResponseDto,
} from './dto/admin-product-response.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { UserRole } from '../user/domain/user-role.enum';

@Controller('api/admin/products')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class ProductAdminController {
  constructor(private readonly productService: ProductService) {}

  @Get()
  async findAll(): Promise<AdminProductResponseDto[]> {
    const products = await this.productService.findAll();
    return products.map(toAdminProductResponseDto);
  }

  @Post()
  async create(@Body() dto: CreateProductDto): Promise<AdminProductResponseDto> {
    const product = await this.productService.create(dto);
    return toAdminProductResponseDto(product);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ): Promise<AdminProductResponseDto> {
    const product = await this.productService.update(id, dto);
    return toAdminProductResponseDto(product);
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<{ success: boolean }> {
    await this.productService.remove(id);
    return { success: true };
  }
}
