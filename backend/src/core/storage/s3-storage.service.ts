import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';
import { StorageService, UploadUrlResult } from './storage.interface';

const UPLOAD_URL_EXPIRY_SECONDS = 300;
const SAFE_EXTENSION_PATTERN = /^[a-zA-Z0-9]{1,10}$/;

@Injectable()
export class S3StorageService implements StorageService {
  constructor(private readonly configService: ConfigService) {}

  async createUploadUrl(
    fileName: string,
    contentType: string,
    fileSize: number,
  ): Promise<UploadUrlResult> {
    const bucket = this.configService.get<string>('storage.bucket');
    const region = this.configService.get<string>('storage.region');
    const accessKeyId = this.configService.get<string>('storage.accessKeyId');
    const secretAccessKey = this.configService.get<string>('storage.secretAccessKey');
    const endpoint = this.configService.get<string>('storage.endpoint');

    if (!bucket || !accessKeyId || !secretAccessKey) {
      throw new ServiceUnavailableException(
        '이미지 업로드 기능이 아직 설정되지 않았습니다. 스토리지 자격증명(.env)을 설정해주세요.',
      );
    }

    // 사용자가 보낸 파일명을 키로 그대로 사용하지 않고, 확장자만 추출해 새 UUID 키를 발급합니다.
    const rawExtension = fileName.split('.').pop() ?? '';
    const extension = SAFE_EXTENSION_PATTERN.test(rawExtension) ? rawExtension.toLowerCase() : '';
    const key = `products/${randomUUID()}${extension ? `.${extension}` : ''}`;

    // endpoint가 설정되면 Cloudflare R2 등 S3 호환 스토리지를 사용합니다.
    // (R2는 계정 단위 egress 비용이 없어 실제 AWS S3보다 소규모 쇼핑몰에 유리합니다)
    const client = new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
    });
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: fileSize,
    });
    const uploadUrl = await getSignedUrl(client, command, { expiresIn: UPLOAD_URL_EXPIRY_SECONDS });

    const publicBaseUrl = this.configService.get<string>('storage.publicBaseUrl');
    const fileUrl = publicBaseUrl
      ? `${publicBaseUrl.replace(/\/$/, '')}/${key}`
      : `https://${bucket}.s3.${region}.amazonaws.com/${key}`;

    return { uploadUrl, fileUrl, key };
  }
}
