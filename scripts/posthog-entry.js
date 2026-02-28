/**
 * PostHog init using the npm package. Expects window.POSTHOG_KEY, POSTHOG_HOST, POSTHOG_DEFAULTS
 * to be set by posthog-config.js (loaded before this bundle).
 */
import posthog from 'posthog-js';

const token = typeof window !== 'undefined' && window.POSTHOG_KEY;
if (token) {
  posthog.init(token, {
    api_host: (typeof window !== 'undefined' && window.POSTHOG_HOST) || 'https://us.i.posthog.com',
    defaults: (typeof window !== 'undefined' && window.POSTHOG_DEFAULTS) || '2026-01-30',
    capture_pageview: true,
    capture_pageleave: true,
  });
}
if (typeof window !== 'undefined') {
  window.posthog = posthog;
}
