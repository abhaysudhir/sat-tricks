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

const PAGE_SIZE = 30;
let filteredTricks = [];
let renderedCount = 0;
let infiniteScrollAttached = false;
let lastTricksCache = null;
let isFetchingTricks = false;

const authMessageEl = document.getElementById('auth-message');
const authRetryEl = document.getElementById('auth-retry');
const authRetryBtn = document.getElementById('auth-retry-btn');
const authUiEl = document.getElementById('auth-ui');
const appAuthState = document.getElementById('app-auth-state');
const appMain = document.getElementById('app-main');
const userButtonEl = document.getElementById('user-button');
const premiumCtaButton = document.getElementById('premium-cta');
const subjectSelect = document.getElementById('filter-subject');
const categorySelect = document.getElementById('filter-category');
const subcategorySelect = document.getElementById('filter-subcategory');
const noSpoilersCheckbox = document.getElementById('filter-no-spoilers');
const resultsEl = document.getElementById('results');
const countEl = document.getElementById('result-count');

const AUTH_LOAD_TIMEOUT_MS = 10000;
let authLoadTimeoutId = null;

function computeIsPremium(metaValue) {
  if (metaValue === true) return true;
  if (typeof metaValue === 'string' && metaValue.toLowerCase() === 'true') return true;
  return false;
}

async function checkSubscriptionStatus() {
  if (!window.Clerk || !window.Clerk.isSignedIn || !window.Clerk.user) {
    isPremiumUser = false;
    return;
  }
  
  try {
    const user = window.Clerk.user;
    if (user.billing && typeof user.billing.getSubscriptions === 'function') {
      const subscriptions = await user.billing.getSubscriptions();
      const activeSubscription = subscriptions?.data?.find(sub => 
        sub.status === 'active' || sub.status === 'past_due'
      );
      isPremiumUser = !!activeSubscription;
      return;
    }
    const metaPremium = user.publicMetadata?.premium;
    isPremiumUser = computeIsPremium(metaPremium);
  } catch (error) {
    console.warn('Billing check failed, falling back to metadata:', error);
    const user = window.Clerk.user;
    const metaPremium = user?.publicMetadata?.premium;
    isPremiumUser = computeIsPremium(metaPremium);
  }
}

function syncPremiumFromClerk() {
  if (!window.Clerk || !window.Clerk.isSignedIn) {
    isPremiumUser = false;
    return;
  }
  checkSubscriptionStatus().then(() => {
    updatePremiumUi();
  });
}

function updatePremiumUi() {
  const proBadgeEl = document.getElementById('pro-badge');
  const isSignedIn = !!(window.Clerk && window.Clerk.isSignedIn);
  if (premiumCtaButton) {
    premiumCtaButton.hidden = !(isSignedIn && !isPremiumUser);
  }
  if (proBadgeEl) {
    proBadgeEl.hidden = !(isSignedIn && isPremiumUser);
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

async function loadTricks(options = {}) {
  const { forceRefresh = false } = options;
  if (isFetchingTricks && !forceRefresh) return;

  const hasCache = !!(lastTricksCache && Array.isArray(lastTricksCache.tricks) && lastTricksCache.tricks.length);

  if (hasCache) {
    tricks = lastTricksCache.tricks;
    if (typeof lastTricksCache.isPremium === 'boolean') {
      isPremiumUser = lastTricksCache.isPremium;
      updatePremiumUi();
    }
    fillCategoryOptions();
    filterTricks();
  } else {
    resultsEl.innerHTML = '<div class="loading">Loading tricks…</div>';
  }

  let token;
  try {
    token = await window.Clerk.session.getToken();
  } catch {
    if (!hasCache) {
      resultsEl.innerHTML = '<div class="empty">Please sign in to load tricks.</div>';
    }
    return;
  }
  if (!token) {
    if (!hasCache) {
      resultsEl.innerHTML = '<div class="empty">Please sign in to load tricks.</div>';
    }
    return;
  }
  isFetchingTricks = true;
  try {
    const r = await fetch('/api/tricks', { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) {
      if (!hasCache) {
        resultsEl.innerHTML = '<div class="empty">Tricks couldn’t be loaded. Try again later.</div>';
      }
      return;
    }
    const data = await r.json();
    tricks = data.tricks || [];
    if (data && typeof data.isPremium !== 'undefined') {
      isPremiumUser = computeIsPremium(data.isPremium);
    }
    updatePremiumUi();
    dataLoaded = true;
    lastTricksCache = {
      tricks,
      isPremium: isPremiumUser,
      fetchedAt: Date.now(),
    };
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
  isPremiumUser = false;
  updatePremiumUi();
  authMessageEl.textContent = 'Signups are currently disabled. If you want to sign up, contact the email at the bottom of this page.';
  authMessageEl.classList.remove('loading-state');
  authUiEl.innerHTML = '';
  const signInPageUrl = window.location.href.split('?')[0].split('#')[0];
  window.Clerk.mountSignIn(authUiEl, {
    fallbackRedirectUrl: signInPageUrl,
    signUpFallbackRedirectUrl: signInPageUrl,
    forceRedirectUrl: signInPageUrl,
    signUpForceRedirectUrl: signInPageUrl,
    signUpUrl: signInPageUrl,
    transferable: false
  });
}

async function showApp() {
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
  if (!userButtonEl.firstChild) {
    window.Clerk.mountUserButton(userButtonEl, { afterSignOutUrl: window.location.href });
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
        colorBackground: '#18181c',
        colorForeground: '#e8e8ec',
        colorInput: '#0f0f12',
        colorInputForeground: '#e8e8ec',
        colorPrimary: '#6366f1',
        colorPrimaryForeground: '#ffffff',
        colorBorder: '#2a2a32',
        colorNeutral: '#8888a0',
        colorMuted: '#222228',
        colorMutedForeground: '#8888a0',
        colorModalBackdrop: 'rgba(0, 0, 0, 0.7)',
        colorRing: '#6366f1',
        borderRadius: '10px',
      },
      elements: {
        card: {
          background: '#18181c',
          border: '1px solid #2a2a32',
          boxShadow: '0 4px 24px rgba(0,0,0,0.5)',
        },
        socialButtonsBlockButton: {
          background: '#222228',
          border: '1px solid #2a2a32',
          color: '#e8e8ec',
        },
        socialButtonsBlockButton__google: {
          background: '#222228',
          border: '1px solid #2a2a32',
          color: '#e8e8ec',
        },
        socialButtonsBlockButtonText: {
          color: '#e8e8ec',
        },
        dividerLine: {
          background: '#2a2a32',
        },
        dividerText: {
          color: '#8888a0',
        },
        formFieldInput: {
          background: '#0f0f12',
          border: '1px solid #2a2a32',
          color: '#e8e8ec',
        },
        footerActionText: {
          color: '#8888a0',
        },
        footerActionLink: {
          color: '#6366f1',
        },
        identityPreviewText: {
          color: '#e8e8ec',
        },
        headerTitle: {
          color: '#e8e8ec',
        },
        headerSubtitle: {
          color: '#8888a0',
        },
      },
    },
  });
  if (window.Clerk.isSignedIn) showApp();
  else showSignIn();
  window.Clerk.addListener(({ session }) => {
    if (session) showApp();
    else showSignIn();
  });
}

authRetryBtn.addEventListener('click', () => runInitClerk());

if (premiumCtaButton) {
  premiumCtaButton.addEventListener('click', () => {
    window.location.href = '/pricing';
  });
}

runInitClerk().catch(() => {
  authMessageEl.classList.remove('loading-state');
  authMessageEl.textContent = 'Could not initialize Clerk. Verify your publishable key and Clerk domain settings.';
  authRetryEl.hidden = false;
});

