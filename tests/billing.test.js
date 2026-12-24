import assert from 'node:assert/strict';
import test from 'node:test';
import { billingProducts, hasPremium, lifetimePrice, receiptForUser, syncBilling, verifiedEmail } from '../server/billing.js';

const address = { emailAddress: 'buyer@example.org', verification: {status:'verified'} };
const user = { id:'example',primaryEmailAddress:address,emailAddresses:[address],publicMetadata:{} };
const lifetimeProduct = billingProducts(true).lifetime;
const event = {livemode:true,type:'checkout.session.completed',created:1700000000,data:{ object:{
  id:'cs_example', mode:'payment', payment_status:'paid', customer:'cus_example',
  customer_details:{email:address.emailAddress},
}}};

function scenario(account = user, product = lifetimeProduct) {
  const updates = [];
  const clerk = { users: {
    getUserList: async () => ({data:[account]}),
    getUser: async id => {assert.equal(id, account.id); return account;},
    updateUserMetadata: async (id, data) => updates.push({id,...data}),
  }};
  const stripe = {
    checkout: { sessions: { listLineItems: async () => ({data:[{price:{product}}]}) } },
    customers: { retrieve: async () => ({id:'cus_example',email:address.emailAddress}) },
  };
  return { updates, send: e => syncBilling(e, stripe, clerk), clerk };
}

test('regular checkout only accepts the published $19 lifetime price', () => {
  const price = {id:'price_example',active:true,type:'one_time',currency:'usd',unit_amount:1900};
  const get = fields => lifetimePrice({active:true,default_price:{...price,...fields}});
  assert.equal(get({}),price.id);
  for (const fields of [{unit_amount:0},{unit_amount:3000},{currency:'eur'},{active:false},{type:'recurring'}]) {
    assert.throws(() => get(fields));
  }
  assert.throws(() => lifetimePrice({active:false,default_price:price}));
  assert.throws(() => lifetimePrice({active:true,default_price:'price_example'}));
});

test('verified address and premium checks accept existing Clerk account formats', () => {
  assert.equal(verifiedEmail(user),address.emailAddress);
  assert.equal(verifiedEmail({primaryEmailAddress:{emailAddress:'unverified@example.org'}}), null);
  assert.equal(hasPremium(user),false);
  assert.equal(hasPremium({publicMetadata:{premium:'true'}}),true);
  assert.equal(hasPremium({features:[{key:'premium'}]}),true);
});

test('verified Payment Link and account-bound purchases grant lifetime access once', async () => {
  for (const metadata of [undefined, {clerk_user_id:user.id}]) {
    const {send,updates} = scenario();
    await send({...event,data:{object:{...event.data.object,metadata}}});
    assert.equal(updates.length,1);
    assert.equal(updates[0].id,user.id);
    assert.equal(updates[0].publicMetadata.premium,true);
    assert.equal(updates[0].publicMetadata.subscriptionStatus,'lifetime');
    assert.equal(updates[0].publicMetadata.stripeCustomerId,'cus_example');
    assert.equal(updates[0].privateMetadata.lifetimeCheckoutId,'cs_example');
    const replay = scenario({...user,...updates[0]});
    await replay.send(event);
    assert.equal(replay.updates.length,0);
  }
});

test('unpaid, unrelated and wrong-product checkouts do not unlock anything',async () => {
  const s = scenario();
  await s.send({...event, data:{object:{...event.data.object,payment_status:'unpaid'}}});
  await s.send({...event, type:'invoice.payment_failed'});
  await s.send({...event, data:{object:{...event.data.object,mode:'subscription'}}});
  assert.equal(s.updates.length,0);
  const other = scenario(user,'other');
  await other.send(event);
  assert.equal(other.updates.length,0);
});

test('failure to identify a verified user or save metadata is retryable', async () => {
  const unverified = scenario({...user,emailAddresses:[]});
  await assert.rejects(unverified.send(event), /verified account/);
  const failure = scenario();
  failure.clerk.users.updateUserMetadata = async () => {throw new Error('unavailable');};
  await assert.rejects(failure.send(event),/unavailable/);
});

test('canceled old subscriptions cannot remove manual or lifetime access', async () => {
  const cancellation = {livemode:true,type:'customer.subscription.deleted',data:{object:{
    id:'sub_example',status:'canceled',customer:'cus_example',items:{data:[{price:{product:'prod_U3PGnxfiqmjNPA'}}]},
  }}};
  for (const extra of [{}, {subscriptionStatus:'lifetime'}, {stripeSubscriptionId:'another'}]) {
    const {send,updates} = scenario({...user,publicMetadata:{premium:true,...extra}});
    await send(cancellation);
    assert.equal(updates.length,0);
  }
  const previous = scenario({...user,publicMetadata:{premium:true,stripeSubscriptionId:'sub_example'}});
  await previous.send(cancellation);
  assert.equal(previous.updates[0].publicMetadata.premium,false);
});

test('Stripe sandbox has a separate one-time product and cannot fulfill a live purchase', async () => {
  const qa = scenario(user,billingProducts(false).lifetime);
  await qa.send(event);
  assert.equal(qa.updates.length,0);
  await qa.send({...event,livemode:false});
  assert.equal(qa.updates.length,1);
});

test('the receipt comes only from the signed-in buyer’s private checkout reference', async () => {
  const buyer = {...user,publicMetadata:{subscriptionStatus:'lifetime'},privateMetadata:{lifetimeCheckoutId:'cs_example'}};
  const session = {
    ...event.data.object,metadata:{clerk_user_id:buyer.id},
    payment_intent:{latest_charge:{status:'succeeded',receipt_url:'https://pay.stripe.com/receipts/example'}},
  };
  const stripe = { checkout:{sessions:{retrieve:async id=>{assert.equal(id,'cs_example');return session;}}}};
  assert.equal(await receiptForUser(stripe,buyer),'https://pay.stripe.com/receipts/example');
  assert.equal(await receiptForUser(stripe,{...buyer,id:'other'}),null);
  assert.equal(await receiptForUser(stripe,user),null);
  session.payment_intent.latest_charge.receipt_url = 'https://example.org/';
  assert.equal(await receiptForUser(stripe,buyer),null);
});
