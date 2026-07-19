import { IsIn, IsNotEmpty, IsString } from 'class-validator';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export class CreateReviewUploadUrlDto {
  @IsString()
  @IsNotEmpty({ message: '파일명을 입력해주세요.' })
  fileName: string;

  @IsString()
  @IsIn(ALLOWED_IMAGE_TYPES, {
    message: '이미지 파일(jpg, png, webp, gif)만 업로드할 수 있습니다.',
  })
  contentType: string;
}
