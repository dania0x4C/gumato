import { IsOptional, IsString } from 'class-validator';

export class AdminProductQueryDto {
  @IsOptional()
  @IsString()
  search?: string;
}
