// 상품 이미지 등 파일 업로드는 AWS S3 presigned URL 방식을 사용합니다.
// 관리자 화면이 백엔드에서 발급받은 presigned URL로 S3에 직접 업로드하므로,
// 백엔드는 파일 바이너리를 직접 처리하지 않습니다.
export const STORAGE_SERVICE = 'STORAGE_SERVICE';

export interface UploadUrlResult {
  uploadUrl: string;
  fileUrl: string;
  key: string;
}

export interface StorageService {
  createUploadUrl(fileName: string, contentType: string): Promise<UploadUrlResult>;
}
