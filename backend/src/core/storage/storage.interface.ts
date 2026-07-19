// 상품 이미지 등 파일 업로드는 AWS S3 presigned URL 방식을 사용합니다.
// 관리자 화면이 백엔드에서 발급받은 presigned URL로 S3에 직접 업로드하므로,
// 백엔드는 파일 바이너리를 직접 처리하지 않습니다.
export const STORAGE_SERVICE = 'STORAGE_SERVICE';

// 업로드 가능한 최대 크기(바이트). PutObjectCommand에 ContentLength로 서명해두면,
// 브라우저의 fetch()는 Content-Length 헤더를 실제 body 크기로 자동 설정하고 직접
// 덮어쓸 수 없으므로(Forbidden header), 서명 시점에 검증한 크기와 실제 업로드
// 크기가 어긋나면 S3가 서명 불일치로 거부합니다.
export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024;

export interface UploadUrlResult {
  uploadUrl: string;
  fileUrl: string;
  key: string;
}

export interface StorageService {
  createUploadUrl(
    fileName: string,
    contentType: string,
    fileSize: number,
  ): Promise<UploadUrlResult>;
}
