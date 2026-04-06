// SAT Categories from SAT Categories.md (Math & English)
const SAT_CATEGORIES = {
  English: {
    'Craft and Structure': ['Cross-Text Connections', 'Text Structure and Purpose', 'Words in Context'],
    'Expression of Ideas': ['Rhetorical Synthesis', 'Transitions'],
    'Information and Ideas': ['Central Ideas and Details', 'Command of Evidence', 'Inferences'],
    'Standard English Conventions': ['Boundaries', 'Form, Structure, and Sense']
  },
  Math: {
    'Algebra': [
      'Linear equations in one variable',
      'Linear functions',
      'Linear equations in two variables',
      'Systems of two linear equations in two variables',
      'Linear inequalities in one or two variables'
    ],
    'Advanced Math': [
      'Equivalent expressions',
      'Nonlinear equations in one variable and systems of equations in two variables',
      'Nonlinear functions'
    ],
    'Problem-Solving and Data Analysis': [
      'Ratios, rates, proportional relationships, and units',
      'Percentages',
      'One-variable data: Distributions and measures of center and spread',
      'Two-variable data: Models and scatterplots',
      'Probability and conditional probability',
      'Inference from sample statistics and margin of error',
      'Evaluating statistical claims: Observational studies and experiments'
    ],
    'Geometry and Trigonometry': [
      'Area and volume',
      'Lines, angles, and triangles',
      'Right triangles and trigonometry',
      'Circles'
    ]
  }
};

let tricks = [];
let dataLoaded = false;
let appReady = false;
let isPremiumUser = false;
let billingState = {
  isPremium: false,
  hasStripeCustomer: false,
  stripeCustomerId: null,
  stripeSubscriptionId: null,
  subscriptionStatus: null,
};

const PAGE_SIZE = 30;
let filteredTricks = [];
let renderedCount = 0;
let infiniteScrollAttached = false;
let lastTricksCache = null;
let isFetchingTricks = false;
let isSignInMounted = false;

const authMessageEl = document.getElementById('auth-message');
const authRetryEl = document.getElementById('auth-retry');
const authRetryBtn = document.getElementById('auth-retry-btn');
const authUiEl = document.getElementById('auth-ui');
const appAuthState = document.getElementById('app-auth-state');
const appMain = document.getElementById('app-main');
const userButtonEl = document.getElementById('user-button');
const premiumCtaButton = document.getElementById('premium-cta');
const billingCtaButton = document.getElementById('billing-cta');
const subjectSelect = document.getElementById('filter-subject');
const categorySelect = document.getElementById('filter-category');
const subcategorySelect = document.getElementById('filter-subcategory');
const noSpoilersCheckbox = document.getElementById('filter-no-spoilers');
const resultsEl = document.getElementById('results');
const countEl = document.getElementById('result-count');

const AUTH_LOAD_TIMEOUT_MS = 10000;
let authLoadTimeoutId = null;
const SUBSCRIPTION_STATUS_LABELS = {
  active: 'Active',
  trialing: 'Trialing',
  canceled: 'Canceled',
  cancelled: 'Canceled',
  past_due: 'Past due',
  unpaid: 'Unpaid',
  incomplete: 'Incomplete',
  incomplete_expired: 'Expired',
  paused: 'Paused',
};

function computeIsPremium(metaValue) {
  if (metaValue === true) return true;
  if (typeof metaValue === 'string' && metaValue.toLowerCase() === 'true') return true;
  return false;
}

function normalizeMetadataString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function getBillingStateFromUser(user) {
  const metadata = user?.publicMetadata || {};
  const subscriptionStatusRaw = normalizeMetadataString(metadata.subscriptionStatus);
  const subscriptionStatus = subscriptionStatusRaw ? subscriptionStatusRaw.toLowerCase() : null;
  const stripeCustomerId = normalizeMetadataString(metadata.stripeCustomerId);
  const stripeSubscriptionId = normalizeMetadataString(metadata.stripeSubscriptionId);
  return {
    isPremium: computeIsPremium(metadata.premium),
    hasStripeCustomer: !!stripeCustomerId,
    stripeCustomerId,
    stripeSubscriptionId,
    subscriptionStatus,
  };
}

function applyBillingState(nextState) {
  billingState = {
    isPremium: !!nextState?.isPremium,
    hasStripeCustomer: !!nextState?.hasStripeCustomer,
    stripeCustomerId: nextState?.stripeCustomerId || null,
    stripeSubscriptionId: nextState?.stripeSubscriptionId || null,
    subscriptionStatus: nextState?.subscriptionStatus || null,
  };
  isPremiumUser = billingState.isPremium;
}

function getSubscriptionSummary(currentState = billingState) {
  if (currentState.isPremium) {
    return {
      toneClass: 'status-active',
      title: 'Pro subscription active',
      description: 'Manage your plan, update your payment method, and view invoices in Stripe Billing.',
    };
  }

  if (currentState.hasStripeCustomer) {
    const readableStatus = currentState.subscriptionStatus && SUBSCRIPTION_STATUS_LABELS[currentState.subscriptionStatus]
      ? SUBSCRIPTION_STATUS_LABELS[currentState.subscriptionStatus]
      : null;
    return {
      toneClass: 'status-manage',
      title: readableStatus ? `Subscription status: ${readableStatus}` : 'Stripe billing profile available',
      description: 'Open Stripe Billing to restart your subscription, update payment details, or download invoices.',
    };
  }

  return {
    toneClass: 'status-free',
    title: 'You are on the free plan',
    description: 'Upgrade anytime to unlock all SAT tricks and premium-only strategies.',
  };
}

function getPortalErrorMessage(error) {
  if (error?.status === 401) {
    return 'Your session has expired. Refresh the page and sign in again.';
  }
  if (error?.status === 404) {
    return 'No Stripe billing profile was found for this account yet.';
  }
  return error?.message || 'Could not open billing portal. Please try again or contact support.';
}

async function requestBillingPortalUrl(returnPath = '/pricing') {
  if (!window.Clerk?.session) {
    const error = new Error('Not signed in');
    error.status = 401;
    throw error;
  }

  const token = await window.Clerk.session.getToken();
  if (!token) {
    const error = new Error('Not signed in');
    error.status = 401;
    throw error;
  }

  const res = await fetch('/api/stripe/portal', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ returnPath }),
  });
  const payload = await res.json().catch(() => ({}));

  if (!res.ok) {
    const error = new Error(typeof payload.error === 'string' ? payload.error : 'Portal request failed');
    error.status = res.status;
    throw error;
  }
  if (!payload.url) {
    throw new Error('No billing portal URL returned.');
  }
  return payload.url;
}

async function openBillingPortal(options = {}) {
  const {
    button = null,
    errorEl = null,
    returnPath = '/pricing',
    idleLabel = 'Manage Billing',
    loadingLabel = 'Opening…',
  } = options;

  if (errorEl) {
    errorEl.hidden = true;
    errorEl.textContent = '';
  }

  if (button) {
    button.disabled = true;
    button.textContent = loadingLabel;
  }

  try {
    const url = await requestBillingPortalUrl(returnPath);
    window.location.href = url;
  } catch (error) {
    const message = getPortalErrorMessage(error);
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    } else {
      alert(message);
    }

    if (button) {
      button.disabled = false;
      button.textContent = idleLabel;
    }
  }
}

async function checkSubscriptionStatus() {
  if (!window.Clerk || !window.Clerk.isSignedIn || !window.Clerk.user) {
    applyBillingState({});
    return;
  }

  try {
    const user = window.Clerk.user;
    await user.reload();
    applyBillingState(getBillingStateFromUser(user));
    syncPosthogIdentity();
  } catch (error) {
    console.warn('Premium check error:', error);
    applyBillingState({});
    syncPosthogIdentity();
  }
}

function syncPremiumFromClerk() {
  if (!window.Clerk || !window.Clerk.isSignedIn) {
    applyBillingState({});
    syncPosthogIdentity();
    return;
  }
  checkSubscriptionStatus().then(() => {
    updatePremiumUi();
  });
}

function updatePremiumUi() {
  const proBadgeEl = document.getElementById('pro-badge');
  const authLinksEl = document.getElementById('auth-links');
  const userButtonContainerEl = document.getElementById('user-button-container');
  const isSignedIn = !!(window.Clerk && window.Clerk.isSignedIn);
  const showBillingCta = isSignedIn && (billingState.isPremium || billingState.hasStripeCustomer);
  if (premiumCtaButton) {
    premiumCtaButton.hidden = !(isSignedIn && !isPremiumUser);
  }
  if (billingCtaButton) {
    billingCtaButton.hidden = !showBillingCta;
  }
  if (proBadgeEl) {
    proBadgeEl.hidden = !(isSignedIn && isPremiumUser);
  }
  if (authLinksEl) {
    authLinksEl.hidden = isSignedIn;
  }
  if (userButtonContainerEl) {
    userButtonContainerEl.hidden = !isSignedIn;
  }
}

function capture(eventName, properties) {
  if (window.posthog && typeof window.posthog.capture === 'function') {
    window.posthog.capture(eventName, properties || {});
  }
}

function syncPosthogIdentity() {
  if (!window.posthog) return;

  if (!window.Clerk || !window.Clerk.isSignedIn || !window.Clerk.user) {
    if (typeof window.posthog.reset === 'function') {
      window.posthog.reset();
    }
    return;
  }

  const user = window.Clerk.user;
  if (typeof window.posthog.identify === 'function') {
    window.posthog.identify(user.id, {
      email: user.primaryEmailAddress?.emailAddress || null,
      premium: billingState.isPremium,
      subscriptionStatus: billingState.subscriptionStatus || null,
    });
  }
}

function clearAuthLoadTimeout() {
  if (authLoadTimeoutId) {
    clearTimeout(authLoadTimeoutId);
    authLoadTimeoutId = null;
  }
}

function runInitClerk() {
  clearAuthLoadTimeout();
  authRetryEl.hidden = true;
  authMessageEl.textContent = 'Checking sign-in…';
  authMessageEl.classList.add('loading-state');
  authMessageEl.innerHTML = 'Checking sign-in…';
  authLoadTimeoutId = setTimeout(() => {
    authLoadTimeoutId = null;
    authMessageEl.classList.remove('loading-state');
    authMessageEl.textContent = 'Sign-in is taking longer than usual.';
    authRetryEl.hidden = false;
  }, AUTH_LOAD_TIMEOUT_MS);
  return initClerk()
    .then(clearAuthLoadTimeout)
    .catch((err) => {
      clearAuthLoadTimeout();
      throw err;
    });
}

function fillCategoryOptions() {
  const subject = subjectSelect.value;
  const cats = [];
  if (subject === 'Math') {
    cats.push(...Object.keys(SAT_CATEGORIES.Math));
  } else if (subject === 'English') {
    cats.push(...Object.keys(SAT_CATEGORIES.English));
  } else {
    cats.push(...Object.keys(SAT_CATEGORIES.Math), ...Object.keys(SAT_CATEGORIES.English));
  }
  categorySelect.innerHTML = '<option value="">All</option>' +
    cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  fillSubcategoryOptions();
}

function fillSubcategoryOptions() {
  const subject = subjectSelect.value;
  const category = categorySelect.value;
  let subs = [];
  if (subject === 'Math' && SAT_CATEGORIES.Math[category]) {
    subs = SAT_CATEGORIES.Math[category];
  } else if (subject === 'English' && SAT_CATEGORIES.English[category]) {
    subs = SAT_CATEGORIES.English[category];
  } else if (category && subject) {
    const map = subject === 'Math' ? SAT_CATEGORIES.Math : SAT_CATEGORIES.English;
    subs = map[category] || [];
  } else if (!subject && category) {
    subs = SAT_CATEGORIES.Math[category] || SAT_CATEGORIES.English[category] || [];
  }
  subcategorySelect.innerHTML = '<option value="">All</option>' +
    subs.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
}

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

function filterTricks() {
  const subject = subjectSelect.value;
  const category = categorySelect.value;
  const subcategory = subcategorySelect.value;
  const noSpoilers = noSpoilersCheckbox.checked;

  filteredTricks = tricks.filter(t => {
    if (subject && t.subject !== subject) return false;
    if (category && t.category !== category) return false;
    if (subcategory && t.subcategory !== subcategory) return false;
    if (noSpoilers && t.is_spoiler) return false;
    return true;
  });

  countEl.textContent = filteredTricks.length;
  renderedCount = 0;
  renderNextPage(true);
  attachInfiniteScrollIfNeeded();
  capture('filters_applied', {
    subject: subject || 'all',
    category: category || 'all',
    subcategory: subcategory || 'all',
    no_spoilers: noSpoilers,
    result_count: filteredTricks.length,
  });
}

function renderNextPage(reset = false) {
  if (reset) {
    resultsEl.innerHTML = '';
  }

  if (!filteredTricks || filteredTricks.length === 0) {
    resultsEl.innerHTML = '<div class="empty">No tricks match these filters. Try changing Subject, Category, or Subcategory.</div>';
    return;
  }

  if (renderedCount >= filteredTricks.length) {
    return;
  }

  const nextItems = filteredTricks.slice(renderedCount, renderedCount + PAGE_SIZE);
  const html = nextItems.map(trick => {
    const locked = trick.locked === true;
    const content = `
      <h3 class="card-title">${escapeHtml(trick.trick_name)}</h3>
      <div class="card-meta">
        ${trick.title ? `<span class="source">${escapeHtml(trick.title)}</span>` : ''}
      </div>
      <div class="badges">
        <span class="badge badge-subject-${(trick.subject || '').toLowerCase()}">${escapeHtml(trick.subject || '')}</span>
        <span class="badge badge-cat">${escapeHtml(trick.category || '')}</span>
        ${trick.subcategory ? `<span class="badge badge-cat">${escapeHtml(trick.subcategory)}</span>` : ''}
      </div>
      ${locked ? '' : `
      <div class="card-actions">
        ${trick.timestamp_link ? `<a href="${escapeHtml(trick.timestamp_link)}" target="_blank" rel="noopener" class="btn btn-primary">Watch</a>` : ''}
      </div>
      `}
    `;
    if (locked) {
      return `<article class="card card-locked"><div class="card-content">${content}</div><div class="card-lock-overlay">Locked — upgrade to view</div></article>`;
    }
    return `<article class="card"><div class="card-content">${content}</div></article>`;
  }).join('');

  if (reset) {
    resultsEl.innerHTML = html;
  } else {
    resultsEl.insertAdjacentHTML('beforeend', html);
  }

  renderedCount += nextItems.length;
}

function attachInfiniteScrollIfNeeded() {
  if (infiniteScrollAttached) return;
  infiniteScrollAttached = true;
  window.addEventListener('scroll', handleScrollForInfiniteLoad, { passive: true });
}

function handleScrollForInfiniteLoad() {
  if (!filteredTricks || renderedCount >= filteredTricks.length) return;

  const scrollPosition = window.innerHeight + window.scrollY;
  const threshold = document.body.offsetHeight - 200;

  if (scrollPosition >= threshold) {
    renderNextPage(false);
  }
}

subjectSelect.addEventListener('change', () => { fillCategoryOptions(); filterTricks(); });
categorySelect.addEventListener('change', () => { fillSubcategoryOptions(); filterTricks(); });
subcategorySelect.addEventListener('change', filterTricks);
noSpoilersCheckbox.addEventListener('change', filterTricks);
noSpoilersCheckbox.addEventListener('input', filterTricks);
noSpoilersCheckbox.closest('label')?.addEventListener('click', () => setTimeout(filterTricks, 0));

resultsEl.addEventListener('contextmenu', (e) => e.preventDefault());
resultsEl.addEventListener('selectstart', (e) => e.preventDefault());
resultsEl.addEventListener('copy', (e) => e.preventDefault());

resultsEl.addEventListener('click', (e) => {
  const watchBtn = e.target.closest('a.btn-primary[href]');
  if (watchBtn && watchBtn.textContent.trim().toLowerCase().includes('watch')) {
    const card = watchBtn.closest('.card');
    const titleEl = card?.querySelector('.card-title');
    const subjectEl = card?.querySelector('.badge-subject-math, .badge-subject-english');
    capture('trick_watch_clicked', {
      trick_name: titleEl?.textContent?.trim() || null,
      subject: subjectEl?.textContent?.trim() || null,
      link: watchBtn.getAttribute('href') || null,
    });
  }
});

async function loadTricks(options = {}) {
  const { forceRefresh = false } = options;
  if (isFetchingTricks && !forceRefresh) return;

  const hasCache = !!(lastTricksCache && Array.isArray(lastTricksCache.tricks) && lastTricksCache.tricks.length);

  if (hasCache) {
    tricks = lastTricksCache.tricks;
    if (lastTricksCache.billingState) {
      applyBillingState(lastTricksCache.billingState);
      updatePremiumUi();
    } else if (typeof lastTricksCache.isPremium === 'boolean') {
      applyBillingState({ ...billingState, isPremium: lastTricksCache.isPremium });
      updatePremiumUi();
    }
    fillCategoryOptions();
    filterTricks();
  } else {
    resultsEl.innerHTML = '<div class="loading">Loading tricks…</div>';
  }

  let token = null;
  if (window.Clerk && window.Clerk.session) {
    try {
      token = await window.Clerk.session.getToken();
    } catch {
      // Proceed without token
    }
  }

  isFetchingTricks = true;
  try {
    const headers = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const r = await fetch('/api/tricks', { headers });
    if (!r.ok) {
      if (!hasCache) {
        resultsEl.innerHTML = '<div class="empty">Tricks couldn’t be loaded. Try again later.</div>';
      }
      return;
    }
    const data = await r.json();
    tricks = data.tricks || [];
    if (data && typeof data.isPremium !== 'undefined') {
      applyBillingState({
        ...billingState,
        isPremium: data.isPremium === true,
      });
    } else {
      applyBillingState({
        ...billingState,
        isPremium: false,
      });
    }
    updatePremiumUi();
    dataLoaded = true;
    lastTricksCache = {
      tricks,
      isPremium: isPremiumUser,
      billingState: { ...billingState },
      fetchedAt: Date.now(),
    };
    capture('tricks_loaded', { trick_count: tricks.length, is_premium: isPremiumUser });
    fillCategoryOptions();
    filterTricks();
  } catch {
    if (!hasCache) {
      resultsEl.innerHTML = '<div class="empty">Tricks couldn’t be loaded. Make sure you’re running a local server (e.g. <code>vercel dev</code> or <code>python -m http.server 8000</code>) from the project folder. <button type="button" id="tricks-retry-btn" class="btn btn-primary">Retry</button></div>';
      const retryBtn = document.getElementById('tricks-retry-btn');
      if (retryBtn) {
        retryBtn.addEventListener('click', () => {
          loadTricks({ forceRefresh: true });
        });
      }
    }
  } finally {
    isFetchingTricks = false;
  }
}

function showSignIn() {
  appAuthState.hidden = false;
  appMain.hidden = true;
  userButtonEl.innerHTML = '';
  dataLoaded = false;
  appReady = false;
  applyBillingState({});
  updatePremiumUi();
  authMessageEl.textContent = 'Sign in or sign up to access all SAT tricks.';
  syncPosthogIdentity();
  authMessageEl.classList.remove('loading-state');

  // Guard: don't wipe and remount if the sign-in component is already showing.
  // Clerk fires "no session" events mid-flow (e.g. after entering an email),
  // which would otherwise clear the UI the user is actively filling out.
  if (isSignInMounted) return;

  isSignInMounted = true;
  authUiEl.innerHTML = '';
  window.Clerk.mountSignIn(authUiEl);
}

async function showApp() {
  isSignInMounted = false;
  if (!appReady) {
    appAuthState.hidden = true;
    appMain.hidden = false;
    authUiEl.innerHTML = '';
    appReady = true;
    loadTricks();
  }
  if (!dataLoaded) {
    await checkSubscriptionStatus();
  }
  updatePremiumUi();
  syncPosthogIdentity();
  if (!userButtonEl.firstChild) {
    window.Clerk.mountUserButton(userButtonEl, {
      afterSignOutUrl: window.location.href,
      userProfileProps: {
        customPages: [
          {
            url: 'subscription',
            label: 'Subscription',
            labelIcon: createSubscriptionIcon(),
            mountPage: (el) => mountSubscriptionPage(el),
            unmountPage: (el) => { el.innerHTML = ''; },
          },
        ],
      },
    });
  }
}

function createSubscriptionIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  rect.setAttribute('x', '1'); rect.setAttribute('y', '4');
  rect.setAttribute('width', '22'); rect.setAttribute('height', '16');
  rect.setAttribute('rx', '2');
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.setAttribute('x1', '1'); line.setAttribute('y1', '10');
  line.setAttribute('x2', '23'); line.setAttribute('y2', '10');
  svg.appendChild(rect);
  svg.appendChild(line);
  return svg;
}

async function mountSubscriptionPage(el) {
  el.innerHTML = '<p class="subscription-copy">Loading subscription details…</p>';

  try {
    if (!window.Clerk?.session || !window.Clerk?.user) {
      el.innerHTML = '<p class="subscription-copy">Not signed in.</p>';
      return;
    }

    await window.Clerk.user.reload();
    applyBillingState(getBillingStateFromUser(window.Clerk.user));
    updatePremiumUi();

    const summary = getSubscriptionSummary();
    const shouldShowManage = billingState.isPremium || billingState.hasStripeCustomer;

    const primaryAction = shouldShowManage
      ? '<button id="clerk-portal-btn" type="button" class="btn btn-primary">Manage Billing</button>'
      : '<a href="/pricing" class="btn btn-primary">View Pricing &amp; Upgrade</a>';

    const secondaryAction = shouldShowManage
      ? (!billingState.isPremium ? '<a href="/pricing" class="btn btn-ghost">View Pricing</a>' : '')
      : '<button id="clerk-portal-btn" type="button" class="btn btn-ghost">Already Subscribed? Manage Billing</button>';

    el.innerHTML = `
      <div class="subscription-panel">
        <p class="subscription-status ${summary.toneClass}">${escapeHtml(summary.title)}</p>
        <p class="subscription-copy">${escapeHtml(summary.description)}</p>
        <div class="subscription-actions">
          ${primaryAction}
          ${secondaryAction}
        </div>
        <p id="clerk-portal-error" class="subscription-error" hidden></p>
      </div>`;

    capture('subscription_tab_viewed', {
      is_premium: billingState.isPremium,
      has_stripe_customer: billingState.hasStripeCustomer,
    });

    const manageBtn = document.getElementById('clerk-portal-btn');
    const portalErrorEl = document.getElementById('clerk-portal-error');
    el.querySelector('a[href="/pricing"]')?.addEventListener('click', () => {
      capture('view_pricing_clicked', { source: 'account_modal' });
    });
    manageBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      capture('manage_billing_clicked', { source: 'account_modal' });
      openBillingPortal({
        button: manageBtn,
        errorEl: portalErrorEl,
        returnPath: '/pricing',
        idleLabel: manageBtn.textContent || 'Manage Billing',
      });
    });
  } catch {
    el.innerHTML = '<p class="subscription-error">Could not load subscription info. Please refresh and try again.</p>';
  }
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  return atob(padded);
}

function getFrontendApiFromPublishableKey(publishableKey) {
  const parts = publishableKey.split('_');
  if (parts.length < 3) return null;
  const encodedFrontendApi = parts.slice(2).join('_');
  try {
    const decoded = decodeBase64Url(encodedFrontendApi);
    return decoded.replace(/\$/g, '').trim() || null;
  } catch {
    return null;
  }
}

function loadClerkSdk(publishableKey) {
  return new Promise((resolve, reject) => {
    const frontendApi = getFrontendApiFromPublishableKey(publishableKey);
    if (!frontendApi) {
      reject(new Error('Could not derive Clerk frontend API URL from publishable key'));
      return;
    }
    const script = document.createElement('script');
    script.src = `https://${frontendApi}/npm/@clerk/clerk-js@5/dist/clerk.browser.js`;
    script.crossOrigin = 'anonymous';
    script.setAttribute('data-clerk-publishable-key', publishableKey);
    script.type = 'text/javascript';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Clerk SDK script'));
    document.head.appendChild(script);
  });
}

async function initClerk() {
  const publishableKey = window.CLERK_PUBLISHABLE_KEY;
  if (!publishableKey) {
    authMessageEl.classList.remove('loading-state');
    authMessageEl.innerHTML = 'Set <code>window.CLERK_PUBLISHABLE_KEY</code> in <code>clerk-config.js</code> to enable login.';
    return;
  }
  await loadClerkSdk(publishableKey);
  if (!window.Clerk) {
    authMessageEl.classList.remove('loading-state');
    authMessageEl.textContent = 'Clerk SDK failed to load. Refresh and try again.';
    return;
  }
  await window.Clerk.load({
    appearance: {
      variables: {
        colorBackground: '#18181b',
        colorForeground: '#fafafa',
        colorInput: '#09090b',
        colorInputForeground: '#fafafa',
        colorPrimary: '#6366f1',
        colorPrimaryForeground: '#ffffff',
        colorBorder: '#2a2a32',
        colorNeutral: '#a1a1aa',
        colorMuted: '#222228',
        colorMutedForeground: '#a1a1aa',
        colorModalBackdrop: 'rgba(0, 0, 0, 0.7)',
        colorRing: '#6366f1',
        borderRadius: '12px',
      },
      elements: {
        card: {
          background: '#18181b',
          border: '1px solid #2a2a32',
          boxShadow: '0 4px 24px rgba(0,0,0,0.5)',
        },
        socialButtonsBlockButton: {
          background: '#222228',
          border: '1px solid #2a2a32',
          color: '#fafafa',
        },
        socialButtonsBlockButton__google: {
          background: '#222228',
          border: '1px solid #2a2a32',
          color: '#fafafa',
        },
        socialButtonsBlockButtonText: {
          color: '#fafafa',
        },
        dividerLine: {
          background: '#2a2a32',
        },
        dividerText: {
          color: '#a1a1aa',
        },
        formFieldInput: {
          background: '#09090b',
          border: '1px solid #2a2a32',
          color: '#fafafa',
        },
        footerActionText: {
          color: '#a1a1aa',
        },
        footerActionLink: {
          color: '#6366f1',
        },
        identityPreviewText: {
          color: '#fafafa',
        },
        headerTitle: {
          color: '#fafafa',
        },
        headerSubtitle: {
          color: '#a1a1aa',
        },
      },
    },
  });
  showApp();
  if (window.Clerk.isSignedIn) {
    capture('signed_in');
  }

  window.Clerk.addListener(({ session }) => {
    showApp();
    if (session) {
      capture('signed_in');
      syncPremiumFromClerk();
    } else {
      capture('signed_out');
      applyBillingState({});
      updatePremiumUi();
    }
  });
}

authRetryBtn.addEventListener('click', () => {
  capture('auth_retry_clicked');
  runInitClerk();
});

if (premiumCtaButton) {
  premiumCtaButton.addEventListener('click', () => {
    capture('get_premium_clicked', { source: 'header' });
    window.location.href = '/pricing';
  });
}

if (billingCtaButton) {
  billingCtaButton.addEventListener('click', (e) => {
    e.preventDefault();
    capture('manage_billing_clicked', { source: 'header' });
    openBillingPortal({
      button: billingCtaButton,
      returnPath: window.location.pathname || '/pricing',
      idleLabel: 'Manage Billing',
    });
  });
}

runInitClerk().catch(() => {
  authMessageEl.classList.remove('loading-state');
  authMessageEl.textContent = 'Could not initialize Clerk. Verify your publishable key and Clerk domain settings.';
  authRetryEl.hidden = false;
});
