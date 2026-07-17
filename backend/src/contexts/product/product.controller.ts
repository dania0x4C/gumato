import { Controller, Get, Param, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProductService } from './product.service';
import { ProductResponseDto, toProductResponseDto } from './dto/product-response.dto';
import { PaginatedProductsResponseDto } from './dto/paginated-products-response.dto';
import { ProductQueryDto } from './dto/product-query.dto';

@Controller('api/products')
export class ProductController {
  constructor(
    private readonly productService: ProductService,
    private readonly configService: ConfigService,
  ) {}

  @Get()
  async findAll(@Query() query: ProductQueryDto): Promise<PaginatedProductsResponseDto> {
    const { items, total } = await this.productService.findAllActive(query);
    const lowStockThreshold = this.configService.get<number>('inventory.lowStockThreshold') ?? 5;
    return {
      items: items.map((item) => toProductResponseDto(item, lowStockThreshold)),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<ProductResponseDto> {
    const product = await this.productService.findActiveByIdOrFail(id);
    const lowStockThreshold = this.configService.get<number>('inventory.lowStockThreshold') ?? 5;
    return toProductResponseDto(product, lowStockThreshold);
  }
}
