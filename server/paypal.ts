import crypto from 'crypto';

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

let tokenCache: CachedToken | null = null;

function getBaseUrl(): string {
  return process.env.PAYPAL_MODE === 'live'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
}

export function isPaypalConfigured(): boolean {
  return Boolean(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET);
}

export async function getPaypalToken(): Promise<string> {
  if (!isPaypalConfigured()) {
    return 'sandbox-local-token';
  }
  if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) {
    return tokenCache.accessToken;
  }
  const auth = Buffer.from(
    `${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`
  ).toString('base64');

  const res = await fetch(`${getBaseUrl()}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) {
    throw new Error(`Error autenticando con PayPal: ${res.status}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  tokenCache = {
    accessToken: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return tokenCache.accessToken;
}

export async function createPaypalOrder(params: {
  amount: number;
  currency: string;
  referenceId: string;
  description: string;
  returnUrl: string;
  cancelUrl: string;
}): Promise<{ orderId: string; approvalUrl: string; sandboxSimulated: boolean }> {
  if (!isPaypalConfigured()) {
    const orderId = `PP-DEMO-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    return {
      orderId,
      approvalUrl: `${params.returnUrl}?token=${orderId}&simulated=true`,
      sandboxSimulated: true,
    };
  }
  const token = await getPaypalToken();
  const res = await fetch(`${getBaseUrl()}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: params.referenceId,
          description: params.description,
          amount: {
            currency_code: params.currency,
            value: params.amount.toFixed(2),
          },
        },
      ],
      application_context: {
        return_url: params.returnUrl,
        cancel_url: params.cancelUrl,
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`PayPal createOrder falló: ${res.status}`);
  }
  const data = (await res.json()) as {
    id: string;
    links: { rel: string; href: string }[];
  };
  const approval = data.links.find((l) => l.rel === 'approve')?.href || params.returnUrl;
  return { orderId: data.id, approvalUrl: approval, sandboxSimulated: false };
}

export async function capturePaypalOrder(orderId: string): Promise<{
  status: string;
  captureId: string;
}> {
  if (!isPaypalConfigured() || orderId.startsWith('PP-DEMO-')) {
    return {
      status: 'COMPLETED',
      captureId: `CAP-DEMO-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    };
  }
  const token = await getPaypalToken();
  const res = await fetch(`${getBaseUrl()}/v2/checkout/orders/${orderId}/capture`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`PayPal captureOrder falló: ${res.status}`);
  }
  const data = (await res.json()) as {
    status: string;
    purchase_units?: { payments?: { captures?: { id: string }[] } }[];
  };
  const captureId = data.purchase_units?.[0]?.payments?.captures?.[0]?.id || orderId;
  return { status: data.status, captureId };
}

export async function verifyPaypalWebhook(
  headers: Record<string, string | string[] | undefined>,
  body: unknown
): Promise<boolean> {
  if (!isPaypalConfigured() || !process.env.PAYPAL_WEBHOOK_ID) {
    return true;
  }
  const token = await getPaypalToken();
  const res = await fetch(`${getBaseUrl()}/v1/notifications/verify-webhook-signature`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      auth_algo: headers['paypal-auth-algo'],
      cert_url: headers['paypal-cert-url'],
      transmission_id: headers['paypal-transmission-id'],
      transmission_sig: headers['paypal-transmission-sig'],
      transmission_time: headers['paypal-transmission-time'],
      webhook_id: process.env.PAYPAL_WEBHOOK_ID,
      webhook_event: body,
    }),
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { verification_status: string };
  return data.verification_status === 'SUCCESS';
}
