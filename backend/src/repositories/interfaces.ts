import type {
  AIChatMessageRecord,
  AuditEventRecord,
  BulkOrderRecord,
  BusinessMembership,
  BusinessRecord,
  BusinessType,
  ClothingCustomerRecord,
  ConversationStateRecord,
  GymLeadRecord,
  GymMemberRecord,
  GymPaymentRecord,
  GymPlanRecord,
  MemberRole,
  NotificationRecord,
  ProductRecord,
  PurchaseInvoiceRecord,
  QuoteRecord,
  ReceiptTemplateRecord,
  SaleOrderRecord,
  UdhaarCustomerRecord,
  UserRecord,
  WhatsAppMessageRecord,
  WhatsAppOrderRecord,
} from '../types/domain';

export interface CreateBusinessInput {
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
}

export interface DataStore {
  // Auth & Users
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(user: Omit<UserRecord, 'createdAt' | 'updatedAt'>): Promise<UserRecord>;
  isTokenRevoked(jti: string): Promise<boolean>;
  revokeToken(jti: string, expiresAt: string): Promise<void>;

  // Businesses & Memberships
  listBusinessesForUser(userId: string): Promise<Array<{ business: BusinessRecord; role: MemberRole }>>;
  getBusinessById(businessId: string): Promise<BusinessRecord | null>;
  getBusinessByPhoneNumberId(phoneNumberId: string): Promise<BusinessRecord | null>;
  getMembership(businessId: string, userId: string): Promise<BusinessMembership | null>;
  createBusinessWithOwner(input: CreateBusinessInput): Promise<BusinessRecord>;
  updateBusiness(businessId: string, patch: Partial<Pick<BusinessRecord, 'businessName' | 'ownerName' | 'phone' | 'city' | 'address' | 'gstin' | 'upiId' | 'features' | 'defaultTemplateId'>>): Promise<BusinessRecord | null>;

  // Products & Catalogue
  listProducts(businessId: string, opts?: { q?: string; category?: string; activeOnly?: boolean; lowStockOnly?: boolean }): Promise<ProductRecord[]>;
  getProduct(businessId: string, productId: string): Promise<ProductRecord | null>;
  upsertProduct(businessId: string, product: Omit<ProductRecord, 'businessId' | 'createdAt' | 'updatedAt'>): Promise<ProductRecord>;
  deleteProduct(businessId: string, productId: string): Promise<boolean>;

  // Quotes & Orders / Billing
  createQuote(quote: Omit<QuoteRecord, 'createdAt'>): Promise<QuoteRecord>;
  getQuote(businessId: string, quoteId: string): Promise<QuoteRecord | null>;
  listOrders(businessId: string, opts?: { status?: string; limit?: number }): Promise<SaleOrderRecord[]>;
  getOrder(businessId: string, orderId: string): Promise<SaleOrderRecord | null>;
  getOrderByIdempotencyKey(businessId: string, idempotencyKey: string): Promise<SaleOrderRecord | null>;
  commitPosSale(params: {
    businessId: string;
    orderId: string;
    billNo: string;
    customerName: string;
    customerPhone: string;
    paymentMethod: 'Cash' | 'UPI' | 'Credit-Udhaar' | 'Card';
    discountPaise: number;
    items: Array<{ productId: string; variantId?: string | null; qty: number }>;
    idempotencyKey?: string | null;
  }): Promise<SaleOrderRecord>;
  commitQuoteOrder(params: {
    businessId: string;
    quoteId: string;
    orderId: string;
    billNo: string;
    idempotencyKey: string;
    fulfilmentMethod: 'pickup' | 'delivery';
    fulfilmentAddress?: string | null;
  }): Promise<SaleOrderRecord>;

  // Customers (shared + clothing CRM + udhaar)
  findOrCreateCustomer(businessId: string, phoneE164: string, name?: string, source?: string): Promise<{ customerId: string; phoneE164: string; name: string; createdAt: string; isNew: boolean }>;

  // Udhaar (Kirana)
  listUdhaarCustomers(businessId: string): Promise<UdhaarCustomerRecord[]>;
  createUdhaarCustomer(businessId: string, data: { id: string; name: string; phone: string; area: string; balancePaise: number; dueDate: string }): Promise<UdhaarCustomerRecord>;
  recordUdhaarPayment(businessId: string, customerId: string, amountPaise: number): Promise<UdhaarCustomerRecord | null>;

  // Purchases
  listPurchases(businessId: string): Promise<PurchaseInvoiceRecord[]>;
  createPurchaseAndUpdateStock(businessId: string, data: {
    id: string;
    invoiceNo: string;
    supplierName: string;
    date: string;
    items: Array<{ id: string; name: string; qty: number; unit: string; price: number; confidence: number }>;
    totalAmountPaise: number;
  }): Promise<PurchaseInvoiceRecord>;

  // WhatsApp Orders & Messages
  listWhatsAppOrders(businessId: string): Promise<WhatsAppOrderRecord[]>;
  updateWhatsAppOrderStatus(businessId: string, orderId: string, status: WhatsAppOrderRecord['status']): Promise<WhatsAppOrderRecord | null>;
  addWhatsAppMessage(businessId: string, orderId: string, msg: Omit<WhatsAppMessageRecord, 'orderId' | 'createdAt'>): Promise<WhatsAppMessageRecord | null>;

  // Clothing Customers
  listClothingCustomers(businessId: string): Promise<ClothingCustomerRecord[]>;
  createClothingCustomer(businessId: string, data: Omit<ClothingCustomerRecord, 'businessId' | 'createdAt' | 'updatedAt'>): Promise<ClothingCustomerRecord>;

  // Stationery Bulk Orders
  listBulkOrders(businessId: string): Promise<BulkOrderRecord[]>;
  createBulkOrder(businessId: string, data: Omit<BulkOrderRecord, 'businessId' | 'createdAt' | 'updatedAt'>): Promise<BulkOrderRecord>;
  updateBulkOrderStage(businessId: string, orderId: string, stage: BulkOrderRecord['stage']): Promise<BulkOrderRecord | null>;

  // Gym
  listGymPlans(businessId: string, activeOnly?: boolean): Promise<GymPlanRecord[]>;
  updateGymPlanPrice(businessId: string, planId: string, pricePaise: number): Promise<GymPlanRecord | null>;
  listGymMembers(businessId: string): Promise<GymMemberRecord[]>;
  createGymMember(businessId: string, data: Omit<GymMemberRecord, 'businessId' | 'createdAt' | 'updatedAt'>): Promise<GymMemberRecord>;
  checkInGymMember(businessId: string, memberId: string, timeStr: string, source?: 'staff' | 'member_qr' | 'admin'): Promise<GymMemberRecord | null>;
  getGymAttendanceHeatmap(businessId: string): Promise<Array<{ slot: string; Mon: number; Tue: number; Wed: number; Thu: number; Fri: number; Sat: number; Sun: number }>>;
  listGymPayments(businessId: string): Promise<GymPaymentRecord[]>;
  createGymPayment(businessId: string, data: Omit<GymPaymentRecord, 'businessId' | 'createdAt'>): Promise<GymPaymentRecord>;
  renewGymMember(businessId: string, memberId: string, paymentId: string, receiptNo: string): Promise<{ member: GymMemberRecord; payment: GymPaymentRecord } | null>;
  createGymLead(businessId: string, data: Omit<GymLeadRecord, 'businessId' | 'createdAt'>): Promise<GymLeadRecord>;

  // Receipt Templates
  listReceiptTemplates(businessId: string, businessType?: BusinessType): Promise<ReceiptTemplateRecord[]>;
  createReceiptTemplate(businessId: string, data: Omit<ReceiptTemplateRecord, 'businessId' | 'createdAt' | 'updatedAt'>, makeDefault?: boolean): Promise<ReceiptTemplateRecord>;
  updateReceiptTemplate(businessId: string, templateId: string, patch: Partial<Pick<ReceiptTemplateRecord, 'name' | 'paperSize' | 'configJson'>>): Promise<ReceiptTemplateRecord | null>;
  duplicateReceiptTemplate(businessId: string, templateId: string, newId: string): Promise<ReceiptTemplateRecord | null>;
  deleteReceiptTemplate(businessId: string, templateId: string): Promise<{ deleted: boolean; nextDefaultId: string | null }>;

  // AI Chat Messages & Notifications
  listAiMessages(businessId: string): Promise<AIChatMessageRecord[]>;
  addAiMessage(businessId: string, msg: Omit<AIChatMessageRecord, 'businessId' | 'createdAt'>): Promise<AIChatMessageRecord>;
  listNotifications(businessId: string): Promise<NotificationRecord[]>;
  markAllNotificationsRead(businessId: string): Promise<void>;

  // Conversations & Webhooks & Audit
  getConversationState(businessId: string, customerPhone: string): Promise<ConversationStateRecord | null>;
  upsertConversationState(state: Omit<ConversationStateRecord, 'updatedAt'>): Promise<ConversationStateRecord>;
  isWebhookProcessed(eventId: string): Promise<boolean>;
  markWebhookProcessed(eventId: string, provider: string, businessId?: string | null): Promise<void>;
  logAuditEvent(event: Omit<AuditEventRecord, 'createdAt'>): Promise<void>;
}
