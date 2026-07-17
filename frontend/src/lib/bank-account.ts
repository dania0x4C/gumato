export interface BankAccount {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export const isBankAccountConfigured = (
  bankAccount?: BankAccount | null,
): bankAccount is BankAccount =>
  Boolean(bankAccount?.bankName && bankAccount?.accountNumber && bankAccount?.accountHolder);
