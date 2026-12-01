# Payment adapter expansion

Use sandbox accounts and synthetic tenants only. Keep credentials and OAuth token resolution
server-side. Use the SDK payments service for order/refund reservations and permissions.
For PayPal, create PayPalAdapter({ store, accessToken, authorizeCapture }) and configure the SDK
with the same store, providers.payments and payments: { enabled: true, provider: 'paypal' }.
Use the PayPal hosted checkout UI for buyer approval. Invoke captureOrder with the verified actor
and mapped order ID from a trusted authenticated route; the host must check billing permission.
Capture records a durable one-use claim before issuing a provider mutation; an ambiguous result
is reconciled with provider reads, never blindly resubmitted. Reconcile a completed capture via
sdk.payments.reconcilePayment. Refunds use the SDK's existing amount reservations. The adapter
supports an explicit currency subset and one final capture per order. The host owns tax/pricing,
consent, account mapping, OAuth renewal, and any webhook integration. No live credentials used.

For Razorpay, import RazorpayAdapter or RazorpayWebhookAdapter from payments/razorpay; these are
the SDK classes, not new engines. The capture reconciliation checks provider order receipt and
tenant notes, amount/currency, captured status and local mapping before changing the ledger.
Historical orders lacking tenant notes fail closed. Existing HMAC webhook verification remains.

Acceptance: sandbox buyer approval/capture, exact amount and tenant matching, refund bounds,
provider rejection, ambiguous response, duplicate event and restart recovery. No provider payment
should be enabled in production until signed webhooks, operator recovery and accounting review
are complete. No real transactions were initiated by this implementation.
