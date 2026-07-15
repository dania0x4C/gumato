export interface BankConfig {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export const bankConfig = (): { bank: BankConfig } => ({
  bank: {
    bankName: process.env.BANK_NAME ?? '',
    accountNumber: process.env.BANK_ACCOUNT_NUMBER ?? '',
    accountHolder: process.env.BANK_ACCOUNT_HOLDER ?? '',
  },
});
