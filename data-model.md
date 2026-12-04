# BusinessOS — Data Model (Firestore Baseline)

This is a proposed logical model. Confirm exact collection paths and field names against the implementation before coding integrations.

## 1. Tenant and identity

```text
users/{uid}
businesses/{businessId}
businesses/{businessId}/members/{uid}
```

`businesses/{businessId}`:
```json
{
  "name": "Example Store",
  "businessType": "kirana",
  "ownerUid": "firebase-auth-uid",
  "timezone": "Asia/Kolkata",
  "currency": "INR",
  "createdAt": "server timestamp",
  "updatedAt": "server timestamp"
}
```

Membership:
```json
{
  "uid": "firebase-auth-uid",
  "role": "owner",
  "status": "active",
  "createdAt": "server timestamp"
}
```

## 2. Suggested tenant-scoped collections

```text
businesses/{businessId}/customers/{customerId}
businesses/{businessId}/products/{productId}
businesses/{businessId}/orders/{orderId}
businesses/{businessId}/sales/{saleId}
businesses/{businessId}/payments/{paymentId}
businesses/{businessId}/auditEvents/{eventId}
businesses/{businessId}/whatsappContacts/{contactId}
businesses/{businessId}/processedWebhookEvents/{eventId}
```

Use server timestamps and stable document IDs. Avoid using a customer's phone number as the only document ID unless normalized and protected appropriately.

## 3. Product model

Common product fields:
```json
{
  "name": "Product name",
  "sku": "SKU-001",
  "categoryId": "category-id",
  "unit": "piece",
  "pricePaise": 12500,
  "active": true,
  "createdAt": "server timestamp",
  "updatedAt": "server timestamp"
}
```

Store INR money as integer paise, not floating-point rupees. Display rupees in the UI.

Kirana / stationery stock fields may include `quantityOnHand`, `reorderLevel` and `unit`. Clothing products should use a separate `variants` subcollection or structured variant records with `size`, `colour`, `sku`, `pricePaise` and `quantityOnHand`.

Do not apply product stock fields to gym memberships.

## 4. Order model

```json
{
  "channel": "whatsapp",
  "customerId": "customer-id",
  "status": "confirmed",
  "items": [
    {
      "productId": "product-id",
      "variantId": null,
      "nameSnapshot": "Rice",
      "quantity": 2,
      "unitPricePaise": 6500,
      "lineTotalPaise": 13000
    }
  ],
  "subtotalPaise": 13000,
  "totalPaise": 13000,
  "fulfilment": {
    "method": "pickup",
    "address": null
  },
  "idempotencyKey": "stable-request-key",
  "createdAt": "server timestamp",
  "updatedAt": "server timestamp"
}
```

The API must recalculate totals and revalidate stock at commit time. Never trust client- or Gemini-supplied totals.

Suggested order states: `draft`, `awaiting_confirmation`, `confirmed`, `preparing`, `ready`, `completed`, `cancelled`.

## 5. Gym-specific collections

```text
businesses/{businessId}/membershipPlans/{planId}
businesses/{businessId}/members/{memberId}
businesses/{businessId}/attendance/{attendanceId}
businesses/{businessId}/memberships/{membershipId}
```

Membership record should include `memberId`, `planId`, `startDate`, `endDate`, `status`, `amountPaise` and payment references. Attendance should include member, date/time and check-in source.

## 6. WhatsApp and audit data

Store provider event IDs and processing state for deduplication. Keep only the minimum customer data needed for the workflow. Set retention and deletion rules for message content.

Audit events should record important state changes (actor, action, entity type/id, timestamp), but must not store secrets or full payment credentials.

## 7. Indexes and consistency

Create indexes only for observed query patterns, such as:
- orders by `createdAt` descending;
- orders by `status` and `createdAt`;
- products by `active` and `name`;
- memberships by `status` and `endDate`.

Use Firestore transactions/batched writes for stock and order updates where required. Prevent stock from becoming negative unless the business explicitly supports backorders.
