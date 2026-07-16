export interface InventoryConfig {
  lowStockThreshold: number;
}

export const inventoryConfig = (): { inventory: InventoryConfig } => ({
  inventory: {
    lowStockThreshold: Number(process.env.LOW_STOCK_THRESHOLD ?? 5),
  },
});
