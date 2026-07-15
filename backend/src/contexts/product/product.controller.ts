import { Controller, Get, Param } from '@nestjs/common';
import { ProductService } from './product.service';
import { ProductResponseDto, toProductResponseDto } from './dto/product-response.dto';

@Controller('api/products')
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  @Get()
  async findAll(): Promise<ProductResponseDto[]> {
    const products = await this.productService.findAll();
    return products.map(toProductResponseDto);
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<ProductResponseDto> {
    const product = await this.productService.findByIdOrFail(id);
    return toProductResponseDto(product);
  }
}
