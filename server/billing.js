// Grab the product's configured price. The newest active price may be a
// complimentary offer that should never be used by the regular checkout.
export function lifetimePrice(product) {
  const price = product?.default_price;
  if (!product?.active || !price?.active || price.type !== 'one_time' ||
      price.currency !== 'usd' || price.unit_amount !== 1900 || !price.id) {
    throw new Error('The lifetime price does not match the advertised offer.');
  }
  return price.id;
}

// Stripe uses separate catalogs for test and live payments.
export function billingProducts(live) {
  return live
    ? { lifetime: 'prod_UGYUE7w5chpDkg', legacy: 'prod_U3PGnxfiqmjNPA' }
    : { lifetime: 'prod_Vs1HEmSByV6eVn', legacy: 'prod_U3PBhroAvfx3R5' };
}
const idOf = value => typeof value === 'string' ? value : value?.id;

export function hasPremium(user) {
  return String(user.publicMetadata?.premium).toLowerCase() === 'true' ||
    (Array.isArray(user.features) && user.features.some(f => f === 'premium' || f?.key === 'premium'));
}

export function verifiedEmail(user) {
  const primary = user.primaryEmailAddress;
  return primary?.verification?.status === 'verified' ? primary.emailAddress : null;
}

export function siteOrigin(req) {
  if (process.env.VERCEL_ENV === 'production') return 'https://www.sat-tricks.com';
  if (process.env.VERCEL_URL) return 'https://' + process.env.VERCEL_URL;
  const host = req.headers.host || '';
  return /^localhost(:\d+)?$/.test(host) ? 'http://' + host : 'https://www.sat-tricks.com';
}

async function verifiedUser(clerk, email) {
  if (!email) throw new Error('Missing checkout email');
  const result = await clerk.users.getUserList({ emailAddress: [email] });
  const matches = result.data.filter(u => u.emailAddresses.some(a =>
    a.emailAddress.toLowerCase() === email.toLowerCase() && a.verification?.status === 'verified'));
  if (matches.length !== 1) throw new Error('Unable to assign checkout to a verified account');
  return matches[0];
}

// The webhook handler verifies the Stripe signature before calling this function.
// Keep unrecognized products and old subscriptions away from lifetime grants.
export async function syncBilling(event, stripe, clerk) {
  const item = event.data.object;
  const products = billingProducts(event.livemode);
  if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) {
    if (item.mode !== 'payment' || !['paid', 'no_payment_required'].includes(item.payment_status)) return;
    const lines = await stripe.checkout.sessions.listLineItems(item.id, { limit: 100 });
    if (!lines.data.some(line => idOf(line.price?.product) === products.lifetime)) return;
    // Only our authenticated Checkout endpoint can set this metadata. Existing
    // Payment Links have no such binding and use the verified buyer email.
    const accountId = item.metadata?.clerk_user_id;
    const user = accountId
      ? await clerk.users.getUser(accountId)
      : await verifiedUser(clerk, item.customer_email || item.customer_details?.email);
    if (user.privateMetadata?.lifetimeCheckoutId === item.id) return;
    const publicMetadata = {
      premium: true,
      subscriptionStatus: 'lifetime',
      subscribedAt: new Date(event.created * 1000).toISOString(),
      stripeSubscriptionId: null,
    };
    if (item.customer) publicMetadata.stripeCustomerId = idOf(item.customer);
    await clerk.users.updateUserMetadata(user.id, { publicMetadata, privateMetadata: { lifetimeCheckoutId: item.id } });
    return;
  }

  if (!['customer.subscription.created', 'customer.subscription.updated',
        'customer.subscription.deleted'].includes(event.type)) return;
  if (!item.items?.data.some(line => idOf(line.price?.product) === products.legacy)) return;
  // Stripe can retry events out of order. Read the current status, and never
  // revoke an unrelated grant when a historical subscription ends.
  const sub = event.type === 'customer.subscription.deleted' ? item : await stripe.subscriptions.retrieve(item.id);
  const customer = await stripe.customers.retrieve(idOf(sub.customer));
  if (customer.deleted || !customer.email) return;
  const user = await verifiedUser(clerk, customer.email);
  const metadata = user.publicMetadata || {};
  if (metadata.subscriptionStatus === 'lifetime' || user.privateMetadata?.lifetimeCheckoutId ||
      (hasPremium(user) && !metadata.stripeSubscriptionId)) return;
  const active = ['active', 'trialing'].includes(sub.status);
  if (!active && metadata.stripeSubscriptionId !== sub.id) return;
  if (metadata.stripeSubscriptionId && metadata.stripeSubscriptionId !== sub.id && hasPremium(user)) return;
  await clerk.users.updateUserMetadata(user.id, { publicMetadata: {
    premium: active, stripeCustomerId: customer.id, stripeSubscriptionId: sub.id,
    subscriptionStatus: sub.status, subscribedAt: active ? new Date(sub.created * 1000).toISOString() : null,
  } });
}

// Fetch the charge on demand. Receipt links are personal and must not appear
// in public Clerk metadata, page HTML, or analytics.
export async function receiptForUser(stripe, user) {
  const id = user.privateMetadata?.lifetimeCheckoutId;
  if (!id || user.publicMetadata?.subscriptionStatus !== 'lifetime') return null;
  const session = await stripe.checkout.sessions.retrieve(id, {
    expand: ['payment_intent.latest_charge'],
  });
  const charge = session.payment_intent?.latest_charge;
  const owner = session.metadata?.clerk_user_id;
  const customer = user.publicMetadata.stripeCustomerId;
  if (session.mode !== 'payment' || session.payment_status !== 'paid' ||
      session.id !== id || charge?.status !== 'succeeded' || !charge.receipt_url ||
      (owner ? owner !== user.id : !customer || idOf(session.customer) !== customer ||
       !verifiedEmail(user) || session.customer_details?.email?.toLowerCase() !== verifiedEmail(user).toLowerCase())) {
    return null;
  }
  const url = new URL(charge.receipt_url);
  return url.origin === 'https://pay.stripe.com' ? url.href : null;
}
