export interface StorageConfig {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string;
  // Cloudflare R2 등 S3 호환 스토리지를 쓸 때만 설정합니다. 비워두면 실제 AWS S3를 사용합니다.
  endpoint: string;
}

export const storageConfig = (): { storage: StorageConfig } => ({
  storage: {
    bucket: process.env.AWS_S3_BUCKET ?? '',
    region: process.env.AWS_REGION ?? 'ap-northeast-2',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? '',
    publicBaseUrl: process.env.AWS_S3_PUBLIC_BASE_URL ?? '',
    endpoint: process.env.AWS_S3_ENDPOINT ?? '',
  },
});
