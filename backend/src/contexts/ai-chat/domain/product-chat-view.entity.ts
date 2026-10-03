import { ViewColumn, ViewEntity } from 'typeorm';

// product_chat_view(backend/docker/mysql-init/01-ai-readonly.sh)를 매핑하는 읽기 전용 엔티티입니다.
// costPrice/stock 등 내부용 필드는 이 VIEW 자체에 없어 여기서도 접근할 수 없습니다.
@ViewEntity({ name: 'product_chat_view', synchronize: false })
export class ProductChatView {
  @ViewColumn()
  id: string;

  @ViewColumn()
  name: string;

  @ViewColumn()
  description: string;

  @ViewColumn()
  category: string;

  @ViewColumn()
  origin: string | null;

  @ViewColumn()
  storageMethod: string | null;

  @ViewColumn()
  price: number;

  @ViewColumn()
  imageUrl: string | null;
}
