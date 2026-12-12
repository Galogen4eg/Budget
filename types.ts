

export type TransactionType = 'income' | 'expense';
// An internal transfer retains its original cash-flow direction for the main ledger.
// Explicit scope is required; ordinary historical savings/goal rows are not migrated.
export type SavingsAccountScope = 'shared' | 'personal';
export interface SavingsAccountOpening {
  amount: number;
  /** Recorded balance immediately BEFORE operations on this local calendar day. */
  date: string;
}

export interface Transaction {
  id: string;
  amount: number;
  type: TransactionType;
  category: string;
  subcategory?: string;
  payee?: string;
  memberId: string;
  userId?: string;
  note: string;
  date: string;
  rawNote?: string;
  projectId?: string; // Link to a project
  linkedGoalId?: string; // Explicit link to a savings goal
  externalSavingsConfirmed?: boolean; // Explicitly reviewed historical bank transfer without a Terra goal
  savingsAccountScope?: SavingsAccountScope; // Explicit internal transfer, never an inferred goal link
  linkedExpenseId?: string; // Explicit link to a mandatory expense
  linkedDebtId?: string; // Explicit link to a debt item
}

export interface LearnedRule {
  id: string;
  keyword: string;
  keywords?: string[];
  cleanName?: string;
  categoryId: string;
  subCategoryId?: string;
  subcategory?: string;
  payee?: string;
  pattern?: string;
  confidence?: number;
  exactMatch?: boolean;
}

export interface AIKnowledgeItem {
  id: string;
  text: string;
  addedDate: string;
}

export interface FamilyMember {
  id: string;
  userId?: string | null;
  name: string;
  email?: string | null; // Email for invitation
  color: string;
  avatar?: string | null;
  isAdmin?: boolean;
}

export interface SavingsGoal {
  id: string;
  memberId?: string; // Legacy shared goals remain unassigned
  title: string;
  targetAmount: number;
  currentAmount: number;
  icon: string;
  color: string;
}

export interface ShoppingItem {
  id: string;
  title: string;
  amount?: string;
  unit: 'шт' | 'кг' | 'уп' | 'л' | 'г' | 'бут' | string;
  estimatedPrice?: number;
  completed?: boolean;
  /** Timestamp of the latest confirmed purchase; null after restoring the item. */
  completedAt?: number | null;
  memberId: string;
  userId?: string;
  priority: 'low' | 'medium' | 'high';
  category: string;
  note?: string;
}

export interface WishlistItem {
  id: string;
  title: string;
  price?: number;
  currency: string;
  url?: string;
  imageUrl?: string;
  ownerId: string;
  reservedBy?: string;
  priority: 'low' | 'medium' | 'high';
  createdAt: string;
}

export interface Subscription {
  id: string;
  memberId?: string; // Legacy subscriptions need explicit ownership before personal mode.
  name: string;
  amount: number;
  currency: string;
  billingCycle: string;
  nextPaymentDate: string;
  category: string;
  icon: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface FamilyEvent {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  duration?: number;
  memberIds: string[];
  userId?: string;
  isTemplate?: boolean;
  checklist?: ChecklistItem[];
  reminders?: number[];
  kind?: 'event' | 'task';
  completed?: boolean;
  completedAt?: string;
  recurrence?: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  recurrenceUntil?: string;
  recurrenceExceptions?: string[];
  /** Derived occurrence fields; normal saved series should omit these. */
  seriesId?: string;
  occurrenceDate?: string;
  linkedExpenseId?: string;
}

export interface Reminder {
  id: string;
  text: string;
  targetTime: number; // Timestamp
  createdAt: number;
}

export interface Debt {
  id: string;
  memberId?: string; // Legacy shared debts remain unassigned
  name: string;
  totalAmount: number;
  currentBalance: number;
  interestRate?: number;
  minPayment?: number;
  color: string;
  
  // Extended fields for Smart Debt
  strategy?: 'fixed' | 'flexible' | 'manual'; // Type A or Type B
  paymentDay?: number; // For Fixed: Day of month (1-31)
  monthlyPayment?: number;
  dueDate?: string; // Next specific due date (computed or manual)
  finalClosingDate?: string; // For Flexible: Target date
  
  paidThisMonth?: boolean;
  manualPaymentAdjustment?: {month: string; amount: number; balanceAfter: number} | null;
  notifyBefore?: number;
  notifyIfOverdue?: boolean;
  channels?: string[];
  linkedExpenseId?: string | null;
}

export interface ProjectExpense {
  id: string;
  title: string;
  amount: number;
  date: string;
  memberId: string;
}

export interface Project {
  id: string;
  title: string;
  description?: string;
  totalBudget: number;
  currency: string;
  status: 'active' | 'completed' | 'paused';
  startDate: string;
  endDate?: string;
  color: string;
  icon: string;
  expenses: ProjectExpense[];
}

export interface PantryItem {
  id: string;
  title: string;
  amount: string;
  unit: string;
  category: string;
  expiryDate?: string;
  addedDate: string;
}

export interface MeterReading {
  id: string;
  type: 'water_hot' | 'water_cold' | 'electricity' | 'gas';
  value: number;
  date: string;
  prevValue?: number;
}

export interface LoyaltyCard {
  id: string;
  name: string;
  number: string;
  color: string;
  icon: string;
  barcodeFormat?: 'qr' | 'aztec' | 'code128' | 'ean13' | 'ean8' | 'other'; // Enhanced barcode support
  category?: string;
  balance?: string;
  discount?: string;
  note?: string;
  subtitle?: string;
}

export type MandatoryExpenseType = 'regular' | 'debt';

export interface MandatoryExpense {
  id: string;
  name: string;
  amount: number;
  day: number; // Day of the month (1-31)
  remind: boolean;
  keywords?: string[];
  memberId?: string | null;
  expenseType?: MandatoryExpenseType;
  linkedDebtId?: string | null;
}

export interface WidgetConfig {
  id: string;
  overviewOrder?: number; // Personal display order, independent of financial data
  budgetMobileOrder?: number;
  budgetDesktopOrder?: number;
  budgetColumn?: 'main'|'aside';
  isVisible: boolean;
  mobile: { colSpan: number; rowSpan: number };
  desktop: { colSpan: number; rowSpan: number };
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  date: string;
  type: 'info' | 'warning' | 'success' | 'error';
  isRead: boolean;
  target?: { kind: 'plan-event'; eventId: string; date: string };
}

export interface FeedbackItem {
  id: string;
  comment: string;
  elementTag: string; // e.g. "BUTTON"
  elementClass: string;
  screenshot?: string; // Base64 screenshot
  timestamp: string;
  status: 'open' | 'fixed';
  path: string; // Current URL path
}

export interface AppSettings {
  familyName: string;
  currency: string;
  startOfMonthDay: number;
  privacyMode: boolean;
  theme: 'light' | 'dark' | 'system'; // New Theme property
  savingsRate: number; // PERSISTED SAVINGS RATE
  
  // New: Store API Key in settings
  geminiApiKey?: string;

  widgets: WidgetConfig[]; 
  
  isPinEnabled: boolean;
  pinCode?: string; // Stored PIN
  
  enabledTabs: string[];
  startTab?: string;
  enabledServices: string[];
  defaultBudgetMode: 'personal' | 'family'; 

  telegramBotToken?: string;
  telegramChatId?: string;
  telegramApiUrl?: string;
  telegramState?: {
    lastShoppingMessageId: number;
    lastShoppingDate: string;
    binding?: string;
    digest?: string;
    lease?: { owner: string; until: number };
  };
  autoSendEventsToTelegram: boolean;
  
  // Push Notifications
  pushEnabled: boolean;
  fcmToken?: string;

  eventTemplate?: string;
  shoppingTemplate?: string;
  
  dayStartHour: number;
  dayEndHour: number;
  
  initialBalance: number;
  initialBalanceDate?: string;
  savingsAccountOpening?: SavingsAccountOpening | null;
  personalSavingsAccountOpening?: SavingsAccountOpening | null;
  personalInitialBalance?: number;
  personalInitialBalanceDate?: string;
  personalSavingsRate?: number;
  personalMonthlyBudget?: number;
  personalCategoryBudgets?: Record<string,number>;
  personalIgnoredDuplicatePairs?: string[];
  personalEnableSmartReserve?: boolean;
  personalStartOfMonthDay?: number;
  personalMandatoryExpenses?: MandatoryExpense[];
  personalManualPaidExpenses?: Record<string,string[]>;
  personalManualReservedAmount?: number;
  targetMonthlyBudget?: number;
  categoryBudgets?: Record<string, number>;
  salaryDates: number[];
  mandatoryExpenses: MandatoryExpense[];
  enableSmartReserve?: boolean; // Toggle for deducting mandatory expenses from budget
  
  // New: Manual control over reserve
  manualReservedAmount?: number; 
  // Map of "YYYY-MM" -> [expenseId1, expenseId2] (Paid manually)
  manualPaidExpenses?: Record<string, string[]>;

  // Stores IDs of transaction pairs marked as "Not a duplicate"
  // Format: "id1_id2" (sorted alphabetically)
  ignoredDuplicatePairs?: string[];

  // Debugging & Development
  showFeedbackTool?: boolean;

  alfaMapping: {
    date: string;
    time: string;
    amount: string;
    category: string;
    note: string;
  };
}

export interface Category {
  id: string;
  label: string;
  icon: string;
  color: string;
  isCustom?: boolean;
  parentId?: string;
  transactionType?: TransactionType;
}

export enum Type {
  TYPE_UNSPECIFIED = 'TYPE_UNSPECIFIED',
  STRING = 'STRING',
  NUMBER = 'NUMBER',
  INTEGER = 'INTEGER',
  BOOLEAN = 'BOOLEAN',
  ARRAY = 'ARRAY',
  OBJECT = 'OBJECT',
  NULL = 'NULL',
}