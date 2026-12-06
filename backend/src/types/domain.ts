export type BusinessType = 'kirana' | 'clothing' | 'stationery' | 'gym';

export type MemberRole = 'owner' | 'manager' | 'staff' | 'viewer';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  phone: string;
  passwordHash: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  phone: string;
  isDemo: boolean;
  createdAt: string;
}

export interface BusinessRecord {
  id: string;
  businessName: string;
  ownerName: string;
  ownerUid: string;
  phone: string;
  city: string;
  address: string;
  gstin: string;
  upiId: string;
  businessType: BusinessType;
  features: Record<string, boolean>;
  defaultTemplateId: string;
  phoneNumberId?: string | null;
  timezone: string;
  currency: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessMembership {
  businessId: string;
  userId: string;
  role: MemberRole;
  status: 'active' | 'invited' | 'suspended';
  createdAt: string;
}

export interface ClothingVariantRecord {
  id: string;
  productId: string;
  businessId: string;
  size: 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'Free';
  colour: string;
  colourHex: string;
  sku?: string;
  pricePaise?: number | null;
  stock: number;
  active: boolean;
}

export interface ProductRecord {
  id: string;
  businessId: string;
  name: string;
  category: string;
  brand?: string;
  sku?: string;
  unit: string;
  pricePaise: number;
  stock: number;
  reorderLevel: number;
  emoji?: string;
  searchAliases?: string[];
  active: boolean;
  variants?: ClothingVariantRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface SaleOrderItemRecord {
  productId: string;
  variantId?: string | null;
  nameSnapshot: string;
  unit: string;
  qty: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  size?: string | null;
  colour?: string | null;
}

export interface SaleOrderRecord {
  id: string;
  businessId: string;
  billNo: string;
  customerId?: string | null;
  customerName: string;
  customerPhone: string;
  channel: 'pos' | 'whatsapp' | 'telegram';
  paymentMethod: 'Cash' | 'UPI' | 'Credit-Udhaar' | 'Card';
  status: 'draft' | 'awaiting_confirmation' | 'confirmed' | 'preparing' | 'ready' | 'completed' | 'cancelled' | 'Paid' | 'Pending' | 'Credit';
  items: SaleOrderItemRecord[];
  subtotalPaise: number;
  discountPaise: number;
  gstPaise: number;
  totalPaise: number;
  paidPaise: number;
  balancePaise: number;
  fulfilmentMethod?: 'pickup' | 'delivery' | 'counter';
  fulfilmentAddress?: string | null;
  idempotencyKey?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuoteRecord {
  id: string;
  businessId: string;
  channel: 'whatsapp' | 'telegram' | 'pos';
  customerPhone: string;
  customerName?: string;
  items: Array<{
    productId: string;
    productName: string;
    variantId: string | null;
    size: string | null;
    colour: string | null;
    quantity: number;
    unit: string;
    unitPricePaise: number;
    lineTotalPaise: number;
    availableStock: number;
    inStock: boolean;
  }>;
  subtotalPaise: number;
  totalPaise: number;
  clarificationsRequired: Array<{
    productId?: string;
    query?: string;
    reason: 'ambiguous' | 'out_of_stock' | 'missing_variant' | 'not_found';
    message: string;
    options?: Array<{ productId: string; name: string; variantId?: string; size?: string; colour?: string }>;
  }>;
  status: 'open' | 'committed' | 'expired';
  validUntil: string;
  createdAt: string;
}

export interface UdhaarCustomerRecord {
  id: string;
  businessId: string;
  name: string;
  phone: string;
  area: string;
  balancePaise: number;
  lastPaymentDate: string;
  lastPaymentAmountPaise: number;
  dueDate: string;
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseInvoiceRecord {
  id: string;
  businessId: string;
  invoiceNo: string;
  supplierName: string;
  date: string;
  itemsCount: number;
  totalAmountPaise: number;
  status: 'Received' | 'Pending';
  itemsJson?: Array<{ id: string; name: string; qty: number; unit: string; price: number; confidence: number }>;
  createdAt: string;
}

export interface WhatsAppMessageRecord {
  id: string;
  orderId: string;
  sender: 'customer' | 'shop';
  text: string;
  time: string;
  createdAt: string;
}

export interface WhatsAppOrderRecord {
  id: string;
  businessId: string;
  customerName: string;
  phone: string;
  itemsSummary: string;
  totalPaise: number;
  deliveryType: 'Home Delivery' | 'Store Pickup';
  status: 'Pending' | 'Confirmed' | 'Delivered' | 'Rejected';
  time: string;
  messages: WhatsAppMessageRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface ClothingCustomerRecord {
  id: string;
  businessId: string;
  name: string;
  phone: string;
  totalSpendPaise: number;
  visits: number;
  lastVisit: string;
  preferredSize: string;
  createdAt: string;
  updatedAt: string;
}

export interface BulkOrderRecord {
  id: string;
  businessId: string;
  orgName: string;
  contactPerson: string;
  phone: string;
  itemCount: number;
  summary: string;
  totalValuePaise: number;
  dueDate: string;
  stage: 'Pending' | 'Ready' | 'Delivered';
  createdAt: string;
  updatedAt: string;
}

export interface GymPlanRecord {
  id: string;
  businessId: string;
  name: string;
  durationLabel: string;
  durationMonths: number;
  durationUnit: 'day' | 'week' | 'month' | 'year';
  durationValue: number;
  pricePaise: number;
  activeMembers: number;
  features: string[];
  popular: boolean;
  active: boolean;
  updatedAt: string;
}

export interface GymMemberRecord {
  id: string;
  businessId: string;
  name: string;
  phone: string;
  planId: string;
  planName: string;
  startDate: string;
  expiryDate: string;
  daysRemaining: number;
  status: 'Active' | 'Expiring Soon' | 'Expired';
  checkedInToday: boolean;
  checkInTime?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GymAttendanceRecord {
  id: string;
  businessId: string;
  memberId: string;
  checkInDate: string;
  checkInTime: string;
  source: 'staff' | 'member_qr' | 'admin';
  createdAt: string;
}

export interface GymPaymentRecord {
  id: string;
  businessId: string;
  receiptNo: string;
  memberId: string;
  memberName: string;
  memberPhone: string;
  planName: string;
  validity: string;
  amountPaise: number;
  method: 'UPI' | 'Cash' | 'Card';
  date: string;
  status: 'Paid' | 'Pending';
  createdAt: string;
}

export interface GymLeadRecord {
  id: string;
  businessId: string;
  channel: string;
  customerPhone: string;
  customerName: string;
  planId: string;
  status: 'pending' | 'contacted' | 'converted';
  createdAt: string;
}

export interface ReceiptTemplateRecord {
  id: string;
  businessId: string;
  businessType: BusinessType;
  name: string;
  source: 'built-in' | 'scanned';
  paperSize: '58mm' | '80mm' | 'A5' | 'A4';
  configJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AIChatMessageRecord {
  id: string;
  businessId: string;
  role: 'user' | 'assistant';
  text: string;
  time: string;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  businessId: string;
  businessType: BusinessType;
  title: string;
  detail: string;
  time: string;
  read: boolean;
  createdAt: string;
}

export interface ConversationStateRecord {
  businessId: string;
  customerPhone: string;
  conversationState: string;
  intent: string | null;
  draftQuoteId: string | null;
  collectedItems: unknown[];
  missingInformation: string[];
  lastProcessedMessageId: string | null;
  updatedAt: string;
}

export interface AuditEventRecord {
  id: string;
  businessId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  metadataJson?: Record<string, unknown>;
  createdAt: string;
}
