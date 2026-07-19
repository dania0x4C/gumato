import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { S3StorageService } from './s3-storage.service';

jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({})),
  PutObjectCommand: jest.fn().mockImplementation((input) => input),
}));
jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(),
}));

describe('S3StorageService', () => {
  const buildConfigService = (
    overrides: Record<string, string> = {},
  ): jest.Mocked<Pick<ConfigService, 'get'>> => {
    const values: Record<string, string> = {
      'storage.bucket': 'gumato-bucket',
      'storage.region': 'ap-northeast-2',
      'storage.accessKeyId': 'AKIA-TEST',
      'storage.secretAccessKey': 'secret',
      'storage.publicBaseUrl': '',
      'storage.endpoint': '',
      ...overrides,
    };
    return { get: jest.fn().mockImplementation((key: string) => values[key]) };
  };

  beforeEach(() => {
    (getSignedUrl as jest.Mock).mockReset().mockResolvedValue('https://signed-upload-url');
  });

  it('S3 자격증명이 설정되지 않으면 503 예외를 던진다', async () => {
    const configService = buildConfigService({ 'storage.bucket': '' });
    const service = new S3StorageService(configService as unknown as ConfigService);

    await expect(service.createUploadUrl('photo.png', 'image/png', 1024)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('설정이 있으면 presigned URL과 공개 파일 URL을 발급한다', async () => {
    const configService = buildConfigService();
    const service = new S3StorageService(configService as unknown as ConfigService);

    const result = await service.createUploadUrl('photo.png', 'image/png', 1024);

    expect(result.uploadUrl).toBe('https://signed-upload-url');
    expect(result.key).toMatch(/^products\/[0-9a-f-]+\.png$/);
    expect(result.fileUrl).toBe(
      `https://gumato-bucket.s3.ap-northeast-2.amazonaws.com/${result.key}`,
    );
  });

  it('안전하지 않은 파일명이 와도 확장자를 무시하고 UUID 키만 사용한다', async () => {
    const configService = buildConfigService();
    const service = new S3StorageService(configService as unknown as ConfigService);

    const result = await service.createUploadUrl('../../etc/passwd', 'image/png', 1024);

    expect(result.key).toMatch(/^products\/[0-9a-f-]+$/);
    expect(result.key).not.toContain('..');
    expect(result.key).not.toContain('etc/passwd');
  });

  it('커스텀 공개 도메인(publicBaseUrl)이 설정되면 이를 사용해 파일 URL을 만든다', async () => {
    const configService = buildConfigService({ 'storage.publicBaseUrl': 'https://cdn.gumato.kr/' });
    const service = new S3StorageService(configService as unknown as ConfigService);

    const result = await service.createUploadUrl('photo.png', 'image/png', 1024);

    expect(result.fileUrl).toBe(`https://cdn.gumato.kr/${result.key}`);
  });

  it('endpoint가 설정되면 Oracle/R2 같은 S3 호환 스토리지용으로 path-style 클라이언트를 만든다', async () => {
    const configService = buildConfigService({
      'storage.endpoint': 'https://ns.compat.objectstorage.ap-chuncheon-1.oraclecloud.com',
    });
    const service = new S3StorageService(configService as unknown as ConfigService);

    await service.createUploadUrl('photo.png', 'image/png', 1024);

    expect(S3Client).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: 'https://ns.compat.objectstorage.ap-chuncheon-1.oraclecloud.com',
        forcePathStyle: true,
      }),
    );
  });

  it('요청받은 파일 크기를 ContentLength로 서명해, 실제 업로드가 다른 크기면 S3가 거부하도록 한다', async () => {
    const configService = buildConfigService();
    const service = new S3StorageService(configService as unknown as ConfigService);

    const result = await service.createUploadUrl('photo.png', 'image/png', 2048);

    // PutObjectCommand는 이 파일에서 (input) => input으로 모킹되어 있어, getSignedUrl에
    // 전달된 커맨드 객체를 그대로 검사할 수 있습니다.
    expect(getSignedUrl).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ContentLength: 2048 }),
      expect.anything(),
    );
    expect(result.uploadUrl).toBe('https://signed-upload-url');
  });

  it('endpoint가 비어있으면 실제 AWS S3용 클라이언트를 만든다 (endpoint 옵션 없음)', async () => {
    const configService = buildConfigService();
    const service = new S3StorageService(configService as unknown as ConfigService);

    await service.createUploadUrl('photo.png', 'image/png', 1024);

    expect(S3Client).toHaveBeenCalledWith(
      expect.not.objectContaining({ endpoint: expect.anything() }),
    );
  });
});
