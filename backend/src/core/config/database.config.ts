export interface DatabaseConfig {
  host: string;
  port: number;
  name: string;
  user: string;
  password: string;
}

export const databaseConfig = (): { database: DatabaseConfig } => ({
  database: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    name: process.env.DB_NAME ?? 'gumato',
    user: process.env.DB_USER ?? 'gumato',
    password: process.env.DB_PASSWORD ?? 'gumato',
  },
});
