// ==UserScript==
// @name         Gemini Companion
// @namespace    https://github.com/nonlog/my_scripts
// @version      1.7.0
// @description  Gemini Web companion: 5h/weekly usage quotas, sidebar Projects (36 native Google Luminous Symbols icons, sidenav-island-host support, new-chat-in-project, active project highlight, Replace Notebooks & WebDAV sync), full-history Markdown export, Auto Medium/High thinking level, Chinese/English UI, and right-side turn timeline.
// @icon         data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 108 108'%3E%3Crect width='108' height='108' rx='26' fill='%231A73E8'/%3E%3Cpath d='M54 24C57 41 67 51 84 54C67 57 57 67 54 84C51 67 41 57 24 54C41 51 51 41 54 24Z' fill='%23FFFFFF'/%3E%3C/svg%3E
// @homepage     https://github.com/nonlog/my_scripts
// @supportURL   https://github.com/nonlog/my_scripts/issues
// @updateURL    https://raw.githubusercontent.com/nonlog/my_scripts/master/gemini-companion.meta.js
// @downloadURL  https://raw.githubusercontent.com/nonlog/my_scripts/master/gemini-companion.user.js
// @match        https://gemini.google.com/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @connect      *
// ==/UserScript==

(() => {
  'use strict';

  if (window.top !== window.self) return;

  // Clean up any older DOM nodes if hot-reloaded in ScriptCat / Tampermonkey
  for (const staleId of [
    'gxu-usage-timeline-style',
    'gxu-avatar-quota',
    'gxu-quota-popover',
    'gxu-timeline-rail',
    'gxu-timeline-card',
    'gxu-projects-section',
    'gxu-project-picker',
    'gxu-project-modal',
    'gxu-project-actions-menu',
  ]) {
    document.getElementById(staleId)?.remove?.();
  }

  const ORIGIN = 'https://gemini.google.com';
  const GRAPHQL_PATH = '/_/BardChatUi/graphql/schemas/GEMINI_WEB_GRAPHQL/executeQuery';
  const ASSET_BASE = 'https://www.gstatic.com/bg3/boq-bard-web/islands/assets/';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const DEFAULT_SIGNATURES = [
    '2/dWbCvkVB0X16r9NPnxifeOAAqdCqMf0xeWvau9yPy7g=',
    '2/eV2urSc0npZclHCYNGf6nOVD14WHCs52VfsJoHiZgEs=',
  ];

  const QUERY_VARIANTS = [
    {
      g1Request: {
        entrypoints: [
          'GEMINI_USAGE_SETTINGS_UPGRADE_BANNER',
          'GEMINI_USAGE_SETTINGS_AI_CREDITS_UPSELL_CARD',
          'GEMINI_USAGE_SETTINGS_UPGRADE_AND_CREDITS_BANNER',
        ],
      },
      workspaceRequest: {
        recommendationsForSurfaceRequests: [
          {
            recommendationSurface: { rpOnramp: 'GEMINI_CHAT_USAGE_LIMITS_UPSELL', version: '1' },
            maxRecommendationCount: 1,
          },
        ],
      },
    },
    {
      g1Request: { entrypoints: ['GEMINI_USAGE_SETTINGS_UPGRADE_BANNER'] },
      workspaceRequest: { recommendationsForSurfaceRequests: [] },
    },
  ];

  const STORAGE_KEYS = {
    sig: 'gxu_ut_query_sig_v1',
    mode: 'gxu_ut_display_mode_v1', // 'used' | 'remaining'
    language: 'gxu_ut_language_v1', // 'auto' | 'zh' | 'en'
    autoHigh: 'gxu_ut_auto_high_thinking_v1', // '1' | '0'
    replaceNotebooks: 'gxu_ut_replace_notebooks_v1', // '1' | '0'
    webdav: 'gxu_ut_webdav_cfg_v1',
    cachePrefix: 'gxu_ut_quota_cache_v1_',
    bookmarksPrefix: 'gxu_ut_bookmarks_v1_',
    projectsPrefix: 'gxu_ut_projects_v1_',
  };

  const REFRESH_TTL_MS = 45 * 1000;
  const POLL_INTERVAL_MS = 3 * 60 * 1000;
  const STYLE_ID = 'gxu-usage-timeline-style';

  const USER_TURN_SELECTOR = 'user-query, [data-test-id="user-query"], .user-query-container, [data-message-author-role="user"]';
  const USER_ATTACHMENT_SELECTOR =
    'user-query-file-carousel, user-query-file-preview, .query-file-preview, .preview-image-button, img, video, audio, canvas, [data-test-id*="file-preview"], [data-test-id*="attachment"]';
  const MODEL_RESPONSE_SELECTOR = 'model-response, [data-test-id="model-response"], .model-response, response-container, [data-message-author-role="model"]';
  const EXCLUDED_RESPONSE_SELECTOR = [
    'model-thoughts',
    '.thoughts-container',
    '.thoughts-wrapper',
    '.thinking-process',
    '[data-test-id="model-thoughts"]',
    '[data-test-id*="thought"]',
    '[data-testid="spark-thinking-steps"]',
    '[data-testid*="thinking-step"]',
    '[data-step-type]',
    '[data-test-id*="tool"]',
    '[data-test-id*="code-execution"]',
    '[data-testid="chat-response-action-bar"]',
    '[data-testid="user-turn-actions"]',
    '.tool-call',
    '.tool-calls-container',
    '.tool-use',
    '.code-execution',
    '.execution-status',
    '.chip-container',
    'mat-expansion-panel',
    'expansion-panel',
    '.response-container-header',
    '.model-response-header',
    'message-actions',
    '.response-footer',
    '.feedback-buttons',
    'tts-control',
    '.copy-button',
    'button',
    'mat-icon',
    'svg',
    'script',
    'style',
    '[aria-hidden="true"]',
  ].join(', ');
  const SCROLLER_SELECTOR = '#chat-history, infinite-scroller.chat-history, .chat-history-scroll-container';
  const SIDENAV_SELECTOR = 'bard-sidenav, side-navigation-v2, mat-sidenav';
  const NON_CHAT_PATH_RE = /^\/(?:u\/\d+\/)?(?:usage|mystuff|library|scheduled|gems\/view|saved-info|extensions|updates)(?:\/|$)/i;

  // ---------------------------------------------------------------------------
  // Trusted-Types-safe DOM helpers (no innerHTML anywhere)
  // ---------------------------------------------------------------------------

  const localizedValues = new Map();
  const localizedNodes = new WeakMap();

  function rememberLocalizedValue(node, property, value) {
    const pair = localizedValues.get(value);
    if (!pair) return;
    if (!localizedNodes.has(node)) localizedNodes.set(node, new Map());
    localizedNodes.get(node).set(property, pair);
  }

  function setLocalizedTextValue(node, value) {
    node.textContent = value;
    rememberLocalizedValue(node, 'textContent', value);
  }

  function h(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined) continue;
      if (k === 'className') node.className = v;
      else if (k === 'textContent') node.textContent = v;
      else node.setAttribute(k, String(v));
      if (['textContent', 'title', 'aria-label', 'placeholder'].includes(k)) rememberLocalizedValue(node, k, v);
    }
    for (const child of children) {
      if (child === null || child === undefined) continue;
      const childNode = typeof child === 'string' ? document.createTextNode(child) : child;
      if (typeof child === 'string') rememberLocalizedValue(childNode, 'textContent', child);
      node.appendChild(childNode);
    }
    return node;
  }

  function svg(tag, attrs = {}, children = []) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== null && v !== undefined) node.setAttribute(k, String(v));
    }
    for (const child of children) {
      if (child) node.appendChild(child);
    }
    return node;
  }

  function clearChildren(node) {
    if (!node) return;
    if (typeof node.replaceChildren === 'function') {
      node.replaceChildren();
    } else {
      while (node.firstChild) node.removeChild(node.firstChild);
    }
  }

  // ---------------------------------------------------------------------------
  // Pure parsing & formatting helpers
  // ---------------------------------------------------------------------------

  function getLanguagePreference() {
    const value = safeGetStorage(STORAGE_KEYS.language);
    return ['zh', 'en'].includes(value) ? value : 'auto';
  }

  function uiText(en, zh) {
    const preference = getLanguagePreference();
    const language = preference === 'auto'
      ? document.documentElement?.getAttribute('lang') || new URL(location.href).searchParams.get('hl') || ''
      : preference;
    const pair = [en, zh];
    localizedValues.set(en, pair);
    localizedValues.set(zh, pair);
    // Creation-time labels are registered on their nodes. Bound the transient lookup cache.
    while (localizedValues.size > 512) localizedValues.delete(localizedValues.keys().next().value);
    return /^zh(?:-|$)/i.test(language) ? zh : en;
  }

  function setLanguagePreference(value) {
    safeSetStorage(STORAGE_KEYS.language, ['auto', 'zh', 'en'].includes(value) ? value : 'auto');
    // Walk mounted nodes only. Detached render trees can be garbage-collected.
    const pending = [document.body];
    while (pending.length) {
      const node = pending.pop();
      if (!node) continue;
      for (const child of node.childNodes || []) pending.push(child);
      for (const [property, pair] of localizedNodes.get(node) || []) {
        const current = property === 'textContent' ? node.textContent : node.getAttribute(property);
        if (!pair.includes(current)) continue;
        const text = uiText(...pair);
        if (property === 'textContent') node.textContent = text;
        else node.setAttribute(property, text);
      }
    }
    if (uiRefs.languageSelect) uiRefs.languageSelect.value = getLanguagePreference();
    if (uiRefs.autoHighBtn) uiRefs.autoHighBtn.textContent = isAutoHighEnabled()
      ? uiText('Auto High: ON', '自动高思考：开') : uiText('Auto High: OFF', '自动高思考：关');
    renderQuotaUI();
    syncWorkspaceModeUI();
    syncTimeline();
    renderProjectsSection(true);
    syncNativeConversationDots();
    for (const item of document.querySelectorAll('#gxu-menu-export-md, #gxu-menu-project-item')) item.remove();
    syncMenuExportItem();
    syncMenuProjectItem();
  }

  function getAccountIndex(href = location.href) {
    try {
      const url = new URL(href, ORIGIN);
      const pathMatch = url.pathname.match(/^\/u\/(\d+)(?:\/|$)/);
      const queryIndex = url.searchParams.get('authuser');
      if (pathMatch) return pathMatch[1];
      if (queryIndex && /^\d+$/.test(queryIndex)) return queryIndex;
      return '0';
    } catch {
      return '0';
    }
  }

  function getAccountPrefix(accountIndex) {
    return accountIndex && accountIndex !== '0' ? `/u/${accountIndex}` : '';
  }

  function buildExecuteQueryUrl(accountIndex, signature, variablesObj) {
    const prefix = getAccountPrefix(accountIndex);
    const url = new URL(`${prefix}${GRAPHQL_PATH}`, ORIGIN);
    url.searchParams.set('query_signature', signature);
    url.searchParams.set('variables', JSON.stringify(variablesObj));
    return url.toString();
  }

  function parseGraphqlUsageResponse(rawText) {
    if (typeof rawText !== 'string') return { ok: false, reason: 'empty' };
    const trimmed = rawText.trimStart().replace(/^\)\]\}'\s*/, '').trimStart();
    if (!trimmed) return { ok: false, reason: 'empty' };
    if (trimmed.startsWith('<')) return { ok: false, reason: 'auth_html' };

    const bracketStart = trimmed.indexOf('[');
    const jsonText = bracketStart >= 0 ? trimmed.slice(bracketStart) : trimmed;
    let payloads;
    try {
      payloads = JSON.parse(jsonText);
    } catch {
      return { ok: false, reason: 'invalid_json' };
    }
    if (!Array.isArray(payloads)) payloads = [payloads];

    for (const item of payloads) {
      if (item && item.data && item.data.viewer === null) {
        return { ok: false, reason: 'signed_out' };
      }
      const info = item?.data?.viewer?.rpcs?.getUsageInfo;
      if (info && Array.isArray(info.pools)) {
        const parsePool = (poolType) => {
          const pool = info.pools.find((p) => p && p.poolType === poolType);
          if (!pool || typeof pool.percentageUsed !== 'number' || !Number.isFinite(pool.percentageUsed) || pool.percentageUsed < 0) {
            return null;
          }
          const usedPct = Math.min(100, Math.max(0, Math.round(pool.percentageUsed * 100)));
          const resetRaw = pool.gxu?.windowRefreshesAt || null;
          const resetMs = typeof resetRaw === 'string' ? Date.parse(resetRaw) : NaN;
          return {
            usedPct,
            remainingPct: Math.max(0, 100 - usedPct),
            resetAt: Number.isFinite(resetMs) ? resetMs : null,
            resetIso: typeof resetRaw === 'string' ? resetRaw : null,
          };
        };

        const fiveHour = parsePool('GXU_FIVE_HOURLY');
        const weekly = parsePool('GXU_WEEKLY');
        if (!fiveHour && !weekly) {
          return { ok: false, reason: 'no_pools' };
        }
        return {
          ok: true,
          tier: typeof info.subscriptionTier === 'string' ? info.subscriptionTier : '',
          fiveHour,
          weekly,
          fetchedAt: Date.now(),
        };
      }
    }

    const gqlError = payloads.find((p) => Array.isArray(p?.errors) && p.errors.length > 0)?.errors?.[0]?.message || '';
    return { ok: false, reason: 'graphql_error', message: gqlError };
  }

  function extractBundleUrlFromHtml(html) {
    if (typeof html !== 'string' || !html) return '';
    const fullMatch = html.match(/https:\/\/www\.gstatic\.com\/[^\s"'`<>]*UsagePageLoading-[\w-]+\.js/);
    if (fullMatch) return fullMatch[0];
    const relMatch = html.match(/@messages\/assets\/(UsagePageLoading-[\w-]+\.js)/) ||
      html.match(/(UsagePageLoading-[\w-]+\.js)/);
    return relMatch ? `${ASSET_BASE}${relMatch[1]}` : '';
  }

  function extractQuerySignatureFromBundle(jsText) {
    if (typeof jsText !== 'string' || !jsText) return '';
    const patterns = [
      /id:\s*[`"']([^`"']+)[`"']\s*,\s*metadata:\s*\{\}\s*,\s*name:\s*[`"']UsagePageQuery[`"']/,
      /name:\s*[`"']UsagePageQuery[`"'][^{}]{0,120}?id:\s*[`"']([^`"']+)[`"']/,
      /id:\s*[`"'](2\/[A-Za-z0-9+/=_-]{20,})[`"'][^{}]{0,160}?UsagePageQuery/,
    ];
    for (const re of patterns) {
      const match = re.exec(jsText);
      if (match && match[1]) return match[1];
    }
    return '';
  }

  function formatResetTime(resetAt, nowMs = Date.now(), kind = '5h') {
    if (!Number.isFinite(resetAt)) return uiText('Reset time unavailable', '重置时间不可用');
    const diffMs = resetAt - nowMs;
    if (diffMs <= 0) return uiText('Refreshing soon', '即将刷新');

    const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const mins = totalMinutes % 60;

    const dt = new Date(resetAt);
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');

    if (kind === 'weekly' || days >= 1) {
      const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const dayLabel = weekdays[dt.getDay()];
      const rel = days > 0 ? `${days}d ${hours}h` : `${hours}h ${mins}m`;
      const relZh = days > 0 ? `${days}天 ${hours}小时` : `${hours}小时 ${mins}分钟`;
      return uiText(`Resets in ${rel} · ${dayLabel} ${hh}:${mm}`, `${relZh}后重置 · ${['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dt.getDay()]} ${hh}:${mm}`);
    }

    const rel = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
    const relZh = hours > 0 ? `${hours}小时 ${mins}分钟` : `${mins}分钟`;
    return uiText(`Resets in ${rel} · ${hh}:${mm}`, `${relZh}后重置 · ${hh}:${mm}`);
  }

  function extractConversationKey(pathname = location.pathname) {
    if (typeof pathname !== 'string' || NON_CHAT_PATH_RE.test(pathname)) return '';
    const clean = pathname.replace(/^\/u\/\d+/, '') || '/';
    const appMatch = clean.match(/^\/app\/([A-Za-z0-9_-]+)/);
    if (appMatch) return `app:${appMatch[1]}`;
    const gemMatch = clean.match(/^\/gem\/([A-Za-z0-9_-]+)(?:\/([A-Za-z0-9_-]+))?/);
    if (gemMatch) return gemMatch[2] ? `gem:${gemMatch[1]}:${gemMatch[2]}` : `gem:${gemMatch[1]}:draft`;
    const shareMatch = clean.match(/^\/share\/([A-Za-z0-9_-]+)/);
    if (shareMatch) return `share:${shareMatch[1]}`;
    if (clean === '/' || clean === '/app' || clean === '/app/') return 'app:draft';
    return '';
  }

  function cleanPromptLines(rawText) {
    if (typeof rawText !== 'string') return { title: uiText('[Attachment]', '[附件]'), body: '' };
    const stripped = rawText
      .replace(/^\s*(?:You said|你说|你說)\s*[:：]?\s*/i, '')
      .replace(/\r/g, '')
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    if (stripped.length === 0) {
      return { title: uiText('[Attachment]', '[附件]'), body: '' };
    }

    const first = stripped[0];
    const rest = stripped.slice(1).join(' ').trim();
    if (rest) {
      return { title: first, body: rest };
    }

    if (first.length > 54) {
      return {
        title: first.slice(0, 52).trim() + '…',
        body: first.slice(52).trim(),
      };
    }
    return { title: first, body: '' };
  }

  function extractTurnPrompt(turnEl) {
    if (!turnEl) return { title: uiText('[Attachment]', '[附件]'), body: '', raw: '' };
    const queryLines = turnEl.querySelectorAll ? turnEl.querySelectorAll('.query-text-line') : [];
    if (queryLines && queryLines.length > 0) {
      const lines = Array.from(queryLines)
        .map((line) => (line.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      const joined = lines.join('\n');
      if (joined) {
        return { ...cleanPromptLines(joined), raw: joined };
      }
    }

    const bubble =
      turnEl.querySelector?.(
        '[data-testid="user-prompt-content"], [data-testid="user-prompt-bubble"], .user-query-bubble-with-background, .query-text, .user-query-text'
      ) || turnEl;
    const cloneText = (bubble.innerText || bubble.textContent || '').trim();
    return { ...cleanPromptLines(cloneText), raw: cloneText };
  }

  function severityLevel(usedPct) {
    if (!Number.isFinite(usedPct)) return 'normal';
    if (usedPct >= 85) return 'high';
    if (usedPct >= 60) return 'warn';
    return 'normal';
  }

  // ---------------------------------------------------------------------------
  // Storage helpers
  // ---------------------------------------------------------------------------

  function safeGetStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeSetStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore private mode / quota errors
    }
  }

  function loadDisplayMode() {
    return safeGetStorage(STORAGE_KEYS.mode) === 'remaining' ? 'remaining' : 'used';
  }

  function loadCachedQuota(accountIndex) {
    const raw = safeGetStorage(STORAGE_KEYS.cachePrefix + accountIndex);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && parsed.ok ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveCachedQuota(accountIndex, data) {
    if (!data || !data.ok) return;
    safeSetStorage(STORAGE_KEYS.cachePrefix + accountIndex, JSON.stringify(data));
  }

  function loadBookmarks(convKey) {
    if (!convKey) return new Set();
    const raw = safeGetStorage(STORAGE_KEYS.bookmarksPrefix + convKey);
    if (!raw) return new Set();
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
    } catch {
      return new Set();
    }
  }

  function saveBookmarks(convKey, set) {
    if (!convKey) return;
    safeSetStorage(STORAGE_KEYS.bookmarksPrefix + convKey, JSON.stringify(Array.from(set)));
  }

  // ---------------------------------------------------------------------------
  // Stylesheet (Material 3 / Gemini Web + Right-Side Codex Timeline)
  // ---------------------------------------------------------------------------

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = h('style', { id: STYLE_ID });
    style.textContent = `
      :root {
        --gxu-font: 'Google Sans', 'Google Sans Text', Roboto, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        --gxu-text-primary: #1f1f1f;
        --gxu-text-secondary: #5f6368;
        --gxu-text-muted: #747775;
        --gxu-surface: rgba(255, 255, 255, 0.97);
        --gxu-surface-hover: rgba(68, 71, 70, 0.08);
        --gxu-border: rgba(68, 71, 70, 0.13);
        --gxu-shadow: 0 8px 28px rgba(0, 0, 0, 0.10), 0 1px 4px rgba(0, 0, 0, 0.05);
        --gxu-track: rgba(68, 71, 70, 0.14);
        --gxu-accent-5h: #0b57d0;
        --gxu-accent-wk: #4c8df6;
        --gxu-accent-warn: #d97706;
        --gxu-accent-high: #d93025;
        --gxu-tick-idle: rgba(68, 71, 70, 0.28);
        --gxu-tick-hover: rgba(31, 31, 31, 0.62);
        --gxu-tick-active: #1f1f1f;
        --gxu-highlight-ring: rgba(11, 87, 208, 0.18);
      }

      html[data-gxu-theme="dark"] {
        --gxu-text-primary: #e3e3e3;
        --gxu-text-secondary: #c4c7c5;
        --gxu-text-muted: #8e918f;
        --gxu-surface: rgba(36, 38, 41, 0.97);
        --gxu-surface-hover: rgba(196, 199, 197, 0.10);
        --gxu-border: rgba(255, 255, 255, 0.11);
        --gxu-shadow: 0 10px 32px rgba(0, 0, 0, 0.44), 0 2px 6px rgba(0, 0, 0, 0.24);
        --gxu-track: rgba(196, 199, 197, 0.18);
        --gxu-accent-5h: #a8c7fa;
        --gxu-accent-wk: #7cacf8;
        --gxu-accent-warn: #fdd663;
        --gxu-accent-high: #f28b82;
        --gxu-tick-idle: rgba(196, 199, 197, 0.28);
        --gxu-tick-hover: rgba(227, 227, 227, 0.68);
        --gxu-tick-active: #e3e3e3;
        --gxu-highlight-ring: rgba(168, 199, 250, 0.22);
      }

      /* Flat, flush badge in the sidebar footer gap (isolated on body to prevent Angular hover/reflow loops) */
      .gxu-avatar-quota {
        position: fixed;
        z-index: 950;
        display: inline-flex;
        flex-direction: column;
        justify-content: center;
        gap: 4px;
        padding: 6px 8px;
        margin: 0;
        min-height: 34px;
        border-radius: 8px;
        background: transparent;
        border: none;
        box-shadow: none;
        font-family: var(--gxu-font);
        font-variant-numeric: tabular-nums;
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        touch-action: manipulation;
        width: 98px;
        box-sizing: border-box;
        transition: background-color 120ms ease;
      }

      .gxu-avatar-quota * {
        pointer-events: none;
      }

      .gxu-avatar-quota:hover,
      .gxu-avatar-quota[data-open="true"] {
        background: var(--gxu-surface-hover);
      }

      .gxu-avatar-quota[data-hidden="true"] {
        display: none !important;
      }

      .gxu-quota-mini-row {
        display: grid;
        grid-template-columns: max-content 1fr auto;
        align-items: center;
        gap: 5px;
        line-height: 1;
      }

      .gxu-quota-mini-label {
        font-size: 10.5px;
        font-weight: 500;
        color: var(--gxu-text-secondary);
        letter-spacing: 0.01em;
      }

      .gxu-quota-mini-track {
        height: 3.5px;
        min-width: 0;
        border-radius: 999px;
        background: var(--gxu-track);
        overflow: hidden;
        position: relative;
      }

      .gxu-quota-mini-fill {
        height: 100%;
        width: 0%;
        border-radius: 999px;
        background: var(--gxu-accent-5h);
        transition: width 260ms cubic-bezier(0.2, 0, 0, 1), background-color 200ms ease;
      }

      .gxu-quota-mini-row[data-window="weekly"] .gxu-quota-mini-fill {
        background: var(--gxu-accent-wk);
      }

      .gxu-quota-mini-fill[data-level="warn"] {
        background: var(--gxu-accent-warn) !important;
      }

      .gxu-quota-mini-fill[data-level="high"] {
        background: var(--gxu-accent-high) !important;
      }

      .gxu-quota-mini-val {
        font-size: 10.5px;
        font-weight: 500;
        color: var(--gxu-text-secondary);
        text-align: right;
        min-width: 24px;
      }

      .gxu-avatar-quota:hover .gxu-quota-mini-val,
      .gxu-avatar-quota[data-open="true"] .gxu-quota-mini-val {
        color: var(--gxu-text-primary);
      }

      .gxu-avatar-quota[data-loading="true"] .gxu-quota-mini-val {
        opacity: 0.6;
      }

      .gxu-quota-popover {
        position: fixed;
        z-index: 2200;
        width: 272px;
        padding: 14px 15px;
        border-radius: 16px;
        background: var(--gxu-surface);
        border: 1px solid var(--gxu-border);
        box-shadow: var(--gxu-shadow);
        backdrop-filter: blur(14px);
        font-family: var(--gxu-font);
        font-variant-numeric: tabular-nums;
        color: var(--gxu-text-primary);
        opacity: 0;
        transform: translateY(6px) scale(0.98);
        pointer-events: none;
        transition: opacity 150ms ease, transform 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .gxu-quota-popover[data-open="true"] {
        opacity: 1;
        transform: translateY(0) scale(1);
        pointer-events: auto;
      }

      .gxu-pop-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 11px;
      }

      .gxu-pop-title {
        font-size: 13px;
        font-weight: 600;
        color: var(--gxu-text-primary);
      }

      .gxu-pop-actions {
        display: flex;
        align-items: center;
        gap: 4px;
      }

      .gxu-icon-btn {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--gxu-text-secondary);
        border-radius: 8px;
        padding: 4px 6px;
        font-size: 11px;
        font-family: var(--gxu-font);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 3px;
        transition: background-color 140ms ease, color 140ms ease;
        text-decoration: none;
      }

      .gxu-icon-btn:hover {
        background: var(--gxu-surface-hover);
        color: var(--gxu-text-primary);
      }

      .gxu-icon-btn[data-spinning="true"] svg {
        animation: gxu-spin 0.8s linear infinite;
      }

      @keyframes gxu-spin {
        to { transform: rotate(360deg); }
      }

      .gxu-pop-section + .gxu-pop-section {
        margin-top: 11px;
        padding-top: 10px;
        border-top: 1px solid var(--gxu-border);
      }

      .gxu-pop-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        margin-bottom: 5px;
      }

      .gxu-pop-label {
        font-size: 12px;
        font-weight: 500;
        color: var(--gxu-text-primary);
      }

      .gxu-pop-pct {
        font-size: 12px;
        font-weight: 600;
        color: var(--gxu-text-primary);
      }

      .gxu-pop-track {
        height: 6px;
        border-radius: 999px;
        background: var(--gxu-track);
        overflow: hidden;
        margin-bottom: 5px;
      }

      .gxu-pop-fill {
        height: 100%;
        width: 0%;
        border-radius: 999px;
        background: var(--gxu-accent-5h);
        transition: width 260ms cubic-bezier(0.2, 0, 0, 1);
      }

      .gxu-pop-section[data-window="weekly"] .gxu-pop-fill {
        background: var(--gxu-accent-wk);
      }

      .gxu-pop-fill[data-level="warn"] {
        background: var(--gxu-accent-warn) !important;
      }

      .gxu-pop-fill[data-level="high"] {
        background: var(--gxu-accent-high) !important;
      }

      .gxu-pop-meta {
        font-size: 11px;
        color: var(--gxu-text-secondary);
        display: flex;
        justify-content: space-between;
        gap: 6px;
      }

      .gxu-pop-footer {
        margin-top: 11px;
        padding-top: 8px;
        border-top: 1px solid var(--gxu-border);
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        color: var(--gxu-text-muted);
      }

      /* Right-Side Codex Desktop-Style Turn Timeline Rail */
      .gxu-timeline-rail {
        position: fixed;
        top: 50%;
        right: 18px;
        left: auto;
        transform: translateY(-50%);
        z-index: 940;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        max-height: 64vh;
        overflow-y: auto;
        overflow-x: visible;
        scrollbar-width: none;
        padding: 6px 4px;
        user-select: none;
        transition: right 180ms cubic-bezier(0.2, 0, 0, 1), opacity 160ms ease;
      }

      .gxu-timeline-rail::-webkit-scrollbar {
        display: none;
      }

      .gxu-timeline-rail[data-hidden="true"] {
        opacity: 0;
        pointer-events: none;
      }

      .gxu-timeline-item {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 4px;
        width: 28px;
        height: var(--gxu-tick-row-h, 13px);
        padding: 0 2px;
        cursor: pointer;
        flex: 0 0 auto;
        box-sizing: border-box;
      }

      .gxu-timeline-tick {
        height: 2px;
        width: 10px;
        border-radius: 999px;
        background: var(--gxu-tick-idle);
        transition: width 150ms cubic-bezier(0.2, 0, 0, 1), background-color 150ms ease, height 150ms ease;
      }

      .gxu-timeline-item:hover .gxu-timeline-tick,
      .gxu-timeline-item[data-hovered="true"] .gxu-timeline-tick {
        width: 16px;
        background: var(--gxu-tick-hover);
      }

      .gxu-timeline-item[data-active="true"] .gxu-timeline-tick {
        width: 19px;
        height: 2.2px;
        background: var(--gxu-tick-active);
      }

      .gxu-timeline-item[data-bookmarked="true"] .gxu-timeline-tick {
        background: var(--gxu-accent-5h);
      }

      .gxu-timeline-dot {
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: var(--gxu-accent-5h);
        opacity: 0;
        transform: scale(0.5);
        transition: opacity 140ms ease, transform 140ms ease;
      }

      .gxu-timeline-item[data-bookmarked="true"] .gxu-timeline-dot {
        opacity: 1;
        transform: scale(1);
      }

      /* Codex Hover Preview Card (opens to the left of the right-side rail) */
      .gxu-timeline-card {
        position: fixed;
        z-index: 2150;
        width: 292px;
        max-width: calc(100vw - 80px);
        padding: 12px 14px;
        border-radius: 14px;
        background: var(--gxu-surface);
        border: 1px solid var(--gxu-border);
        box-shadow: var(--gxu-shadow);
        backdrop-filter: blur(14px);
        font-family: var(--gxu-font);
        color: var(--gxu-text-primary);
        cursor: pointer;
        opacity: 0;
        transform: translateX(4px) scale(0.985);
        pointer-events: none;
        transition: opacity 130ms ease, transform 130ms cubic-bezier(0.2, 0, 0, 1);
      }

      .gxu-timeline-card[data-open="true"] {
        opacity: 1;
        transform: translateX(0) scale(1);
        pointer-events: auto;
      }

      .gxu-tc-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 8px;
      }

      .gxu-tc-title {
        font-size: 13px;
        font-weight: 600;
        line-height: 1.44;
        color: var(--gxu-text-primary);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        word-break: break-word;
        flex: 1 1 auto;
      }

      .gxu-tc-bookmark {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--gxu-text-muted);
        padding: 3px;
        margin: -2px -3px 0 0;
        border-radius: 6px;
        cursor: pointer;
        flex: 0 0 auto;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: color 140ms ease, background-color 140ms ease;
      }

      .gxu-tc-bookmark:hover {
        background: var(--gxu-surface-hover);
        color: var(--gxu-text-primary);
      }

      .gxu-tc-bookmark[data-active="true"] {
        color: var(--gxu-accent-5h);
      }

      .gxu-tc-body {
        margin-top: 6px;
        font-size: 12.2px;
        font-weight: 400;
        line-height: 1.48;
        color: var(--gxu-text-secondary);
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
        word-break: break-word;
      }

      .gxu-tc-body:empty {
        display: none;
      }

      @keyframes gxu-turn-pulse {
        0% { box-shadow: 0 0 0 0 var(--gxu-highlight-ring); }
        45% { box-shadow: 0 0 0 6px var(--gxu-highlight-ring); }
        100% { box-shadow: 0 0 0 0 transparent; }
      }

      .gxu-turn-flash {
        border-radius: 16px;
        animation: gxu-turn-pulse 1.2s ease-out;
      }

      .gxu-menu-export-item--fallback {
        display: flex;
        align-items: center;
        gap: 16px;
        width: 100%;
        min-height: 48px;
        padding: 0 12px;
        border: none;
        background: transparent;
        color: var(--gxu-text-primary);
        font-family: var(--gxu-font);
        font-size: 14px;
        font-weight: 400;
        line-height: 20px;
        text-align: left;
        cursor: pointer;
        box-sizing: border-box;
      }

      .gxu-menu-export-item--fallback:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-icon-btn[data-exported="true"] {
        color: var(--gxu-accent-5h);
      }

      html.gxu-auto-thinking-stealth .cdk-overlay-container,
      html.gxu-auto-thinking-stealth [data-base-ui-portal] {
        opacity: 0 !important;
        pointer-events: none !important;
      }

      .gxu-pop-toggle {
        border: 1px solid var(--gxu-border);
        border-radius: 999px;
        background: transparent;
        color: var(--gxu-text-secondary);
        font-family: var(--gxu-font);
        font-size: 11px;
        font-weight: 500;
        padding: 2px 8px;
        cursor: pointer;
        transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
      }

      .gxu-pop-toggle:hover {
        background: var(--gxu-surface-hover);
        color: var(--gxu-text-primary);
      }

      .gxu-pop-toggle[data-enabled="true"] {
        color: var(--gxu-accent-5h);
        border-color: var(--gxu-accent-5h);
      }

      .gxu-pop-toggle[data-workspace-mode="task"] {
        opacity: 0.65;
      }

      .gxu-pop-title-wrap {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .gxu-mode-pill {
        display: inline-flex;
        align-items: center;
        padding: 1px 6px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 600;
        letter-spacing: 0.02em;
        line-height: 1.4;
        border: 1px solid var(--gxu-border);
        color: var(--gxu-text-secondary);
        background: var(--gxu-surface-hover);
      }

      .gxu-mode-pill[data-mode="chat"] {
        color: var(--gxu-accent-5h);
      }

      .gxu-mode-pill[data-mode="task"] {
        color: var(--gxu-accent-warn);
      }

      .gxu-mode-pill[data-hidden="true"] {
        display: none !important;
      }

      /* ------------------------------------------------------------------- */
      /* Sidebar Projects Section & Floating Pickers/Modals                  */
      /* ------------------------------------------------------------------- */
      .gxu-projects-section {
        display: flex;
        flex-direction: column;
        width: 100%;
        padding: 8px 8px 4px;
        box-sizing: border-box;
        font-family: "Google Sans Flex", "Google Sans Text", "Google Sans", var(--gxu-font);
        color: var(--gxu-text-primary);
      }

      .gxu-lumi-sym {
        font-family: "Luminous Symbols", "Google Symbols", "Material Symbols Outlined", "Material Symbols Rounded", sans-serif;
        font-weight: normal;
        font-style: normal;
        line-height: 1;
        letter-spacing: normal;
        text-transform: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        white-space: nowrap;
        word-wrap: normal;
        direction: ltr;
        font-variation-settings: "FILL" 0, "GRAD" 0, "ROND" 100, "opsz" 20, "wght" 320;
        -webkit-font-smoothing: antialiased;
        user-select: none;
        flex: 0 0 auto;
      }

      .gxu-projects-section[data-hidden="true"] {
        display: none !important;
      }

      .gxu-proj-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        height: 32px;
        padding: 0 6px 0 10px;
        margin-bottom: 2px;
        user-select: none;
      }

      .gxu-proj-title-btn {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--gxu-text-secondary);
        font-family: inherit;
        font-size: 13px;
        font-weight: 500;
        padding: 2px 6px 2px 0;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        border-radius: 8px;
        transition: color 120ms ease;
      }

      .gxu-proj-title-btn:hover {
        color: var(--gxu-text-primary);
      }

      .gxu-proj-chevron {
        transition: transform 150ms ease;
        flex: 0 0 auto;
      }

      .gxu-proj-chevron[data-collapsed="true"] {
        transform: rotate(-90deg);
      }

      .gxu-proj-header-actions {
        display: inline-flex;
        align-items: center;
        gap: 2px;
      }

      .gxu-proj-icon-btn {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--gxu-text-secondary);
        width: 24px;
        height: 24px;
        padding: 0;
        border-radius: 6px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: background-color 120ms ease, color 120ms ease, opacity 120ms ease;
      }

      .gxu-proj-icon-btn:hover {
        background: var(--gxu-surface-hover);
        color: var(--gxu-text-primary);
      }

      .gxu-proj-icon-btn[data-active="true"] {
        color: var(--gxu-accent-5h);
      }

      .gxu-proj-icon-btn[data-hidden="true"] {
        display: none !important;
      }

      .gxu-proj-list {
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .gxu-proj-list[data-hidden="true"] {
        display: none !important;
      }

      .gxu-proj-new-row {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--gxu-text-secondary);
        font-family: var(--gxu-font);
        font-size: 13px;
        font-weight: 400;
        height: 32px;
        width: 100%;
        padding: 0 10px;
        border-radius: 8px;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 10px;
        text-align: left;
        box-sizing: border-box;
        transition: background-color 120ms ease, color 120ms ease;
      }

      .gxu-proj-new-row:hover {
        background: var(--gxu-surface-hover);
        color: var(--gxu-text-primary);
      }

      .gxu-proj-folder {
        display: flex;
        flex-direction: column;
      }

      .gxu-proj-row {
        display: flex;
        align-items: center;
        height: 32px;
        padding: 0 6px 0 10px;
        border-radius: 9999px;
        cursor: pointer;
        gap: 6px;
        box-sizing: border-box;
        transition: background-color 120ms ease;
      }

      .gxu-proj-row:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-proj-row[data-active="true"] {
        background: var(--gxu-surface-hover);
      }

      .gxu-proj-row[data-active="true"] .gxu-proj-name {
        font-weight: 600;
        color: var(--gxu-text-primary);
      }

      .gxu-proj-row[data-active="true"] .gxu-proj-count {
        font-weight: 600;
        color: var(--gxu-text-primary);
      }

      .gxu-proj-row-main {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 10px;
        height: 100%;
      }

      .gxu-proj-folder-icon {
        flex: 0 0 auto;
        width: 20px;
        height: 20px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .gxu-proj-name {
        flex: 1 1 auto;
        min-width: 0;
        font-size: 14px;
        font-weight: 400;
        color: var(--gxu-text-primary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .gxu-proj-count {
        flex: 0 0 auto;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        color: var(--gxu-text-muted);
        padding: 0 4px;
      }

      .gxu-proj-row-actions {
        display: inline-flex;
        align-items: center;
        gap: 1px;
        flex: 0 0 auto;
      }

      .gxu-proj-new-chat,
      .gxu-proj-more {
        opacity: 0;
        flex: 0 0 auto;
      }

      .gxu-proj-row:hover .gxu-proj-new-chat,
      .gxu-proj-row:focus-within .gxu-proj-new-chat,
      .gxu-proj-row:hover .gxu-proj-more,
      .gxu-proj-row:focus-within .gxu-proj-more {
        opacity: 1;
      }

      .gxu-proj-items {
        display: flex;
        flex-direction: column;
        gap: 1px;
        padding-left: 14px;
        margin: 1px 0 3px;
      }

      .gxu-proj-items[data-hidden="true"] {
        display: none !important;
      }

      .gxu-proj-empty {
        font-size: 11.5px;
        color: var(--gxu-text-muted);
        padding: 4px 10px 6px;
        user-select: none;
      }

      .gxu-proj-chat-row {
        display: flex;
        align-items: center;
        height: 30px;
        padding: 0 6px 0 10px;
        border-radius: 9999px;
        gap: 4px;
        box-sizing: border-box;
        transition: background-color 120ms ease;
      }

      .gxu-proj-chat-row:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-proj-chat-row[data-active="true"] {
        background: var(--gxu-surface-hover);
      }

      .gxu-proj-chat-link,
      .gxu-proj-chat-link:visited,
      .gxu-proj-chat-link:hover,
      .gxu-proj-chat-link:active {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 6px;
        height: 100%;
        text-decoration: none !important;
        color: var(--gxu-text-primary) !important;
        font-size: 13px;
        font-weight: 400;
      }

      .gxu-proj-chat-row[data-active="true"] .gxu-proj-chat-link,
      .gxu-proj-chat-row[data-active="true"] .gxu-proj-chat-link:visited {
        font-weight: 600;
        color: var(--gxu-text-primary) !important;
      }

      .gxu-proj-chat-dot {
        width: 5px;
        height: 5px;
        border-radius: 50%;
        flex: 0 0 auto;
        opacity: 0.85;
      }

      .gxu-proj-chat-title {
        flex: 1 1 auto;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .gxu-proj-chat-remove {
        opacity: 0;
        flex: 0 0 auto;
        width: 22px;
        height: 22px;
      }

      .gxu-proj-chat-row:hover .gxu-proj-chat-remove,
      .gxu-proj-chat-row:focus-within .gxu-proj-chat-remove {
        opacity: 1;
      }

      [data-gxu-nb-hidden="true"] {
        display: none !important;
      }

      [data-gxu-dot-host="true"] {
        position: relative !important;
      }

      [data-gxu-proj-dot="true"]::after {
        content: '';
        position: absolute;
        left: 3px;
        top: 50%;
        transform: translateY(-50%);
        width: 3px;
        height: 14px;
        border-radius: 999px;
        background: var(--gxu-proj-color, #4285F4);
        pointer-events: none;
        z-index: 1;
      }

      .gxu-webdav-field {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-bottom: 10px;
      }

      .gxu-webdav-label {
        font-size: 11.5px;
        font-weight: 500;
        color: var(--gxu-text-muted);
      }

      .gxu-webdav-check {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 13px;
        color: var(--gxu-text-primary);
        margin: 6px 0 10px;
        cursor: pointer;
      }

      .gxu-webdav-status {
        font-size: 12px;
        color: var(--gxu-text-muted);
        min-height: 16px;
        margin-bottom: 10px;
        word-break: break-word;
      }

      .gxu-webdav-status[data-error="true"] {
        color: var(--gxu-danger, #d93025);
      }

      #gxu-menu-project-item {
        display: flex !important;
        align-items: center !important;
        flex-wrap: nowrap !important;
        white-space: nowrap !important;
        gap: 8px;
      }

      #gxu-menu-project-item > :not(.gxu-submenu-arrow):not(mat-icon):not(svg):not([aria-hidden="true"]),
      #gxu-menu-project-item .mat-mdc-menu-item-text,
      #gxu-menu-project-item .mdc-list-item__primary-text {
        flex: 1 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .gxu-submenu-arrow {
        margin-left: auto;
        padding-left: 8px;
        display: inline-flex;
        align-items: center;
        color: var(--gxu-text-muted);
        flex: 0 0 auto;
        flex-shrink: 0;
        pointer-events: none;
      }

      /* Floating Project Picker & Folder Action Menu */
      .gxu-floating-menu {
        position: fixed;
        z-index: 2350;
        min-width: 210px;
        max-width: 270px;
        padding: 6px;
        border-radius: 12px;
        background: var(--gxu-surface);
        border: 1px solid var(--gxu-border);
        box-shadow: var(--gxu-shadow);
        backdrop-filter: blur(14px);
        font-family: var(--gxu-font);
        color: var(--gxu-text-primary);
        display: none;
        flex-direction: column;
        gap: 2px;
        box-sizing: border-box;
      }

      .gxu-floating-menu[data-open="true"] {
        display: flex;
      }

      .gxu-fm-head {
        font-size: 11px;
        font-weight: 600;
        color: var(--gxu-text-muted);
        padding: 4px 8px 5px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .gxu-fm-sep {
        height: 1px;
        background: var(--gxu-border);
        margin: 4px 4px;
      }

      .gxu-fm-item {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--gxu-text-primary);
        font-family: var(--gxu-font);
        font-size: 13px;
        height: 32px;
        width: 100%;
        padding: 0 8px;
        border-radius: 8px;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 8px;
        text-align: left;
        box-sizing: border-box;
        transition: background-color 120ms ease;
      }

      .gxu-fm-item:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-fm-item[data-danger="true"] {
        color: var(--gxu-accent-high);
      }

      .gxu-fm-label {
        flex: 1 1 auto;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .gxu-fm-check {
        flex: 0 0 auto;
        font-size: 12px;
        color: var(--gxu-accent-5h);
        font-weight: 600;
      }

      /* Project Create / Rename Modal */
      .gxu-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 2450;
        background: rgba(0, 0, 0, 0.42);
        display: none;
        align-items: center;
        justify-content: center;
        font-family: var(--gxu-font);
      }

      .gxu-modal-backdrop[data-open="true"] {
        display: flex;
      }

      .gxu-modal-card {
        width: 340px;
        max-width: calc(100vw - 32px);
        padding: 18px 18px 16px;
        border-radius: 16px;
        background: var(--gxu-surface);
        border: 1px solid var(--gxu-border);
        box-shadow: var(--gxu-shadow);
        color: var(--gxu-text-primary);
        display: flex;
        flex-direction: column;
        gap: 12px;
        box-sizing: border-box;
      }

      .gxu-modal-title {
        font-size: 15px;
        font-weight: 600;
        color: var(--gxu-text-primary);
      }

      .gxu-modal-input {
        width: 100%;
        height: 36px;
        padding: 0 11px;
        border-radius: 10px;
        border: 1px solid var(--gxu-border);
        background: transparent;
        color: var(--gxu-text-primary);
        font-family: var(--gxu-font);
        font-size: 13.5px;
        box-sizing: border-box;
        outline: none;
      }

      .gxu-modal-input:focus {
        border-color: var(--gxu-accent-5h);
      }

      .gxu-modal-colors {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .gxu-color-swatch {
        appearance: none;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        border: 2px solid transparent;
        padding: 0;
        cursor: pointer;
        transition: transform 120ms ease, box-shadow 120ms ease;
      }

      .gxu-color-swatch:hover {
        transform: scale(1.12);
      }

      .gxu-color-swatch[data-selected="true"] {
        box-shadow: 0 0 0 2px var(--gxu-surface), 0 0 0 4px var(--gxu-text-primary);
      }

      .gxu-modal-icons {
        display: grid;
        grid-template-columns: repeat(9, 1fr);
        gap: 5px;
      }

      .gxu-icon-swatch {
        appearance: none;
        width: 34px;
        height: 34px;
        border-radius: 10px;
        border: 1px solid transparent;
        background: transparent;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        cursor: pointer;
        transition: background-color 120ms ease, border-color 120ms ease, transform 120ms ease;
      }

      .gxu-icon-swatch:hover {
        background: var(--gxu-surface-hover);
        transform: scale(1.06);
      }

      .gxu-icon-swatch[data-selected="true"] {
        background: var(--gxu-surface-hover);
        border-color: var(--gxu-accent-5h);
      }

      .gxu-modal-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 2px;
      }

      .gxu-modal-btn {
        appearance: none;
        border: 1px solid var(--gxu-border);
        background: transparent;
        color: var(--gxu-text-primary);
        font-family: var(--gxu-font);
        font-size: 13px;
        font-weight: 500;
        padding: 6px 14px;
        border-radius: 999px;
        cursor: pointer;
        transition: background-color 120ms ease, opacity 120ms ease;
      }

      .gxu-modal-btn:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-modal-btn[data-primary="true"] {
        background: var(--gxu-accent-5h);
        border-color: var(--gxu-accent-5h);
        color: #ffffff;
      }

      html[data-gxu-theme="dark"] .gxu-modal-btn[data-primary="true"] {
        color: #062e6f;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  // ---------------------------------------------------------------------------
  // Theme Sync
  // ---------------------------------------------------------------------------

  function detectTheme() {
    const themeHost = document.querySelector('.theme-host');
    if (themeHost) {
      if (themeHost.classList.contains('dark-theme')) return 'dark';
      if (themeHost.classList.contains('light-theme')) return 'light';
    }
    if (document.body?.classList.contains('dark-theme') || document.documentElement.classList.contains('dark-theme')) {
      return 'dark';
    }
    try {
      const bg = getComputedStyle(document.body || document.documentElement).backgroundColor;
      const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const lum = (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000;
        return lum < 110 ? 'dark' : 'light';
      }
    } catch {
      // Ignore in headless test contexts
    }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function syncTheme() {
    const mode = detectTheme();
    if (document.documentElement.getAttribute('data-gxu-theme') !== mode) {
      document.documentElement.setAttribute('data-gxu-theme', mode);
    }
  }

  // ---------------------------------------------------------------------------
  // Quota Fetching & Signature Auto-Discovery
  // ---------------------------------------------------------------------------

  let currentQuota = null;
  let quotaInFlight = null;
  let quotaInFlightAccount = null;
  let displayMode = loadDisplayMode();
  let isGenerating = false;

  async function discoverLatestSignature(accountIndex) {
    const scripts = Array.from(document.querySelectorAll('script[type="importmap"], script'));
    let bundleUrl = '';
    for (const s of scripts) {
      const url = extractBundleUrlFromHtml(s.textContent || s.src || '');
      if (url) {
        bundleUrl = url;
        break;
      }
    }

    if (!bundleUrl) {
      try {
        const prefix = getAccountPrefix(accountIndex);
        const usageRes = await fetch(`${ORIGIN}${prefix}/usage`, {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (usageRes.ok) {
          bundleUrl = extractBundleUrlFromHtml(await usageRes.text());
        }
      } catch {
        // Ignore network errors
      }
    }

    if (!bundleUrl) return '';

    try {
      const bundleRes = await fetch(bundleUrl, {
        mode: 'cors',
        credentials: 'omit',
        cache: 'force-cache',
      });
      if (!bundleRes.ok) return '';
      const sig = extractQuerySignatureFromBundle(await bundleRes.text());
      if (sig) safeSetStorage(STORAGE_KEYS.sig, sig);
      return sig;
    } catch {
      return '';
    }
  }

  async function queryWithSignature(accountIndex, signature) {
    const prefix = getAccountPrefix(accountIndex);
    const headers = { Accept: 'application/json' };
    if (accountIndex !== '0') {
      headers['X-Goog-AuthUser'] = accountIndex;
    }

    for (const vars of QUERY_VARIANTS) {
      const url = buildExecuteQueryUrl(accountIndex, signature, vars);
      try {
        const res = await fetch(url, {
          method: 'GET',
          mode: 'same-origin',
          credentials: 'same-origin',
          redirect: 'error',
          cache: 'no-store',
          headers,
          referrer: `${ORIGIN}${prefix}/usage`,
        });
        if (res.status === 401 || res.status === 403) {
          return { ok: false, reason: 'signed_out' };
        }
        if (!res.ok) continue;
        const parsed = parseGraphqlUsageResponse(await res.text());
        if (parsed.ok || parsed.reason === 'signed_out') return parsed;
      } catch {
        // Try next query variable shape
      }
    }
    return { ok: false, reason: 'signature_failed' };
  }

  async function refreshQuota({ force = false } = {}) {
    const accountIndex = getAccountIndex();
    if (!force && currentQuota?.ok && currentQuota.accountIndex === accountIndex) {
      if (Date.now() - currentQuota.fetchedAt < REFRESH_TTL_MS) {
        return currentQuota;
      }
    }
    if (quotaInFlight) {
      if (quotaInFlightAccount === accountIndex) return quotaInFlight;
      await quotaInFlight;
      return refreshQuota({ force });
    }

    quotaInFlightAccount = accountIndex;
    setQuotaLoading(true);
    quotaInFlight = (async () => {
      try {
        const storedSig = safeGetStorage(STORAGE_KEYS.sig);
        const candidates = Array.from(new Set([storedSig, ...DEFAULT_SIGNATURES].filter(Boolean)));

        for (const sig of candidates) {
          const result = await queryWithSignature(accountIndex, sig);
          if (getAccountIndex() !== accountIndex) return { ok: false, reason: 'account_changed' };
          if (result.ok) {
            result.accountIndex = accountIndex;
            currentQuota = result;
            saveCachedQuota(accountIndex, result);
            safeSetStorage(STORAGE_KEYS.sig, sig);
            renderQuotaUI();
            return result;
          }
          if (result.reason === 'signed_out') {
            currentQuota = { ok: false, reason: 'signed_out', accountIndex };
            renderQuotaUI();
            return currentQuota;
          }
        }

        const discovered = await discoverLatestSignature(accountIndex);
        if (discovered && !candidates.includes(discovered)) {
          const retry = await queryWithSignature(accountIndex, discovered);
          if (getAccountIndex() !== accountIndex) return { ok: false, reason: 'account_changed' };
          if (retry.ok) {
            retry.accountIndex = accountIndex;
            currentQuota = retry;
            saveCachedQuota(accountIndex, retry);
            renderQuotaUI();
            return retry;
          }
        }

        if (getAccountIndex() !== accountIndex) return { ok: false, reason: 'account_changed' };
        if (!currentQuota || currentQuota.accountIndex !== accountIndex) {
          currentQuota = { ok: false, reason: 'unavailable', accountIndex };
        }
        renderQuotaUI();
        return currentQuota;
      } finally {
        quotaInFlight = null;
        quotaInFlightAccount = null;
        setQuotaLoading(false);
      }
    })();

    return quotaInFlight;
  }

  // ---------------------------------------------------------------------------
  // Sidebar Avatar Quota Widget & Popover UI
  // ---------------------------------------------------------------------------

  let badgeEl = null;
  let popoverEl = null;
  let uiRefs = {};
  let popoverOpen = false;

  function createQuotaDOM() {
    if (badgeEl && popoverEl) return;

    const mini5hFill = h('div', { className: 'gxu-quota-mini-fill', id: 'gxu-mini-5h-fill' });
    const mini5hVal = h('span', { className: 'gxu-quota-mini-val', id: 'gxu-mini-5h-val', textContent: '--%' });
    const miniWkFill = h('div', { className: 'gxu-quota-mini-fill', id: 'gxu-mini-wk-fill' });
    const miniWkVal = h('span', { className: 'gxu-quota-mini-val', id: 'gxu-mini-wk-val', textContent: '--%' });

    badgeEl = h(
      'div',
      {
        className: 'gxu-avatar-quota',
        id: 'gxu-avatar-quota',
        role: 'button',
        tabindex: '0',
        'aria-label': uiText('View 5-hour and weekly usage limits', '查看 5 小时和每周用量上限'),
        'aria-expanded': 'false',
        'data-slot': 'fixed-gap',
        'data-hidden': 'true',
      },
      [
        h('div', { className: 'gxu-quota-mini-row', 'data-window': '5h' }, [
          h('span', { className: 'gxu-quota-mini-label', textContent: uiText('5h', '5小时') }),
          h('div', { className: 'gxu-quota-mini-track' }, [mini5hFill]),
          mini5hVal,
        ]),
        h('div', { className: 'gxu-quota-mini-row', 'data-window': 'weekly' }, [
          h('span', { className: 'gxu-quota-mini-label', textContent: uiText('7d', '7天') }),
          h('div', { className: 'gxu-quota-mini-track' }, [miniWkFill]),
          miniWkVal,
        ]),
      ]
    );

    const modeBtn = h('button', {
      type: 'button',
      className: 'gxu-icon-btn',
      id: 'gxu-mode-btn',
      title: uiText('Switch between Used % and Left %', '切换已用与剩余百分比'),
      textContent: uiText('Used', '已用'),
    });

    const refreshIcon = svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: '13',
        height: '13',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      [
        svg('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' }),
        svg('polyline', { points: '21 3 21 9 15 9' }),
      ]
    );

    const refreshBtn = h(
      'button',
      {
        type: 'button',
        className: 'gxu-icon-btn',
        id: 'gxu-refresh-btn',
        title: uiText('Refresh usage limits', '刷新用量'),
      },
      [refreshIcon]
    );

    const usageLink = h('a', {
      className: 'gxu-icon-btn',
      id: 'gxu-usage-link',
      target: '_blank',
      rel: 'noopener noreferrer',
      title: uiText('Open Usage limits page', '打开用量上限页面'),
      textContent: '↗',
    });

    const exportIcon = svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: '13',
        height: '13',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      [
        svg('path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }),
        svg('polyline', { points: '7 10 12 15 17 10' }),
        svg('line', { x1: '12', y1: '15', x2: '12', y2: '3' }),
      ]
    );

    const exportBtn = h(
      'button',
      {
        type: 'button',
        className: 'gxu-icon-btn',
        id: 'gxu-export-btn',
        title: uiText('Export conversation as Markdown', '将对话导出为 Markdown'),
      },
      [exportIcon]
    );

    const pop5hPct = h('span', { className: 'gxu-pop-pct', id: 'gxu-pop-5h-pct', textContent: '--%' });
    const pop5hFill = h('div', { className: 'gxu-pop-fill', id: 'gxu-pop-5h-fill' });
    const pop5hSub = h('span', { id: 'gxu-pop-5h-sub', textContent: uiText('Loading…', '加载中…') });
    const pop5hRem = h('span', { id: 'gxu-pop-5h-rem', textContent: '' });

    const popWkPct = h('span', { className: 'gxu-pop-pct', id: 'gxu-pop-wk-pct', textContent: '--%' });
    const popWkFill = h('div', { className: 'gxu-pop-fill', id: 'gxu-pop-wk-fill' });
    const popWkSub = h('span', { id: 'gxu-pop-wk-sub', textContent: uiText('Loading…', '加载中…') });
    const popWkRem = h('span', { id: 'gxu-pop-wk-rem', textContent: '' });

    const languageSelect = h('select', { id: 'gxu-language-select', 'aria-label': uiText('Script language', '脚本语言'), style: 'color:inherit;background:transparent;border:1px solid currentColor;border-radius:6px;padding:3px' }, [
      h('option', { value: 'auto', textContent: 'Auto' }),
      h('option', { value: 'zh', textContent: '中文' }),
      h('option', { value: 'en', textContent: 'EN' }),
    ]);
    languageSelect.value = getLanguagePreference();
    languageSelect.addEventListener('change', () => setLanguagePreference(languageSelect.value));

    const popUpdated = h('span', { id: 'gxu-pop-updated', textContent: uiText('Syncing…', '同步中…') });
    const workspaceModePill = h('span', {
      className: 'gxu-mode-pill',
      id: 'gxu-workspace-mode',
      'data-mode': 'chat',
      'data-hidden': 'true',
      textContent: uiText('Chat', '对话'),
    });
    const initAutoLevel = getAutoThinkingLevel();
    const autoHighBtn = h('button', {
      type: 'button',
      className: 'gxu-pop-toggle',
      id: 'gxu-auto-high-btn',
      'data-enabled': initAutoLevel !== 'off' ? 'true' : 'false',
      'data-level': initAutoLevel,
      'data-workspace-mode': 'chat',
      title: uiText(
        'Click to cycle Auto Thinking level in Chat mode (High → Medium → Off)',
        '点击切换对话模式自动思考级别（高 → 中 → 关）'
      ),
      textContent: formatAutoThinkingLabel(initAutoLevel),
    });

    popoverEl = h('div', { className: 'gxu-quota-popover', id: 'gxu-quota-popover' }, [
      h('div', { className: 'gxu-pop-header' }, [
        h('div', { className: 'gxu-pop-title-wrap' }, [
          h('div', { className: 'gxu-pop-title', textContent: uiText('Usage limits', '用量上限') }),
          workspaceModePill,
        ]),
        h('div', { className: 'gxu-pop-actions' }, [exportBtn, modeBtn, refreshBtn, usageLink]),
      ]),
      h('div', { className: 'gxu-pop-section', 'data-window': '5h' }, [
        h('div', { className: 'gxu-pop-row' }, [
          h('span', { className: 'gxu-pop-label', textContent: uiText('5-hour limit', '5 小时上限') }),
          pop5hPct,
        ]),
        h('div', { className: 'gxu-pop-track' }, [pop5hFill]),
        h('div', { className: 'gxu-pop-meta' }, [pop5hSub, pop5hRem]),
      ]),
      h('div', { className: 'gxu-pop-section', 'data-window': 'weekly' }, [
        h('div', { className: 'gxu-pop-row' }, [
          h('span', { className: 'gxu-pop-label', textContent: uiText('Weekly limit', '每周上限') }),
          popWkPct,
        ]),
        h('div', { className: 'gxu-pop-track' }, [popWkFill]),
        h('div', { className: 'gxu-pop-meta' }, [popWkSub, popWkRem]),
      ]),
      h('div', { className: 'gxu-pop-footer' }, [
        popUpdated,
        languageSelect,
        autoHighBtn,
      ]),
    ]);

    uiRefs = {
      languageSelect,
      mini5hFill,
      mini5hVal,
      miniWkFill,
      miniWkVal,
      modeBtn,
      refreshBtn,
      usageLink,
      pop5hPct,
      pop5hFill,
      pop5hSub,
      pop5hRem,
      popWkPct,
      popWkFill,
      popWkSub,
      popWkRem,
      popUpdated,
      exportBtn,
      autoHighBtn,
      workspaceModePill,
    };

    const swallowPress = (e) => {
      e.stopPropagation();
    };
    badgeEl.addEventListener('pointerdown', swallowPress);
    badgeEl.addEventListener('mousedown', swallowPress);
    badgeEl.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      togglePopover();
    });
    badgeEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        togglePopover();
      } else if (e.key === 'Escape' && popoverOpen) {
        e.preventDefault();
        e.stopPropagation();
        togglePopover(false);
      }
    });

    popoverEl.addEventListener('pointerdown', swallowPress);
    popoverEl.addEventListener('mousedown', swallowPress);
    popoverEl.addEventListener('click', swallowPress);

    modeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      displayMode = displayMode === 'used' ? 'remaining' : 'used';
      safeSetStorage(STORAGE_KEYS.mode, displayMode);
      renderQuotaUI();
    });

    refreshBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      refreshQuota({ force: true });
    });

    exportBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      exportConversationMarkdown();
    });

    autoHighBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const cur = getAutoThinkingLevel();
      const next = cur === 'high' ? 'medium' : cur === 'medium' ? 'off' : 'high';
      setAutoThinkingLevel(next);
      autoHighBtn.setAttribute('data-enabled', next !== 'off' ? 'true' : 'false');
      autoHighBtn.setAttribute('data-level', next);
      autoHighBtn.textContent = formatAutoThinkingLabel(next);
      if (next !== 'off') {
        autoHighDoneScopes.clear();
        autoHighUserOverrides.clear();
        autoHighAttempts.clear();
        ensureHighThinkingLevel();
      }
    });

    const closeOnOutsidePress = (e) => {
      if (!popoverOpen) return;
      const target = e?.target;
      if (target && (badgeEl?.contains?.(target) || popoverEl?.contains?.(target))) {
        return;
      }
      togglePopover(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePress, true);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && popoverOpen) {
        togglePopover(false);
      }
    });
  }

  function setAttrIfChanged(el, name, value) {
    if (!el) return;
    const str = String(value);
    if (el.getAttribute(name) !== str) {
      el.setAttribute(name, str);
    }
  }

  function setQuotaLoading(loading) {
    if (!badgeEl || !uiRefs.refreshBtn) return;
    const flag = loading ? 'true' : 'false';
    setAttrIfChanged(badgeEl, 'data-loading', flag);
    setAttrIfChanged(uiRefs.refreshBtn, 'data-spinning', flag);
  }

  function positionPopover() {
    if (!badgeEl || !popoverEl || !popoverOpen) return;
    const rect = badgeEl.getBoundingClientRect();
    const popW = 272;
    const popH = popoverEl.offsetHeight || 205;
    const left = Math.round(Math.max(12, Math.min(rect.left, window.innerWidth - popW - 12)));
    let top = Math.round(rect.top - popH - 10);
    if (top < 12) {
      top = Math.round(Math.min(window.innerHeight - popH - 12, rect.bottom + 10));
    }
    const leftPx = `${left}px`;
    const topPx = `${top}px`;
    if (popoverEl.style.left !== leftPx) popoverEl.style.left = leftPx;
    if (popoverEl.style.top !== topPx) popoverEl.style.top = topPx;
  }

  function togglePopover(force) {
    const nextOpen = typeof force === 'boolean' ? force : !popoverOpen;
    popoverOpen = nextOpen;
    if (!badgeEl || !popoverEl) return;
    const flag = popoverOpen ? 'true' : 'false';
    setAttrIfChanged(badgeEl, 'data-open', flag);
    setAttrIfChanged(badgeEl, 'aria-expanded', flag);
    setAttrIfChanged(popoverEl, 'data-open', flag);
    if (popoverOpen) {
      const prefix = getAccountPrefix(getAccountIndex());
      setAttrIfChanged(uiRefs.usageLink, 'href', `${ORIGIN}${prefix}/usage`);
      renderQuotaUI();
      positionPopover();
      refreshQuota({ force: false });
    }
  }

  function findSettingsGearButton() {
    const scope = document.querySelector(SIDENAV_SELECTOR) || document;
    const buttons = Array.from(scope.querySelectorAll('button, [role="button"]'));
    const minBottomTop = (window.innerHeight || 800) * 0.5;
    let best = null;
    let bestScore = -1;
    let bestBottom = -1;

    for (const btn of buttons) {
      if (btn.closest?.('conversations-list, .conversations-container, [data-test-id="all-conversations"]')) {
        continue;
      }

      const testId = (btn.getAttribute('data-test-id') || '').toLowerCase();
      const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
      const hasSettingsIconAttr = Boolean(
        btn.querySelector?.('mat-icon[fonticon="settings"], [data-mat-icon-name="settings"]')
      );
      const iconEl = !hasSettingsIconAttr
        ? btn.querySelector?.('mat-icon, .google-symbols, .luminous-symbols, .material-symbols-rounded')
        : null;
      const hasSettingsIconText = Boolean(iconEl && (iconEl.textContent || '').trim() === 'settings');
      const matchesAttr = testId.includes('settings') || /settings|设置|設定/.test(aria);

      if (!hasSettingsIconAttr && !hasSettingsIconText && !matchesAttr) continue;

      let rect = { left: 224, top: 850, bottom: 882, width: 32, height: 32 };
      if (btn.getBoundingClientRect) {
        const r = btn.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0 || r.left > 440 || r.height > 64 || r.width > 280) continue;
        if (r.top < minBottomTop) continue;
        rect = r;
      }

      const isNativeButton = String(btn.tagName || '').toUpperCase() === 'BUTTON';
      const score =
        (isNativeButton ? 4 : 0) +
        (hasSettingsIconAttr || hasSettingsIconText ? 2 : 0) +
        (matchesAttr ? 1 : 0);

      if (score > bestScore || (score === bestScore && rect.bottom > bestBottom)) {
        best = btn;
        bestScore = score;
        bestBottom = rect.bottom;
      }
    }
    return best;
  }

  let lastBadgeLayout = { hidden: true, left: -9999, top: -9999, width: -9999 };

  function hideQuotaBadge() {
    if (!badgeEl) return;
    if (!lastBadgeLayout.hidden || badgeEl.getAttribute('data-hidden') !== 'true') {
      badgeEl.setAttribute('data-hidden', 'true');
      lastBadgeLayout.hidden = true;
    }
    if (popoverOpen) togglePopover(false);
  }

  function findFooterScope(gear, sidenav) {
    let scope = gear.parentElement || sidenav || document.body;
    let cur = gear.parentElement;
    for (let depth = 0; depth < 5 && cur && cur !== sidenav && cur !== document.body; depth++) {
      const r = cur.getBoundingClientRect?.();
      if (r && r.height > 108) break;
      scope = cur;
      cur = cur.parentElement;
    }
    return scope;
  }

  function computeProfileRightEdge(gear, sidenav, gearRect) {
    // Measure only within the footer row horizontally aligned with the Settings gear so conversation list items never interfere
    let maxRight = 84;
    const scope = findFooterScope(gear, sidenav);
    if (!scope) return maxRight;
    const gearCenterY = gearRect.top + gearRect.height / 2;
    const inRowBand = (r) =>
      r &&
      r.width > 0 &&
      r.height > 0 &&
      r.height <= 72 &&
      Math.abs(r.top + r.height / 2 - gearCenterY) <= 22 &&
      r.right < gearRect.left - 8;

    if (scope.querySelectorAll) {
      for (const media of scope.querySelectorAll('img, svg')) {
        if (gear.contains?.(media)) continue;
        const r = media.getBoundingClientRect?.();
        if (inRowBand(r) && r.right > maxRight) {
          maxRight = r.right;
        }
      }
    }

    if (typeof document.createTreeWalker === 'function' && typeof document.createRange === 'function') {
      const walker = document.createTreeWalker(scope, 4 /* NodeFilter.SHOW_TEXT */);
      const range = document.createRange();
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.textContent || !node.textContent.trim()) continue;
        const parent = node.parentElement;
        if (!parent || gear.contains?.(parent)) continue;
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect?.();
        if (inRowBand(r) && r.right > maxRight) {
          maxRight = r.right;
        }
      }
    } else if (Array.isArray(scope.children)) {
      for (const child of scope.children) {
        if (child === gear || child === badgeEl || child.contains?.(gear)) continue;
        const r = child.getBoundingClientRect?.();
        if (inRowBand(r) && r.right > maxRight) {
          maxRight = r.right;
        }
      }
    }

    return maxRight;
  }

  function mountQuotaWidget() {
    createQuotaDOM();
    if (document.body && badgeEl.parentElement !== document.body) {
      document.body.appendChild(badgeEl);
    }
    if (document.body && popoverEl.parentElement !== document.body) {
      document.body.appendChild(popoverEl);
    }

    const gear = findSettingsGearButton();
    if (!gear) {
      hideQuotaBadge();
      return;
    }

    // Use real rendered gear <button> geometry (immune to 0x0 <bard-sidenav> custom-element host rect)
    const gearRect = gear.getBoundingClientRect?.() || { left: 224, right: 256, top: 850, bottom: 882, width: 32, height: 32 };
    const isSidebarExpanded = gearRect.width > 0 && gearRect.right >= 165 && gearRect.top >= (window.innerHeight || 800) * 0.5;
    if (!isSidebarExpanded) {
      hideQuotaBadge();
      return;
    }

    const sidenav = document.querySelector(SIDENAV_SELECTOR);
    const profileRight = computeProfileRightEdge(gear, sidenav, gearRect);
    const availableGap = gearRect.left - profileRight - 14;
    if (availableGap < 74) {
      hideQuotaBadge();
      return;
    }

    const badgeWidth = Math.max(82, Math.min(102, Math.floor(availableGap)));
    const minLeft = Math.round(profileRight + 8);
    const maxLeft = Math.round(gearRect.left - badgeWidth - 6);
    if (maxLeft < 68) {
      hideQuotaBadge();
      return;
    }

    const left = Math.min(maxLeft, Math.max(72, minLeft));
    const top = Math.round(gearRect.top + gearRect.height / 2 - 17);

    // 1px hysteresis prevents subpixel layout jitter and avoids unnecessary style mutations while hovered
    if (lastBadgeLayout.hidden || badgeEl.hasAttribute('data-hidden')) {
      badgeEl.removeAttribute('data-hidden');
      lastBadgeLayout.hidden = false;
    }
    if (Math.abs(badgeWidth - lastBadgeLayout.width) > 1) {
      badgeEl.style.width = `${badgeWidth}px`;
      lastBadgeLayout.width = badgeWidth;
    }
    if (Math.abs(left - lastBadgeLayout.left) > 1) {
      badgeEl.style.left = `${left}px`;
      lastBadgeLayout.left = left;
    }
    if (Math.abs(top - lastBadgeLayout.top) > 1) {
      badgeEl.style.top = `${top}px`;
      lastBadgeLayout.top = top;
    }
    badgeEl._rect = { left, top, right: left + badgeWidth, bottom: top + 34, width: badgeWidth, height: 34 };
  }

  function renderWindowMetric(win, refs, kind) {
    if (!win) {
      refs.miniVal.textContent = '--%';
      refs.miniFill.style.width = '0%';
      refs.popPct.textContent = uiText('Unavailable', '暂无数据');
      refs.popFill.style.width = '0%';
      refs.popSub.textContent = uiText('No quota data reported', '未返回用量数据');
      refs.popRem.textContent = '';
      return;
    }

    const shownPct = displayMode === 'remaining' ? win.remainingPct : win.usedPct;
    const level = severityLevel(win.usedPct);

    refs.miniVal.textContent = `${shownPct}%`;
    refs.miniFill.style.width = `${shownPct}%`;
    refs.miniFill.setAttribute('data-level', level);

    refs.popPct.textContent = displayMode === 'remaining'
      ? uiText(`${win.remainingPct}% left`, `剩余 ${win.remainingPct}%`)
      : uiText(`${win.usedPct}% used`, `已用 ${win.usedPct}%`);
    refs.popFill.style.width = `${shownPct}%`;
    refs.popFill.setAttribute('data-level', level);
    refs.popSub.textContent = formatResetTime(win.resetAt, Date.now(), kind);
    refs.popRem.textContent = displayMode === 'remaining'
      ? uiText(`${win.usedPct}% used`, `已用 ${win.usedPct}%`)
      : uiText(`${win.remainingPct}% left`, `剩余 ${win.remainingPct}%`);
  }

  function renderQuotaUI() {
    if (!badgeEl || !popoverEl) return;
    uiRefs.modeBtn.textContent = displayMode === 'remaining' ? uiText('Left %', '剩余 %') : uiText('Used %', '已用 %');

    if (!currentQuota || !currentQuota.ok) {
      const isSignedOut = currentQuota?.reason === 'signed_out';
      const label = isSignedOut ? uiText('Auth', '未登录') : '--%';
      const sub = isSignedOut ? uiText('Please sign in to Gemini', '请登录 Gemini') : uiText('Click refresh or open Usage limits', '请刷新或打开用量上限页面');
      uiRefs.mini5hVal.textContent = label;
      uiRefs.miniWkVal.textContent = label;
      uiRefs.pop5hSub.textContent = sub;
      uiRefs.popWkSub.textContent = '';
      return;
    }

    renderWindowMetric(
      currentQuota.fiveHour,
      {
        miniFill: uiRefs.mini5hFill,
        miniVal: uiRefs.mini5hVal,
        popPct: uiRefs.pop5hPct,
        popFill: uiRefs.pop5hFill,
        popSub: uiRefs.pop5hSub,
        popRem: uiRefs.pop5hRem,
      },
      '5h'
    );

    renderWindowMetric(
      currentQuota.weekly,
      {
        miniFill: uiRefs.miniWkFill,
        miniVal: uiRefs.miniWkVal,
        popPct: uiRefs.popWkPct,
        popFill: uiRefs.popWkFill,
        popSub: uiRefs.popWkSub,
        popRem: uiRefs.popWkRem,
      },
      'weekly'
    );

    if (currentQuota.fetchedAt) {
      const dt = new Date(currentQuota.fetchedAt);
      const hh = String(dt.getHours()).padStart(2, '0');
      const mm = String(dt.getMinutes()).padStart(2, '0');
      uiRefs.popUpdated.textContent = uiText(`Updated ${hh}:${mm}`, `更新于 ${hh}:${mm}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Right-Side Codex Desktop-Style Turn Timeline
  // ---------------------------------------------------------------------------

  let railEl = null;
  let cardEl = null;
  let cardRefs = {};
  let timelineTurns = [];
  let activeTurnIndex = -1;
  let hoveredTurnIndex = -1;
  let hideCardTimer = null;
  let boundScroller = null;
  let scrollRafPending = false;

  function createTimelineDOM() {
    if (railEl && cardEl) return;

    railEl = h('nav', {
      className: 'gxu-timeline-rail',
      id: 'gxu-timeline-rail',
      'aria-label': uiText('Conversation timeline', '对话时间线'),
      'data-hidden': 'true',
    });

    const bookmarkPath = svg('path', {
      d: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
    });
    const bookmarkSvg = svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: '15',
        height: '15',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.9',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      [bookmarkPath]
    );
    const bookmarkBtn = h(
      'button',
      {
        type: 'button',
        className: 'gxu-tc-bookmark',
        id: 'gxu-tc-bookmark',
        title: uiText('Bookmark turn', '收藏此轮对话'),
      },
      [bookmarkSvg]
    );
    const titleEl = h('div', { className: 'gxu-tc-title', id: 'gxu-tc-title' });
    const bodyEl = h('div', { className: 'gxu-tc-body', id: 'gxu-tc-body' });

    cardEl = h('div', { className: 'gxu-timeline-card', id: 'gxu-timeline-card' }, [
      h('div', { className: 'gxu-tc-head' }, [titleEl, bookmarkBtn]),
      bodyEl,
    ]);

    cardRefs = { titleEl, bodyEl, bookmarkBtn, bookmarkPath };

    cardEl.addEventListener('mouseenter', () => {
      if (hideCardTimer) {
        clearTimeout(hideCardTimer);
        hideCardTimer = null;
      }
    });
    cardEl.addEventListener('mouseleave', () => {
      scheduleHideCard();
    });
    cardEl.addEventListener('click', (e) => {
      if (e.target.closest?.('#gxu-tc-bookmark')) return;
      if (hoveredTurnIndex >= 0 && timelineTurns[hoveredTurnIndex]) {
        jumpToTurn(hoveredTurnIndex);
      }
    });

    bookmarkBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (hoveredTurnIndex < 0 || !timelineTurns[hoveredTurnIndex]) return;
      const convKey = extractConversationKey();
      if (!convKey) return;
      const turn = timelineTurns[hoveredTurnIndex];
      const bookmarks = loadBookmarks(convKey);
      if (bookmarks.has(turn.id)) bookmarks.delete(turn.id);
      else bookmarks.add(turn.id);
      saveBookmarks(convKey, bookmarks);
      syncBookmarkState(bookmarks);
      updateBookmarkButtonUI(bookmarks.has(turn.id));
    });

    if (document.body) {
      document.body.appendChild(railEl);
      document.body.appendChild(cardEl);
    }
  }

  function updateBookmarkButtonUI(active) {
    if (!cardRefs.bookmarkBtn || !cardRefs.bookmarkPath) return;
    cardRefs.bookmarkBtn.setAttribute('data-active', active ? 'true' : 'false');
    cardRefs.bookmarkBtn.setAttribute('title', active ? uiText('Remove bookmark', '取消收藏此轮对话') : uiText('Bookmark turn', '收藏此轮对话'));
    cardRefs.bookmarkPath.setAttribute('fill', active ? 'currentColor' : 'none');
  }

  function syncBookmarkState(bookmarks) {
    if (!railEl) return;
    const rows = railEl.querySelectorAll('.gxu-timeline-item');
    rows.forEach((row, idx) => {
      const turn = timelineTurns[idx];
      const isMarked = !!(turn && bookmarks.has(turn.id));
      row.setAttribute('data-bookmarked', isMarked ? 'true' : 'false');
    });
  }

  function scheduleHideCard() {
    if (hideCardTimer) clearTimeout(hideCardTimer);
    hideCardTimer = setTimeout(() => {
      hideCardTimer = null;
      cardEl?.setAttribute('data-open', 'false');
      railEl?.querySelectorAll('.gxu-timeline-item[data-hovered="true"]').forEach((el) => {
        el.removeAttribute('data-hovered');
      });
      hoveredTurnIndex = -1;
    }, 130);
  }

  function showPreviewCard(index, itemEl) {
    const turn = timelineTurns[index];
    if (!turn || !cardEl || !itemEl) return;
    if (hideCardTimer) {
      clearTimeout(hideCardTimer);
      hideCardTimer = null;
    }
    hoveredTurnIndex = index;

    railEl?.querySelectorAll('.gxu-timeline-item[data-hovered="true"]').forEach((el) => {
      if (el !== itemEl) el.removeAttribute('data-hovered');
    });
    itemEl.setAttribute('data-hovered', 'true');

    cardRefs.titleEl.textContent = turn.title;
    cardRefs.bodyEl.textContent = turn.body;

    const bookmarks = loadBookmarks(extractConversationKey());
    updateBookmarkButtonUI(bookmarks.has(turn.id));

    cardEl.setAttribute('data-open', 'true');

    const itemRect = itemEl.getBoundingClientRect();
    const cardW = cardEl.offsetWidth || 292;
    const cardH = cardEl.offsetHeight || 96;
    const left = Math.max(14, Math.min(window.innerWidth - cardW - 14, Math.round(itemRect.left - cardW - 10)));
    const rawTop = itemRect.top + itemRect.height / 2 - cardH / 2;
    const top = Math.max(14, Math.min(window.innerHeight - cardH - 14, Math.round(rawTop)));

    cardEl.style.left = `${left}px`;
    cardEl.style.top = `${top}px`;
  }

  function isTurnVisible(el) {
    if (!el.getBoundingClientRect) return true;
    const r = el.getBoundingClientRect();
    return r.width > 0 || r.height > 0;
  }

  function hasUserAttachment(turnEl) {
    if (!turnEl?.querySelector) return false;
    return Boolean(turnEl.querySelector(USER_ATTACHMENT_SELECTOR));
  }

  function hasMeaningfulUserTurn(turnEl) {
    const prompt = extractTurnPrompt(turnEl);
    if (prompt.raw) return true;
    return hasUserAttachment(turnEl);
  }

  function collectDeduplicatedUserTurns() {
    const candidates = Array.from(document.querySelectorAll(USER_TURN_SELECTOR)).filter(isTurnVisible);
    if (candidates.length === 0) return [];
    return candidates.filter(
      (el) => !candidates.some((other) => other !== el && other.contains(el)) && hasMeaningfulUserTurn(el)
    );
  }

  function computeStableTurnId(el, idx, rawText) {
    const domId = el.id || el.parentElement?.id || el.closest?.('[data-turn-id]')?.getAttribute('data-turn-id') || '';
    if (domId) return `id:${domId}`;
    const snippet = (rawText || '').slice(0, 32).replace(/\s+/g, '_');
    return `idx:${idx}:${snippet}`;
  }

  function isScrollableContainer(el) {
    if (!el || !(el.scrollHeight > el.clientHeight + 2)) return false;
    const overflow = typeof getComputedStyle === 'function' ? getComputedStyle(el)?.overflowY : '';
    return !overflow || /^(auto|scroll|overlay)$/.test(overflow);
  }

  function findChatScroller(sampleTurnEl) {
    for (let node = sampleTurnEl?.parentElement; node && node !== document.documentElement; node = node.parentElement) {
      if (isScrollableContainer(node)) return node;
    }
    const known = Array.from(document.querySelectorAll(SCROLLER_SELECTOR));
    return known.find((node) => node.contains(sampleTurnEl) && isScrollableContainer(node))
      || known.find(isScrollableContainer)
      || known.find((node) => node.contains(sampleTurnEl))
      || known[0]
      || null;
  }

  function bindScroller(nextScroller) {
    if (nextScroller === boundScroller) return;
    if (boundScroller) {
      boundScroller.removeEventListener('scroll', onChatScroll);
    }
    boundScroller = nextScroller;
    if (boundScroller) {
      boundScroller.addEventListener('scroll', onChatScroll, { passive: true });
    }
  }

  function onChatScroll() {
    if (scrollRafPending) return;
    scrollRafPending = true;
    requestAnimationFrame(() => {
      scrollRafPending = false;
      updateActiveTurnFromViewport();
    });
  }

  function updateActiveTurnFromViewport() {
    if (!railEl || timelineTurns.length === 0) return;
    const scrollerRect = boundScroller?.getBoundingClientRect?.() || {
      top: 0,
      height: window.innerHeight || 800,
    };
    const anchorY = scrollerRect.top + scrollerRect.height * 0.34;

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < timelineTurns.length; i++) {
      const el = timelineTurns[i].el;
      if (!el?.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.top <= anchorY) {
        bestIdx = i;
        bestDist = anchorY - r.top;
      } else if (bestDist === Infinity) {
        bestIdx = i;
        break;
      }
    }

    if (bestIdx !== activeTurnIndex) {
      activeTurnIndex = bestIdx;
      const items = railEl.querySelectorAll('.gxu-timeline-item');
      items.forEach((row, idx) => {
        if (idx === activeTurnIndex) row.setAttribute('data-active', 'true');
        else row.removeAttribute('data-active');
      });
    }
  }

  function jumpToTurn(index) {
    const turn = timelineTurns[index];
    if (!turn || !turn.el?.isConnected) return;
    activeTurnIndex = index;
    const items = railEl?.querySelectorAll('.gxu-timeline-item') || [];
    items.forEach((row, idx) => {
      if (idx === index) row.setAttribute('data-active', 'true');
      else row.removeAttribute('data-active');
    });

    turn.el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    const highlightTarget = turn.el.querySelector?.('.user-query-bubble-with-background, .query-text') || turn.el;
    highlightTarget.classList?.remove('gxu-turn-flash');
    void highlightTarget.offsetWidth;
    highlightTarget.classList?.add('gxu-turn-flash');
    setTimeout(() => highlightTarget.classList?.remove('gxu-turn-flash'), 1300);
  }

  function updateTimelinePosition() {
    if (!railEl) return;
    let rightOffset = 18;
    if (boundScroller?.getBoundingClientRect) {
      const r = boundScroller.getBoundingClientRect();
      if (r.width > 200 && r.right > 0 && r.right <= window.innerWidth) {
        const rightPaneGap = Math.max(0, window.innerWidth - r.right);
        rightOffset = Math.round(rightPaneGap + 16);
      }
    }
    railEl.style.right = `${Math.max(14, rightOffset)}px`;
    railEl.style.left = 'auto';
  }

  function syncTimeline() {
    createTimelineDOM();
    if (document.body && railEl.parentElement !== document.body) {
      document.body.appendChild(railEl);
    }
    if (document.body && cardEl.parentElement !== document.body) {
      document.body.appendChild(cardEl);
    }

    const convKey = extractConversationKey();
    const elements = convKey ? collectDeduplicatedUserTurns() : [];

    if (!convKey || elements.length === 0) {
      timelineTurns = [];
      activeTurnIndex = -1;
      railEl.setAttribute('data-hidden', 'true');
      cardEl.setAttribute('data-open', 'false');
      return;
    }

    bindScroller(findChatScroller(elements[0]));

    const nextTurns = elements.map((el, idx) => {
      const prompt = extractTurnPrompt(el);
      return {
        el,
        id: computeStableTurnId(el, idx, prompt.raw),
        title: prompt.title,
        body: prompt.body,
      };
    });

    const unchanged =
      nextTurns.length === timelineTurns.length &&
      nextTurns.every((t, i) => t.id === timelineTurns[i].id && t.title === timelineTurns[i].title && t.el === timelineTurns[i].el);

    timelineTurns = nextTurns;

    const rowH = nextTurns.length > 28 ? 8 : nextTurns.length > 16 ? 10 : 13;
    railEl.style.setProperty('--gxu-tick-row-h', `${rowH}px`);

    if (!unchanged) {
      const bookmarks = loadBookmarks(convKey);
      clearChildren(railEl);
      nextTurns.forEach((turn, idx) => {
        const item = h(
          'div',
          {
            className: 'gxu-timeline-item',
            'data-bookmarked': bookmarks.has(turn.id) ? 'true' : 'false',
          },
          [
            h('span', { className: 'gxu-timeline-dot' }),
            h('span', { className: 'gxu-timeline-tick' }),
          ]
        );
        item.addEventListener('mouseenter', () => showPreviewCard(idx, item));
        item.addEventListener('mouseleave', () => scheduleHideCard());
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          jumpToTurn(idx);
        });
        railEl.appendChild(item);
      });
      activeTurnIndex = -1;
    }

    railEl.setAttribute('data-hidden', 'false');
    updateTimelinePosition();
    updateActiveTurnFromViewport();
  }

  // ---------------------------------------------------------------------------
  // Conversation Markdown Export (User & Assistant messages, excluding commands)
  // ---------------------------------------------------------------------------

  function deduplicateElements(elements) {
    return elements.filter((el) => !elements.some((other) => other !== el && other.contains?.(el)));
  }

  function isExcludedResponseNode(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.matches?.(EXCLUDED_RESPONSE_SELECTOR)) return true;
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'MODEL-THOUGHTS' || tag === 'BUTTON' || tag === 'SVG' || tag === 'MAT-ICON' || tag === 'SCRIPT' || tag === 'STYLE') {
      return true;
    }
    if (el.getAttribute?.('aria-hidden') === 'true') return true;
    return false;
  }

  function detectCodeBlockLanguage(preEl) {
    const codeEl = preEl.querySelector?.('code');
    const cls = `${preEl.className || ''} ${codeEl?.className || ''}`;
    const m = cls.match(/language-([A-Za-z0-9_+#.-]+)/i);
    if (m) return m[1];
    const parent = preEl.parentElement;
    const header = parent?.querySelector?.('.code-block-decoration, .language-label, [data-test-id="code-language"]');
    const langText = (header?.textContent || '').trim().split(/\s+/)[0] || '';
    return /^[A-Za-z0-9_+#.-]{1,20}$/.test(langText) ? langText.toLowerCase() : '';
  }

  function serializeChildren(node, ctx) {
    let out = '';
    for (const child of Array.from(node.childNodes || node.children || [])) {
      out += serializeNodeToMarkdown(child, ctx);
    }
    return out;
  }

  function serializeList(listEl, ordered, ctx) {
    const items = Array.from(listEl.children || []).filter(
      (c) => String(c.tagName || '').toUpperCase() === 'LI' && !isExcludedResponseNode(c)
    );
    const indent = '  '.repeat(ctx.listDepth || 0);
    const lines = [];
    items.forEach((li, idx) => {
      const prefix = ordered ? `${idx + 1}. ` : '- ';
      const raw = serializeChildren(li, { ...ctx, listDepth: (ctx.listDepth || 0) + 1 }).trim();
      if (!raw) return;
      const parts = raw.split('\n');
      lines.push(`${indent}${prefix}${parts[0]}`);
      for (let i = 1; i < parts.length; i++) {
        lines.push(parts[i] ? `${indent}  ${parts[i]}` : '');
      }
    });
    return lines.length > 0 ? `\n${lines.join('\n')}\n\n` : '';
  }

  function serializeTable(tableEl, ctx) {
    const rows = Array.from(tableEl.querySelectorAll?.('tr') || []);
    if (rows.length === 0) return '';
    const matrix = rows.map((tr) =>
      Array.from(tr.children || [])
        .filter((c) => /^(TD|TH)$/i.test(c.tagName || ''))
        .map((cell) => serializeChildren(cell, ctx).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'))
    ).filter((r) => r.length > 0);
    if (matrix.length === 0) return '';
    const colCount = Math.max(...matrix.map((r) => r.length));
    const padRow = (r) => Array.from({ length: colCount }, (_, i) => r[i] || '');
    const header = padRow(matrix[0]);
    const sep = Array.from({ length: colCount }, () => '---');
    const bodyRows = matrix.slice(1).map(padRow);
    const lines = [
      `| ${header.join(' | ')} |`,
      `| ${sep.join(' | ')} |`,
      ...bodyRows.map((r) => `| ${r.join(' | ')} |`),
    ];
    return `\n${lines.join('\n')}\n\n`;
  }

  function serializeNodeToMarkdown(node, ctx = { listDepth: 0, inPre: false }) {
    if (!node) return '';
    if (node.nodeType === 3) {
      const txt = node.textContent || '';
      return ctx.inPre ? txt : txt.replace(/\s+/g, ' ');
    }
    if (node.nodeType !== 1) return '';
    if (isExcludedResponseNode(node)) return '';

    const tag = String(node.tagName || '').toUpperCase();
    if (tag === 'BR') return '\n';
    if (tag === 'HR') return '\n\n---\n\n';

    if (/^H[1-6]$/.test(tag)) {
      const level = Number(tag[1]);
      const inner = serializeChildren(node, ctx).trim();
      return inner ? `\n\n${'#'.repeat(level)} ${inner}\n\n` : '';
    }

    if (tag === 'PRE') {
      const lang = detectCodeBlockLanguage(node);
      const codeNode = node.querySelector?.('code') || node;
      const codeText = (codeNode.textContent || '').replace(/^\n+|\n+$/g, '');
      const fence = codeText.includes('```') ? '````' : '```';
      return `\n\n${fence}${lang}\n${codeText}\n${fence}\n\n`;
    }

    if (tag === 'CODE') {
      if (ctx.inPre) return node.textContent || '';
      const raw = (node.textContent || '').trim();
      if (!raw) return '';
      return raw.includes('`') ? `\`\` ${raw} \`\`` : `\`${raw}\``;
    }

    if (tag === 'STRONG' || tag === 'B') {
      const inner = serializeChildren(node, ctx).trim();
      return inner ? `**${inner}**` : '';
    }

    if (tag === 'EM' || tag === 'I') {
      const inner = serializeChildren(node, ctx).trim();
      return inner ? `*${inner}*` : '';
    }

    if (tag === 'DEL' || tag === 'S') {
      const inner = serializeChildren(node, ctx).trim();
      return inner ? `~~${inner}~~` : '';
    }

    if (tag === 'A') {
      const inner = serializeChildren(node, ctx).trim();
      const href = node.getAttribute?.('href') || '';
      if (!inner) return '';
      return href ? `[${inner}](${href})` : inner;
    }

    if (tag === 'BLOCKQUOTE') {
      const inner = serializeChildren(node, ctx).trim();
      if (!inner) return '';
      const quoted = inner.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
      return `\n\n${quoted}\n\n`;
    }

    if (tag === 'UL') return serializeList(node, false, ctx);
    if (tag === 'OL') return serializeList(node, true, ctx);
    if (tag === 'TABLE') return serializeTable(node, ctx);

    const inner = serializeChildren(node, ctx);
    if (/^(P|DIV|SECTION|ARTICLE|MESSAGE-CONTENT)$/.test(tag)) {
      const trimmed = inner.trim();
      return trimmed ? `\n\n${trimmed}\n\n` : '';
    }
    return inner;
  }

  function extractAssistantMarkdown(respEl) {
    if (!respEl) return '';
    const contentNodes = deduplicateElements(
      Array.from(
        respEl.querySelectorAll?.(
          'message-content, .markdown-main-panel, [data-test-id="model-response-text"], [data-model-response-turn-id], [data-inline-copy-host]'
        ) || []
      ).filter((el) => !el.closest?.(EXCLUDED_RESPONSE_SELECTOR))
    );
    const targets = contentNodes.length > 0 ? contentNodes : [respEl];
    const md = targets
      .map((t) => serializeNodeToMarkdown(t))
      .join('\n\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return md;
  }

  function compareDomOrder(a, b) {
    if (a === b) return 0;
    if (typeof a?.compareDocumentPosition === 'function') {
      const pos = a.compareDocumentPosition(b);
      if (pos & 4) return -1; // DOCUMENT_POSITION_FOLLOWING
      if (pos & 2) return 1;  // DOCUMENT_POSITION_PRECEDING
    }
    return 0;
  }

  function collectConversationMessages() {
    const userEls = collectDeduplicatedUserTurns();
    const modelEls = deduplicateElements(
      Array.from(document.querySelectorAll(MODEL_RESPONSE_SELECTOR)).filter(isTurnVisible)
    );

    const entries = [];
    userEls.forEach((el, idx) => {
      const prompt = extractTurnPrompt(el);
      const text = (prompt.raw || '').trim();
      if (text || hasUserAttachment(el)) entries.push({ role: 'user', el, order: idx * 2, text: text || uiText('[Attachment]', '[附件]') });
    });
    modelEls.forEach((el, idx) => {
      const text = extractAssistantMarkdown(el);
      if (text) entries.push({ role: 'assistant', el, order: idx * 2 + 1, text });
    });

    entries.sort((a, b) => {
      const domCmp = compareDomOrder(a.el, b.el);
      return domCmp !== 0 ? domCmp : a.order - b.order;
    });

    return entries.map(({ role, text, el }) => ({
      role, text,
      id:
        el.getAttribute?.('data-message-id') ||
        el.getAttribute?.('data-turn-id') ||
        el.id ||
        el.closest?.('[data-message-id]')?.getAttribute?.('data-message-id') ||
        el.closest?.('[data-turn-id]')?.getAttribute?.('data-turn-id') ||
        el.parentElement?.id ||
        '',
    }));
  }

  function getConversationTitle() {
    const title = (document.title || '').replace(/\s*-\s*(?:Google\s+)?Gemini\s*$/i, '').trim();
    if (title && !/^(?:Google\s+)?Gemini$/i.test(title)) return title;
    const firstTurn = timelineTurns[0]?.title;
    return firstTurn || 'Gemini Conversation';
  }

  function buildConversationMarkdown(messages = collectConversationMessages()) {
    const title = getConversationTitle();
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const exportedAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

    const modeLabel = getWorkspaceMode() === 'task' ? 'Task' : 'Chat';
    const lines = [
      `# ${title}`,
      '',
      `- URL: ${location.href}`,
      `- Mode: ${modeLabel}`,
      `- Exported: ${exportedAt}`,
      '',
    ];

    for (const msg of messages) {
      lines.push(msg.role === 'user' ? '## User' : '## Gemini');
      lines.push('');
      lines.push(msg.text);
      lines.push('');
    }

    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
  }

  function buildExportFilename(title) {
    const safeTitle = (title || 'gemini-conversation')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'gemini-conversation';
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
    return `${safeTitle}-${stamp}.md`;
  }

  let exportInFlight = false;

  function sameExportMessage(a, b) {
    return a.role === b.role && (a.id && b.id ? a.id === b.id : a.text === b.text);
  }

  function mergeExportMessages(previous, next) {
    if (!previous.length) return next.slice();
    if (!next.length) return previous;
    const containedAt = [];
    for (let start = 0; start <= previous.length - next.length; start++) {
      if (next.every((message, index) => sameExportMessage(previous[start + index], message))) containedAt.push(start);
    }
    if (containedAt.length > 1 && next.some((message) => !message.id)) {
      throw new Error('Ambiguous repeated conversation messages');
    }
    if (containedAt.length) return previous;
    const overlaps = [];
    for (let size = Math.min(previous.length, next.length); size > 0; size--) {
      if (previous.slice(-size).every((message, index) => sameExportMessage(message, next[index]))) overlaps.push(size);
    }
    if (!overlaps.length) throw new Error('Conversation windows do not overlap');
    if (overlaps.length > 1 && next.slice(0, overlaps[0]).some((message) => !message.id)) {
      throw new Error('Ambiguous repeated conversation messages');
    }
    return previous.concat(next.slice(overlaps[0]));
  }

  async function loadFullConversation(scroller, report, options = {}) {
    const interval = options.interval ?? 400;
    const idlePolls = options.idlePolls ?? 6;
    const timeout = options.timeout ?? 180000;
    let deadline = Date.now() + timeout;
    const progress = () => { deadline = Date.now() + timeout; };
    const originalTop = scroller.scrollTop;
    const originalMax = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const wasAtBottom = originalMax > 0 && originalMax - originalTop <= 2;
    const conversationKey = extractConversationKey();
    const initialMessages = collectConversationMessages();
    const messageKey = (message) => JSON.stringify([message.role, message.id || message.text]);
    const seen = new Set(initialMessages.map(messageKey));
    let largestWindow = initialMessages.length;
    const wait = (delay) => new Promise((resolve) => setTimeout(resolve, delay));
    const scroll = (top) => {
      scroller.scrollTop = top;
      scroller.dispatchEvent?.(new Event('scroll', { bubbles: true }));
    };
    const check = () => {
      if (Date.now() > deadline) throw new Error('Conversation loading timed out');
      if (extractConversationKey() !== conversationKey || scroller.isConnected === false) {
        throw new Error('Conversation changed during export');
      }
    };
    const loading = () => {
      const selector = '[role="progressbar"], mat-spinner, .mat-mdc-progress-spinner, [data-test-id*="loading"]';
      const roots = [scroller, scroller.parentElement, document.querySelector?.('chat-window, [data-test-id="chat-window"]')];
      return roots.some((root) => Array.from(root?.querySelectorAll?.(selector) || []).some((el) => {
        if (el.closest?.('#gxu-avatar-quota, #gxu-quota-popover, #gxu-projects-section') || !isTurnVisible(el)) return false;
        const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
        return style?.display !== 'none' && style?.visibility !== 'hidden' && style?.visibility !== 'collapse';
      }));
    };
    const settle = async (requiredIdle = idlePolls, pollInterval = interval) => {
      let stable = 0;
      let signature = '';
      let height = scroller.scrollHeight;
      while (stable < requiredIdle) {
        await wait(pollInterval);
        check();
        const messages = collectConversationMessages();
        const keys = messages.map(messageKey);
        if (messages.length > largestWindow || keys.some((key) => !seen.has(key))) progress();
        largestWindow = Math.max(largestWindow, messages.length);
        for (const key of keys) seen.add(key);
        const next = JSON.stringify(messages);
        const currentHeight = scroller.scrollHeight;
        if (next === signature && Math.abs(currentHeight - height) <= 2 && !loading()) {
          stable++;
        } else {
          stable = 0;
          height = currentHeight;
        }
        signature = next;
        report(messages.filter((message) => message.role === 'user').length);
        if (stable >= requiredIdle) return { messages, signature, height: currentHeight };
      }
    };
    try {
      // A prepend can move scrollTop away from zero, so revisit the top after each batch.
      let stableTop = 0;
      let top;
      while (stableTop < 2) {
        check();
        if (scroller.scrollTop <= 2 && scroller.scrollHeight > scroller.clientHeight + 2) {
          scroll(Math.min(120, scroller.scrollHeight - scroller.clientHeight));
          if (interval > 10) await wait(30);
        }
        scroll(0);
        if (typeof WheelEvent === 'function') {
          scroller.dispatchEvent?.(new WheelEvent('wheel', { deltaY: -600, bubbles: true, cancelable: true }));
        }
        scroller.querySelector(USER_TURN_SELECTOR)?.scrollIntoView?.({ block: 'start' });
        scroll(0);
        const current = await settle();
        stableTop = top && current.signature === top.signature && Math.abs(current.height - top.height) <= 2
          && scroller.scrollTop <= 2 ? stableTop + 1 : 0;
        top = current;
      }
      const topMessages = top.messages;
      const containsWindow = (all, window) => window.length === 0 || all.some((_, start) =>
        start + window.length <= all.length && window.every((message, index) => sameExportMessage(message, all[start + index])));
      const maxScroll = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      // Gemini currently retains loaded turns. Prove retention with one bottom jump before crawling.
      scroll(maxScroll());
      const { messages: bottomMessages } = await settle();
      const retained = maxScroll() - scroller.scrollTop <= 2
        && topMessages.length > 0 && bottomMessages.length >= topMessages.length
        && topMessages.every((message, index) => sameExportMessage(message, bottomMessages[index]))
        && containsWindow(bottomMessages, initialMessages);
      let messages;
      if (retained) {
        messages = bottomMessages;
      } else {
        scroll(0);
        ({ messages } = await settle());
        let furthestPosition = scroller.scrollTop;
        let stalled = 0;
        while (maxScroll() - scroller.scrollTop > 2) {
          check();
          const before = scroller.scrollTop;
          scroll(Math.min(maxScroll(), before + Math.max(1, scroller.clientHeight * 0.65)));
          const { messages: nextMessages } = await settle(Math.min(2, idlePolls), Math.min(interval, 100));
          messages = mergeExportMessages(messages, nextMessages);
          report(messages.filter((message) => message.role === 'user').length);
          // Browser scroll offsets can be fractional and layout can shrink during hydration.
          if (scroller.scrollTop > before + 0.5 || maxScroll() - scroller.scrollTop <= 2) {
            stalled = 0;
            if (scroller.scrollTop > furthestPosition + 0.5) {
              furthestPosition = scroller.scrollTop;
              progress();
            }
          } else if (++stalled >= 3) {
            throw new Error('Conversation scroller did not advance');
          }
        }
        if (!containsWindow(messages, initialMessages)) messages = mergeExportMessages(messages, initialMessages);
      }
      console.info('[Gemini Usage Timeline] Export history loaded:', {
        scrollerTag: scroller.tagName,
        scrollerId: scroller.id,
        initialCount: initialMessages.length,
        finalCount: messages.length,
        scrollHeight: scroller.scrollHeight,
      });
      return messages;
    } finally {
      if (scroller.isConnected !== false && extractConversationKey() === conversationKey) {
        scroll(wasAtBottom ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : originalTop);
        scheduleUISync();
      }
    }
  }

  async function exportConversationMarkdown(options = {}) {
    if (exportInFlight) return null;
    exportInFlight = true;
    const status = h('div', { role: 'status', 'aria-live': 'polite' });
    Object.assign(status.style, { position: 'fixed', right: '24px', bottom: '24px', zIndex: '2147483647', padding: '10px 14px', borderRadius: '8px', background: '#303134', color: '#fff', fontSize: '14px' });
    (document.body || document.documentElement).appendChild(status);
    const report = (count) => {
      status.textContent = uiText(`Loading full chat (${count} turns)…`, `正在加载完整对话（已加载 ${count} 轮）…`);
      uiRefs.exportBtn?.setAttribute('title', status.textContent);
    };
    report(0);
    try {
      const scroller = findChatScroller(document.querySelector(USER_TURN_SELECTOR));
      const messages = scroller
        ? await loadFullConversation(scroller, report, options)
        : collectConversationMessages();
      if (!messages.length) throw new Error('Conversation has no exportable messages');
      const md = buildConversationMarkdown(messages);
      const filename = buildExportFilename(getConversationTitle());
      if (typeof Blob === 'function' && typeof URL?.createObjectURL === 'function') {
        const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = h('a', { href: url, download: filename, style: 'display:none' });
        (document.body || document.documentElement).appendChild(a);
        a.click?.();
        a.remove?.();
        setTimeout(() => URL.revokeObjectURL?.(url), 1500);
      }
      if (uiRefs.exportBtn) {
        uiRefs.exportBtn.setAttribute('data-exported', 'true');
        setTimeout(() => uiRefs.exportBtn?.removeAttribute('data-exported'), 1600);
      }
      status.remove();
      return { filename, markdown: md };
    } catch (error) {
      console.error('[Gemini Usage Timeline] Export failed:', error);
      status.textContent = uiText('Could not load the full conversation. Please try again.', '无法加载完整对话，请重试。');
      setTimeout(() => status.remove(), 6000);
      return null;
    } finally {
      exportInFlight = false;
      uiRefs.exportBtn?.setAttribute('title', uiText('Export conversation as Markdown', '将对话导出为 Markdown'));
    }
  }

  function closeActiveMenuOverlay(triggerBtn = null) {
    const backdrop = document.querySelector?.('.cdk-overlay-backdrop');
    if (backdrop?.click) {
      backdrop.click();
      return;
    }
    if (typeof KeyboardEvent === 'function') {
      document.dispatchEvent?.(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      if (triggerBtn && triggerBtn.getAttribute?.('aria-expanded') === 'true') {
        document.dispatchEvent?.(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      }
    }
  }

  const MENU_PDF_RE = /download\s*pdf|[下]?[载載]\s*pdf/i;
  const MENU_DOCS_RE = /export\s*to\s*docs|[导導]出到|匯出至/i;
  const MENU_PIN_RE = /(?:^|[^a-z])(?:un)?pin(?:[^a-z]|$)|置[顶頂]|固定/i;
  const MENU_DELETE_RE = /\bdelete\b|[删刪]除/i;

  function menuItemLabel(el) {
    return [el.getAttribute?.('aria-label'), el.getAttribute?.('title'), el.innerText || el.textContent].filter(Boolean).join(' ');
  }

  function isTopRightConversationMenu(menuEl) {
    if (!menuEl) return false;
    const items = Array.from(menuEl.querySelectorAll?.('button, [role="menuitem"], a') || []);
    if (items.length === 0) return false;
    const labels = items.map(menuItemLabel);
    const hasExportOrPdf = labels.some((t) => MENU_PDF_RE.test(t) || MENU_DOCS_RE.test(t));
    if (hasExportOrPdf) return true;

    const hasChatActions =
      labels.some((t) => MENU_PIN_RE.test(t)) &&
      labels.some((t) => MENU_DELETE_RE.test(t));
    if (!hasChatActions) return false;

    if (menuEl.getBoundingClientRect) {
      const r = menuEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        return r.top <= 240 && r.left >= (window.innerWidth || 1200) * 0.5;
      }
    }
    return false;
  }

  function syncMenuExportItem() {
    if (!extractConversationKey()) return;
    const menus = Array.from(
      document.querySelectorAll?.('[role="menu"], .mat-mdc-menu-panel, .mat-menu-panel') || []
    );
    for (const menu of menus) {
      const container = menu.querySelector?.('.mat-mdc-menu-content, .mat-menu-content') || menu;
      if (container.querySelector?.('#gxu-menu-export-md')) continue;
      if (!isTopRightConversationMenu(menu)) continue;

      const existingItems = Array.from(container.children || []);
      const downloadPdfItem = existingItems.find((el) => MENU_PDF_RE.test(menuItemLabel(el)));
      const exportDocsItem = existingItems.find((el) => MENU_DOCS_RE.test(menuItemLabel(el)));
      const templateItem = downloadPdfItem || exportDocsItem || existingItems[0];

      let itemBtn;
      if (templateItem && typeof templateItem.cloneNode === 'function') {
        itemBtn = templateItem.cloneNode(true);
        itemBtn.id = 'gxu-menu-export-md';
        itemBtn.removeAttribute?.('data-test-id');
        itemBtn.removeAttribute?.('jslog');
        itemBtn.removeAttribute?.('aria-describedby');
        itemBtn.removeAttribute?.('aria-labelledby');
        itemBtn.setAttribute('aria-label', uiText('Export Markdown', '导出 Markdown'));
        const iconEl = itemBtn.querySelector?.('mat-icon, .google-symbols, .luminous-symbols, .material-symbols-rounded');
        if (iconEl) {
          const hasFonticon = Boolean(iconEl.hasAttribute?.('fonticon'));
          const hasMatName = Boolean(iconEl.hasAttribute?.('data-mat-icon-name'));
          if (hasFonticon) iconEl.setAttribute('fonticon', 'download');
          if (hasMatName) iconEl.setAttribute('data-mat-icon-name', 'download');
          const hasSvg = Boolean(iconEl.querySelector?.('svg'));
          if (hasSvg && templateItem !== downloadPdfItem) {
            clearChildren(iconEl);
            iconEl.appendChild(
              svg(
                'svg',
                {
                  viewBox: '0 0 24 24',
                  width: '20',
                  height: '20',
                  fill: 'none',
                  stroke: 'currentColor',
                  'stroke-width': '1.5',
                  'stroke-linecap': 'round',
                  'stroke-linejoin': 'round',
                },
                [
                  svg('path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }),
                  svg('polyline', { points: '7 10 12 15 17 10' }),
                  svg('line', { x1: '12', y1: '15', x2: '12', y2: '3' }),
                ]
              )
            );
          } else if (!hasSvg) {
            // Avoid rendering duplicate ligatures when fonticon::before already supplies the glyph
            iconEl.textContent = hasFonticon ? '' : 'download';
          }
        }
        const labelEl = itemBtn.querySelector?.('.mat-mdc-menu-item-text, .mdc-list-item__primary-text');
        if (labelEl) {
          labelEl.textContent = uiText('Export Markdown', '导出 Markdown');
        } else {
          const walker = typeof document.createTreeWalker === 'function' ? document.createTreeWalker(itemBtn, 4) : null;
          const textNodes = [];
          while (walker?.nextNode?.()) {
            const n = walker.currentNode;
            if (n.parentElement?.closest?.('mat-icon')) continue;
            const t = (n.textContent || '').trim();
            if (t) textNodes.push({ node: n, text: t, hidden: Boolean(n.parentElement?.closest?.('[aria-hidden="true"]')) });
          }
          // Prefer visible non-ligature label node (e.g. "Download PDF"), and normalize icon ligature to "download"
          const iconLigatureNode = textNodes.find((x) => x.hidden || /^[a-z][a-z0-9_]*$/.test(x.text));
          if (iconLigatureNode && templateItem !== downloadPdfItem) {
            iconLigatureNode.node.textContent = 'download';
          }
          const labelNode =
            textNodes.find((x) => !x.hidden && !/^[a-z][a-z0-9_]*$/.test(x.text)) ||
            textNodes[textNodes.length - 1];
          if (labelNode) {
            labelNode.node.textContent = uiText('Export Markdown', '导出 Markdown');
          } else {
            itemBtn.textContent = uiText('Export Markdown', '导出 Markdown');
          }
        }
      } else {
        const icon = svg(
          'svg',
          {
            viewBox: '0 0 24 24',
            width: '20',
            height: '20',
            fill: 'none',
            stroke: 'currentColor',
            'stroke-width': '1.5',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          },
          [
            svg('path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }),
            svg('polyline', { points: '7 10 12 15 17 10' }),
            svg('line', { x1: '12', y1: '15', x2: '12', y2: '3' }),
          ]
        );
        itemBtn = h(
          'button',
          {
            type: 'button',
            role: 'menuitem',
            className: 'mat-mdc-menu-item mat-focus-indicator gxu-menu-export-item--fallback',
            id: 'gxu-menu-export-md',
          },
          [icon, h('span', { className: 'mat-mdc-menu-item-text', textContent: uiText('Export Markdown', '导出 Markdown') })]
        );
      }

      itemBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        exportConversationMarkdown();
        closeActiveMenuOverlay();
      });

      const deleteItem = existingItems.find((el) => MENU_DELETE_RE.test(menuItemLabel(el)));
      if (exportDocsItem && exportDocsItem.nextElementSibling) {
        container.insertBefore(itemBtn, exportDocsItem.nextElementSibling);
      } else if (deleteItem) {
        container.insertBefore(itemBtn, deleteItem);
      } else {
        container.appendChild(itemBtn);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Workspace Mode (Chat vs Task) & Auto High Thinking Level
  // ---------------------------------------------------------------------------

  const autoHighDoneScopes = new Set();
  const autoHighUserOverrides = new Set();
  const autoHighAttempts = new Map();
  const detectedTaskConvs = new Set();
  let autoHighInFlight = false;
  let autoHighLastAttemptAt = 0;
  let autoHighNavSettleUntil = 0;
  let autoHighRetryTimer = null;
  let lastObservedConvKey = '';
  let lastObservedWorkspaceMode = 'chat';

  function normalizeAutoThinkingLevel(raw) {
    const val = String(raw ?? '').trim().toLowerCase();
    if (val === '0' || val === 'false' || val === 'off' || val === 'none') return 'off';
    if (val === 'medium' || val === 'med' || val === 'mid') return 'medium';
    return 'high';
  }

  function getAutoThinkingLevel() {
    const raw = safeGetStorage(STORAGE_KEYS.autoHigh);
    if (raw === null || raw === undefined || raw === '') return 'high';
    return normalizeAutoThinkingLevel(raw);
  }

  function setAutoThinkingLevel(level) {
    const norm = normalizeAutoThinkingLevel(level);
    safeSetStorage(STORAGE_KEYS.autoHigh, norm);
  }

  function formatAutoThinkingLabel(level) {
    if (level === 'medium') return uiText('Auto: Medium', '自动思考：中');
    if (level === 'off') return uiText('Auto: OFF', '自动思考：关');
    return uiText('Auto: High', '自动思考：高');
  }

  function isAutoHighEnabled() {
    return getAutoThinkingLevel() !== 'off';
  }

  function setAutoHighEnabled(enabled) {
    setAutoThinkingLevel(enabled ? 'high' : 'off');
  }

  function isDraftConversationKey(convKey) {
    return !convKey || convKey === 'new' || convKey.endsWith(':draft');
  }

  function stripMaterialIconLigatures(raw) {
    return String(raw || '')
      .replace(
        /\b(?:keyboard_arrow_(?:down|up|right|left)|expand_(?:more|less)|arrow_drop_(?:down|up)|unfold_more|check_small|check_circle|progress_activity|pause_circle|more_vert|more_horiz|computer|schedule|error|gemini_chat|side_nav|add_2|notebook|features|image_create|settings_alt)\b/gi,
        ' '
      )
      .replace(/(?:keyboard_arrow_(?:down|up|right|left)|expand_(?:more|less)|arrow_drop_(?:down|up))/gi, ' ')
      .replace(/^check_small/i, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isElementRendered(el) {
    if (!el) return false;
    if (!el.getBoundingClientRect) return true;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function classifyDraftSwitcherItem(el) {
    if (!el) return null;
    const jslog = el.getAttribute?.('jslog') || '';
    if (jslog.startsWith('370080;')) return 'task';
    if (jslog.startsWith('370079;')) return 'chat';
    const parentVal = el.closest?.('gem-segmented-button')?.getAttribute?.('data-value');
    if (parentVal === '40') return 'task';
    if (parentVal === '0') return 'chat';
    const label = stripMaterialIconLigatures(el.innerText || el.textContent || '');
    if (/^(?:task|tasks|任务)$/i.test(label)) return 'task';
    if (/^(?:chat|chats|对话|聊天)$/i.test(label)) return 'chat';
    return null;
  }

  function isDraftSwitcherSelected(el) {
    if (!el) return false;
    if (el.getAttribute?.('aria-pressed') === 'true') return true;
    if (el.getAttribute?.('aria-selected') === 'true') return true;
    if (el.hasAttribute?.('data-active') || el.hasAttribute?.('data-selected')) return true;
    if (el.closest?.('gem-segmented-button.gem-segmented-button-selected')) return true;
    return false;
  }

  function getWorkspaceMode() {
    const convKey = extractConversationKey();

    // 1. Draft / new conversation switcher:
    //    - Angular: .gem-segmented-button-action[aria-pressed="true"]
    //    - React/Base-UI Island: [role="tablist"][aria-label*="Conversation mode"] [role="tab"][aria-selected="true"]
    const draftCandidates = Array.from(
      document.querySelectorAll?.(
        '.gem-segmented-button-action, [role="tablist"] [role="tab"], [role="tab"]'
      ) || []
    ).filter(isElementRendered);

    for (const item of draftCandidates) {
      if (!isDraftSwitcherSelected(item)) continue;
      const kind = classifyDraftSwitcherItem(item);
      if (kind) return kind;
    }

    // 2. Existing conversation: check cached ground-truth & Remy (Task VM / Plan) structural markers
    if (convKey && !isDraftConversationKey(convKey) && detectedTaskConvs.has(convKey)) {
      return 'task';
    }

    const remyControls = Array.from(
      document.querySelectorAll?.(
        '[data-test-id="remy-vm-command-execution-button"], [data-test-id="remy-plan-pill"], [data-test-id^="remy-"], [data-testid^="remy-"], button[jslog^="323568;"], button[jslog^="322654;"]'
      ) || []
    ).filter(isElementRendered);
    if (remyControls.length > 0) {
      if (convKey && !isDraftConversationKey(convKey)) {
        detectedTaskConvs.add(convKey);
      }
      return 'task';
    }

    // 3. Active sidebar conversation row Task spinner (progress_activity)
    if (convKey && convKey.startsWith('app:') && !isDraftConversationKey(convKey)) {
      const rawId = convKey.slice(4);
      const sidebarItem =
        document.querySelector?.(`[data-conversation-id="c_${rawId}"]`)?.closest?.('[data-test-id="conversation"]') ||
        document.querySelector?.(`a[href$="/app/${rawId}"]`)?.closest?.('[data-test-id="conversation"], gem-nav-list-item');
      if (sidebarItem && /\bprogress_activity\b/.test(sidebarItem.textContent || '')) {
        detectedTaskConvs.add(convKey);
        return 'task';
      }
    }

    // 4. Fallback top-right header Task status pill check (ignores Material ligature prefixes like "computer Computer")
    const topRightBtns = Array.from(document.querySelectorAll?.('button, [role="button"]') || []).filter((el) => {
      if (!el.getBoundingClientRect) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.top < 110 && r.left > (window.innerWidth || 1200) * 0.45;
    });
    const hasShareBtn = topRightBtns.some((el) =>
      /\bshare\b|分享/i.test(`${el.getAttribute?.('aria-label') || ''} ${el.innerText || el.textContent || ''}`)
    );
    const hasTaskPill = topRightBtns.some((el) => {
      const cleaned = stripMaterialIconLigatures(el.innerText || el.textContent || '');
      const raw = (el.innerText || el.textContent || '').trim();
      return (
        /^(?:complete|completed|running|in progress|needs input|paused|stopped|failed|cancelled|canceled|computer|已完成|运行中|需要输入|已暂停|已停止)$/i.test(
          cleaned
        ) ||
        /^(?:computer\s+computer|complete|completed|running|in progress|needs input|computer)$/i.test(raw)
      );
    });
    if (hasTaskPill && !hasShareBtn) {
      if (convKey && !isDraftConversationKey(convKey)) {
        detectedTaskConvs.add(convKey);
      }
      return 'task';
    }

    return 'chat';
  }

  function syncWorkspaceModeUI() {
    const convKey = extractConversationKey();
    const mode = getWorkspaceMode();
    if (convKey) {
      lastObservedConvKey = convKey;
      lastObservedWorkspaceMode = mode;
    }
    if (uiRefs.workspaceModePill) {
      if (!convKey) {
        setAttrIfChanged(uiRefs.workspaceModePill, 'data-hidden', 'true');
      } else {
        setAttrIfChanged(uiRefs.workspaceModePill, 'data-hidden', 'false');
        setAttrIfChanged(uiRefs.workspaceModePill, 'data-mode', mode);
        uiRefs.workspaceModePill.textContent = mode === 'task' ? uiText('Task', '任务') : uiText('Chat', '对话');
      }
    }
    if (uiRefs.autoHighBtn) {
      const level = getAutoThinkingLevel();
      setAttrIfChanged(uiRefs.autoHighBtn, 'data-workspace-mode', mode);
      setAttrIfChanged(uiRefs.autoHighBtn, 'data-level', level);
      setAttrIfChanged(uiRefs.autoHighBtn, 'data-enabled', level !== 'off' ? 'true' : 'false');
      uiRefs.autoHighBtn.textContent = formatAutoThinkingLabel(level);
      setAttrIfChanged(
        uiRefs.autoHighBtn,
        'title',
        mode === 'task'
          ? uiText('Task mode has no thinking-level menu (Auto Thinking applies in Chat mode)', '任务模式没有思考级别菜单（仅在对话模式中自动切换）')
          : uiText('Click to cycle Auto Thinking level in Chat mode (High → Medium → Off)', '点击切换对话模式自动思考级别（高 → 中 → 关）')
      );
    }
    return mode;
  }

  function extractModeButtonMeta(btn) {
    const aria = (btn.getAttribute?.('aria-label') || '').trim();
    const rawText = (btn.innerText || btn.textContent || '').trim();
    const cleanedText = stripMaterialIconLigatures(rawText);
    const ariaSelectionMatch = aria.match(/(?:currently|selected\s+model\s*:)\s*(.+)$/i);
    const ariaSelection = ariaSelectionMatch ? stripMaterialIconLigatures(ariaSelectionMatch[1]) : '';
    const effectiveLabel = cleanedText || ariaSelection || aria;
    const combinedSelection = `${cleanedText} ${ariaSelection}`.trim() || aria;

    const isAuto = /^(?:auto(?:\b|\s|$)|自动|自動)/i.test(effectiveLabel) || /^(?:auto|自动|自動)$/i.test(ariaSelection);
    const isHigh = /\bhigh\b|(?:^|\s)高(?:$|\s)/i.test(combinedSelection);
    const isMedium = /\bmedium\b|(?:^|\s)中(?:$|\s)/i.test(combinedSelection);
    const isLow = /\blow\b|(?:^|\s)低(?:$|\s)/i.test(combinedSelection);
    const thinkingLevel = isHigh ? 'high' : isMedium ? 'medium' : isLow ? 'low' : '';
    const modelBase =
      effectiveLabel
        .replace(/\b(?:low|medium|high|thinking)\b/gi, '')
        .replace(/[低中高]/g, '')
        .replace(/\s+/g, ' ')
        .trim() || ariaSelection || aria;

    return { aria, text: cleanedText, isAuto, isHigh, isMedium, thinkingLevel, modelBase };
  }

  function findModePickerButton() {
    const btns = Array.from(
      document.querySelectorAll?.(
        '[data-test-id="bard-mode-menu-button"], [data-testid="bard-mode-menu-button"], button[aria-label^="Selected model:"], button[aria-label*="mode picker" i], button[aria-label*="已选择的模型"], button[aria-label*="已選取的模型"], button[aria-label*="选择模型"], button[aria-label*="選擇模型"]'
      ) || []
    );
    for (const btn of btns) {
      if (!btn.getBoundingClientRect) return btn;
      const r = btn.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return btn;
    }
    return null;
  }

  function isModelOptionItem(el) {
    if (!el) return false;
    if (el.hasAttribute?.('data-mode-id')) return true;
    const testId = el.getAttribute?.('data-test-id') || el.getAttribute?.('data-testid') || '';
    if (testId.startsWith('bard-mode-option-')) return true;
    const jslog = el.getAttribute?.('jslog') || '';
    if (/^(?:242569|359084);/.test(jslog)) return true;
    return false;
  }

  function classifyThinkingLevelItem(el) {
    if (!el || isModelOptionItem(el)) return null;
    const explicitLabel = (el.querySelector?.('.label')?.textContent || '').trim();
    if (explicitLabel) {
      if (/^(?:high|高)$/i.test(explicitLabel)) return 'high';
      if (/^(?:medium|中)$/i.test(explicitLabel)) return 'medium';
      if (/^(?:low|低)$/i.test(explicitLabel)) return 'low';
    }

    if (typeof document.createTreeWalker === 'function') {
      const walker = document.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */);
      while (walker.nextNode()) {
        const t = (walker.currentNode.textContent || '').trim();
        if (!t || /^(?:check_small|check|done)$/i.test(t)) continue;
        if (/^(?:high|高)$/i.test(t)) return 'high';
        if (/^(?:medium|中)$/i.test(t)) return 'medium';
        if (/^(?:low|低)$/i.test(t)) return 'low';
        break;
      }
    }

    const fallback = (el.innerText || el.textContent || '')
      .replace(/^(?:\s*(?:check_small|check|done)\s*)+/i, '')
      .trim();
    if (/^(?:high(?:\b|[A-Z])|高)/i.test(fallback) && !/^hydrogen/i.test(fallback)) return 'high';
    if (/^(?:medium(?:\b|[A-Z])|中)/i.test(fallback)) return 'medium';
    if (/^(?:low(?:\b|[A-Z])|低)/i.test(fallback)) return 'low';
    return null;
  }

  function getCurrentAutoHighScope(btn) {
    const meta = extractModeButtonMeta(btn);
    const convKey = extractConversationKey() || 'new';
    const workspaceMode = getWorkspaceMode();
    const targetLevel = getAutoThinkingLevel();
    return {
      meta,
      convKey,
      workspaceMode,
      targetLevel,
      scopeKey: `${workspaceMode}::${convKey}::${meta.modelBase}::${targetLevel}`,
    };
  }

  function clearAutoHighForConv(convKey) {
    const targetConv = convKey || extractConversationKey() || 'new';
    const needle = `::${targetConv}::`;
    for (const key of Array.from(autoHighDoneScopes)) {
      if (key.includes(needle)) autoHighDoneScopes.delete(key);
    }
    for (const key of Array.from(autoHighUserOverrides)) {
      if (key.includes(needle)) autoHighUserOverrides.delete(key);
    }
    for (const key of Array.from(autoHighAttempts.keys())) {
      if (key.includes(needle)) autoHighAttempts.delete(key);
    }
  }

  function resetAutoHighForNavigation(delayMs = 450) {
    autoHighNavSettleUntil = Date.now() + delayMs;
    if (autoHighRetryTimer) {
      clearTimeout(autoHighRetryTimer);
      autoHighRetryTimer = null;
    }
    autoHighRetryTimer = setTimeout(() => {
      autoHighRetryTimer = null;
      syncWorkspaceModeUI();
      ensureHighThinkingLevel();
      // Follow-up check for conversations whose header/mode button hydrates slower after SPA routing
      setTimeout(() => {
        syncWorkspaceModeUI();
        ensureHighThinkingLevel();
      }, 650);
    }, delayMs + 40);
  }

  function findStopControl() {
    const controls = document.querySelectorAll?.(
      '.send-button.stop, button[aria-label*="Stop" i], button[aria-label*="停止"], mat-icon[fonticon="stop"], [data-mat-icon-name="stop"]'
    ) || [];
    return Array.from(controls).find(isElementRendered) || null;
  }

  function isCurrentlyGenerating() {
    return Boolean(isGenerating || findStopControl());
  }

  function waitMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function pollForValue(getter, delays) {
    const immediate = getter();
    if (immediate) return immediate;
    for (const ms of delays) {
      await waitMs(ms);
      const val = getter();
      if (val) return val;
    }
    return null;
  }

  function findRootModeMenu(btn) {
    const ctrlId = btn.getAttribute?.('aria-controls');
    if (ctrlId) {
      const byCtrl = document.getElementById(ctrlId);
      if (byCtrl) return byCtrl;
    }
    const gemMenu = document.querySelector?.('[data-test-id="gem-mode-menu"]');
    if (gemMenu) return gemMenu;
    const btnId = btn.id;
    const menus = Array.from(document.querySelectorAll?.('[role="menu"]') || []);
    if (btnId) {
      const labelled = menus.find((m) => m.getAttribute?.('aria-labelledby') === btnId);
      if (labelled) return labelled;
    }
    return menus[0] || null;
  }

  function collectThinkingRadios(root) {
    const candidates = Array.from(
      root?.querySelectorAll?.('gem-menu-item[role="menuitemradio"], [role="menuitemradio"]') || []
    );
    const items = [];
    for (const el of candidates) {
      const level = classifyThinkingLevelItem(el);
      if (level) items.push({ el, level });
    }
    return items;
  }

  function findThinkingSubmenuTrigger(menu) {
    const items = Array.from(
      menu?.querySelectorAll?.('[role="menuitem"][aria-haspopup], gem-menu-item[role="menuitem"], [role="menuitem"]') || []
    );
    return (
      items.find((el) => {
        const jslog = el.getAttribute?.('jslog') || '';
        if (jslog.startsWith('323337;')) return true;
        const txt = stripMaterialIconLigatures(el.innerText || el.textContent || '');
        return /thinking\s*level|思考/i.test(txt);
      }) || null
    );
  }

  function ensureHighThinkingLevel() {
    const targetLevel = getAutoThinkingLevel();
    if (targetLevel === 'off' || autoHighInFlight) return false;
    if (NON_CHAT_PATH_RE.test(location.pathname)) return false;
    if (Date.now() < autoHighNavSettleUntil) return false;
    if (isCurrentlyGenerating()) return false;

    const btn = findModePickerButton();
    if (!btn) return false;
    if (btn.disabled || btn.getAttribute?.('aria-disabled') === 'true') return false;
    if (btn.getAttribute?.('aria-expanded') === 'true') return false;

    const { meta, convKey, workspaceMode, scopeKey } = getCurrentAutoHighScope(btn);
    if (workspaceMode === 'task') return false;
    if (meta.isAuto) return false;
    if (autoHighUserOverrides.has(scopeKey)) return false;
    if (meta.thinkingLevel === targetLevel) {
      autoHighDoneScopes.add(scopeKey);
      return false;
    }
    if (autoHighDoneScopes.has(scopeKey)) return false;

    const now = Date.now();
    if (now - autoHighLastAttemptAt < 450) return false;
    const tries = autoHighAttempts.get(scopeKey) || 0;
    if (tries >= 3) return false;
    autoHighAttempts.set(scopeKey, tries + 1);
    autoHighLastAttemptAt = now;

    autoHighInFlight = true;
    document.documentElement?.classList?.add('gxu-auto-thinking-stealth');

    try {
      btn.click?.();
    } catch {
      document.documentElement?.classList?.remove('gxu-auto-thinking-stealth');
      autoHighInFlight = false;
      if ((autoHighAttempts.get(scopeKey) || 0) < 3) setTimeout(() => ensureHighThinkingLevel(), 500);
      return false;
    }

    const subTriggerAlreadyRe =
      targetLevel === 'medium'
        ? /thinking\s*level\s+medium\b|思考[^\n]*中/i
        : /thinking\s*level\s+high\b|思考[^\n]*高/i;

    (async () => {
      let outcome = 'retry';
      try {
        const menu = await pollForValue(() => findRootModeMenu(btn), [40, 60, 80, 100]);
        if (menu) {
          let thinkingItems = collectThinkingRadios(menu);
          let targetEntry = thinkingItems.find((x) => x.level === targetLevel) || null;

          if (!targetEntry) {
            const subTrigger = findThinkingSubmenuTrigger(menu);
            if (subTrigger) {
              const subText = stripMaterialIconLigatures(subTrigger.innerText || subTrigger.textContent || '');
              if (subTriggerAlreadyRe.test(subText)) {
                outcome = 'already_target';
              } else {
                subTrigger.click?.();
                const findSubTarget = () => {
                  const subMenus = Array.from(document.querySelectorAll?.('[role="menu"]') || []).filter(
                    (m) => m !== menu
                  );
                  for (const sm of subMenus) {
                    const subItems = collectThinkingRadios(sm);
                    const hit = subItems.find((x) => x.level === targetLevel);
                    if (hit) return hit;
                  }
                  return null;
                };

                targetEntry = await pollForValue(findSubTarget, [45, 65]);
                if (!targetEntry && subTrigger.getAttribute?.('aria-expanded') !== 'true') {
                  if (typeof PointerEvent === 'function') {
                    subTrigger.dispatchEvent?.(
                      new PointerEvent('pointerenter', { bubbles: true, pointerType: 'mouse' })
                    );
                    subTrigger.dispatchEvent?.(
                      new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse' })
                    );
                  }
                  if (typeof KeyboardEvent === 'function') {
                    subTrigger.dispatchEvent?.(
                      new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true })
                    );
                  }
                  targetEntry = await pollForValue(findSubTarget, [55, 80]);
                }
              }
            } else {
              const modelOptions = Array.from(
                menu.querySelectorAll?.('gem-menu-item[role="menuitemradio"], [role="menuitemradio"]') || []
              ).filter(isModelOptionItem);
              if (modelOptions.length > 0) {
                outcome = 'no_thinking_menu';

              }
            }
          }

          if (targetEntry) {
            const { el: targetItem } = targetEntry;
            if (targetItem.getAttribute?.('aria-checked') === 'true') {
              outcome = 'already_target';
            } else if (targetItem.getAttribute?.('aria-disabled') === 'true') {
              outcome = 'unsupported';
            } else {
              targetItem.click?.();
              outcome = 'clicked_target';
              await waitMs(45);
            }
          }
        }
      } finally {
        const liveBtn = findModePickerButton() || btn;
        if (liveBtn.getAttribute?.('aria-expanded') === 'true') {
          closeActiveMenuOverlay(liveBtn);
          await waitMs(30);
        }
        document.documentElement?.classList?.remove('gxu-auto-thinking-stealth');
        autoHighInFlight = false;
        syncWorkspaceModeUI();

        if (outcome === 'already_target' || outcome === 'unsupported') {
          autoHighDoneScopes.add(scopeKey);
        } else if (outcome === 'retry' || outcome === 'no_thinking_menu') {
          if ((autoHighAttempts.get(scopeKey) || 0) < 3) setTimeout(() => ensureHighThinkingLevel(), 500);
        } else if (outcome === 'clicked_target') {
          const updatedBtn = findModePickerButton() || btn;
          if (extractModeButtonMeta(updatedBtn).thinkingLevel === targetLevel) {
            autoHighDoneScopes.add(scopeKey);
          } else if ((autoHighAttempts.get(scopeKey) || 0) < 3) {
            setTimeout(() => ensureHighThinkingLevel(), 500);
          }
        }
      }
    })();

    return true;
  }

  // ---------------------------------------------------------------------------
  // Sidebar Projects (Folder Organization for Conversations)
  // ---------------------------------------------------------------------------

  const PROJECT_COLORS = [
    '#4c8df6', // Blue
    '#34a853', // Green
    '#fbbc04', // Amber
    '#ea4335', // Coral Red
    '#a142f4', // Purple
    '#24c1e0', // Cyan
    '#f538a0', // Pink
    '#8e918f', // Neutral Slate
  ];

  // 36 Authentic Google Luminous Symbols / Google Symbols icons (shared 1:1 with Android Gemini Companion v0.5.0)
  const PROJECT_ICONS = [
    { key: 'folder', label: 'Folder', sym: 'folder', androidIconId: 1, paths: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'] },
    { key: 'sparkle', label: 'Gemini', sym: 'auto_awesome', androidIconId: 19, paths: ['M12 3c.7 4.2 2.8 6.3 7 7-4.2.7-6.3 2.8-7 7-.7-4.2-2.8-6.3-7-7 4.2-.7 6.3-2.8 7-7z'] },
    { key: 'code', label: 'Code', sym: 'code', androidIconId: 12, paths: ['M8 9l-4 3 4 3', 'M16 9l4 3-4 3', 'M13.5 6l-3 12'] },
    { key: 'terminal', label: 'Terminal', sym: 'terminal', androidIconId: 12, paths: ['M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', 'M8 10l2.5 2L8 14', 'M12.5 14H16'] },
    { key: 'desktop', label: 'Desktop', sym: 'desktop_windows', androidIconId: 1, paths: ['M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M8 20h8', 'M12 17v3'] },
    { key: 'laptop', label: 'Laptop', sym: 'computer', androidIconId: 1, paths: ['M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10H4z', 'M2 19h20'] },
    { key: 'server', label: 'Server', sym: 'dns', androidIconId: 12, paths: ['M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', 'M4 15a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z'] },
    { key: 'cloud', label: 'Cloud', sym: 'cloud', androidIconId: 1, paths: ['M7 18h10a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.2 8.7 3.8 3.8 0 0 0 7 18z'] },
    { key: 'bolt', label: 'Bolt / API', sym: 'bolt', androidIconId: 14, paths: ['M13 3L5.5 13H12l-1 8 7.5-10H12z'] },
    { key: 'cpu', label: 'Network / AI', sym: 'hub', androidIconId: 14, paths: ['M7 7h10v10H7z', 'M10 10h4v4h-4z'] },
    { key: 'database', label: 'Database', sym: 'database', androidIconId: 12, paths: ['M5 7c0 1.7 3.1 3 7 3s7-1.3 7-3-3.1-3-7-3-7 1.3-7 3z', 'M5 7v10c0 1.7 3.1 3 7 3s7-1.3 7-3V7'] },
    { key: 'bug', label: 'Debug', sym: 'bug_report', androidIconId: 12, paths: ['M9 9a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z', 'M5 11h4', 'M15 11h4'] },
    { key: 'wrench', label: 'Tools', sym: 'build', androidIconId: 12, paths: ['M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.5-2.5z'] },
    { key: 'science', label: 'Science', sym: 'science', androidIconId: 14, paths: ['M9 3h6', 'M10 3v5.5L5.2 17.4A2 2 0 0 0 7 20h10a2 2 0 0 0 1.8-2.6L14 8.5V3'] },
    { key: 'research', label: 'Research', sym: 'travel_explore', androidIconId: 14, paths: ['M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z', 'M20 20l-4.2-4.2'] },
    { key: 'work', label: 'Work', sym: 'work', androidIconId: 4, paths: ['M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'] },
    { key: 'payments', label: 'Finance', sym: 'payments', androidIconId: 6, paths: ['M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M3 10h18'] },
    { key: 'star', label: 'Star', sym: 'star', androidIconId: 19, paths: ['M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z'] },
    { key: 'book', label: 'Book', sym: 'menu_book', androidIconId: 3, paths: ['M5 5a2 2 0 0 1 2-2h12v16H7a2 2 0 0 0-2 2z'] },
    { key: 'note', label: 'Notes', sym: 'edit_note', androidIconId: 13, paths: ['M5 4h14a1 1 0 0 1 1 1v10l-5 5H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z'] },
    { key: 'lightbulb', label: 'Ideas', sym: 'lightbulb', androidIconId: 14, paths: ['M9 18h6', 'M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.1 1.4 1.3 2.4h5c.2-1 .6-1.8 1.3-2.4A6 6 0 0 0 12 3z'] },
    { key: 'rocket', label: 'Travel', sym: 'flight', androidIconId: 7, paths: ['M14 4c3 0 6 1 6 1s1 3 1 6c0 4-3.5 7.5-7 9l-5-5c1.5-3.5 5-7 9-7z'] },
    { key: 'shield', label: 'Security', sym: 'shield', androidIconId: 1, paths: ['M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6z'] },
    { key: 'key', label: 'Lock / Key', sym: 'key', androidIconId: 1, paths: ['M8 15a4 4 0 1 1 2.8-6.8L20 8v3h-2v2h-2v2h-4.2A4 4 0 0 1 8 15z'] },
    { key: 'globe', label: 'Web', sym: 'public', androidIconId: 1, paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M3.6 9h16.8', 'M3.6 15h16.8'] },
    { key: 'chat', label: 'Chat', sym: 'chat_bubble', androidIconId: 1, paths: ['M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 3z'] },
    { key: 'search', label: 'Search', sym: 'search', androidIconId: 14, paths: ['M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z', 'M20 20l-4.2-4.2'] },
    { key: 'palette', label: 'Creative', sym: 'palette', androidIconId: 11, paths: ['M12 3a9 9 0 0 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h6a3 3 0 0 0 3-3 6 6 0 0 0-9-6z'] },
    { key: 'image', label: 'Image', sym: 'image', androidIconId: 1, paths: ['M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z'] },
    { key: 'music', label: 'Music', sym: 'music_note', androidIconId: 16, paths: ['M9 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z', 'M9 17V6l11-2v11'] },
    { key: 'video', label: 'Video', sym: 'videocam', androidIconId: 1, paths: ['M3 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M17 10l4-2.5v9L17 14z'] },
    { key: 'home', label: 'Home', sym: 'home', androidIconId: 8, paths: ['M3 10.5L12 3l9 7.5', 'M5 9.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5'] },
    { key: 'flag', label: 'Flag', sym: 'flag', androidIconId: 19, paths: ['M5 21V4', 'M5 5h11l-2 4 2 4H5'] },
    { key: 'calendar', label: 'Calendar', sym: 'calendar_month', androidIconId: 15, paths: ['M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', 'M8 3v4', 'M16 3v4', 'M4 11h16'] },
    { key: 'shopping', label: 'Shopping', sym: 'storefront', androidIconId: 10, paths: ['M5 7h14l-1.5 12h-11z', 'M9 7a3 3 0 0 1 6 0'] },
    { key: 'fitness', label: 'Fitness', sym: 'fitness_center', androidIconId: 2, paths: ['M6 8v8', 'M18 8v8', 'M3 10v4', 'M21 10v4', 'M6 12h12'] },
  ];

  const PROJECT_ICON_MAP = new Map(PROJECT_ICONS.map((ic) => [ic.key, ic]));

  function resolveProjectIconKey(rawIcon, rawIconId) {
    if (typeof rawIcon === 'string' && PROJECT_ICON_MAP.has(rawIcon.trim().toLowerCase())) {
      return rawIcon.trim().toLowerCase();
    }
    const idNum = Number(rawIconId);
    if (idNum === 12) return 'code';
    if (idNum === 14) return 'science';
    if (idNum === 4) return 'work';
    if (idNum === 6) return 'payments';
    if (idNum === 19) return 'star';
    return 'folder';
  }

  function getAndroidIconIdForKey(iconKey) {
    return PROJECT_ICON_MAP.get(resolveProjectIconKey(iconKey))?.androidIconId || 1;
  }

  let projectsSectionEl = null;
  let projectsListEl = null;
  let projectsChevronEl = null;
  let projectsAddCurrentBtn = null;
  let projectPickerEl = null;
  let projectActionsMenuEl = null;
  let projectModalBackdropEl = null;
  let projectStateAccount = null;
  let projectState = null;
  let lastSidebarMenuConv = null;
  let lastProjectsRenderSig = '';

  function normalizeConversationId(raw) {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    const urlMatch = trimmed.match(/\/app\/([A-Za-z0-9_-]+)/);
    const id = urlMatch ? urlMatch[1] : trimmed.replace(/^app:/, '').replace(/^c_/, '');
    if (!id || id === 'draft' || id === 'new') return '';
    return id;
  }

  function buildConversationHref(convId, accountIndex = getAccountIndex()) {
    const id = normalizeConversationId(convId);
    if (!id) return `${getAccountPrefix(accountIndex)}/app`;
    return `${getAccountPrefix(accountIndex)}/app/${id}`;
  }

  function getCurrentConversationInfo() {
    const convKey = extractConversationKey();
    if (!convKey || !convKey.startsWith('app:') || isDraftConversationKey(convKey)) {
      return null;
    }
    const convId = normalizeConversationId(convKey);
    if (!convId) return null;

    // Prefer exact sidebar link text if available (avoids generic document.title while hydrating)
    const sidebarLink = findNativeConversationLink(convId);
    const sidebarTitle = sidebarLink
      ? stripMaterialIconLigatures(sidebarLink.innerText || sidebarLink.textContent || '')
      : '';
    const title = sidebarTitle || getConversationTitle() || uiText(`Chat ${convId.slice(0, 6)}`, `对话 ${convId.slice(0, 6)}`);
    return {
      convId,
      href: buildConversationHref(convId),
      title,
    };
  }

  function createEmptyProjectState() {
    return { version: 1, sectionCollapsed: false, projects: [] };
  }

  function sanitizeProjectState(raw) {
    const base = createEmptyProjectState();
    if (!raw || typeof raw !== 'object') return base;
    base.sectionCollapsed = Boolean(raw.sectionCollapsed);
    if (!Array.isArray(raw.projects)) return base;

    const seenProjIds = new Set();
    for (const p of raw.projects) {
      if (!p || typeof p !== 'object') continue;
      const name = String(p.name || '').trim().slice(0, 60);
      if (!name) continue;
      let id = String(p.id || '').trim() || `proj_${Math.random().toString(36).slice(2, 10)}`;
      while (seenProjIds.has(id)) {
        id = `proj_${Math.random().toString(36).slice(2, 10)}`;
      }
      seenProjIds.add(id);
      const color = PROJECT_COLORS.includes(p.color) ? p.color : PROJECT_COLORS[seenProjIds.size % PROJECT_COLORS.length];
      const items = [];
      const seenConvs = new Set();
      if (Array.isArray(p.items)) {
        for (const it of p.items) {
          const convId = normalizeConversationId(it?.convId || it?.href || '');
          if (!convId || seenConvs.has(convId)) continue;
          seenConvs.add(convId);
          items.push({
            convId,
            href: buildConversationHref(convId),
            title: String(it?.title || '').trim().slice(0, 120) || uiText(`Chat ${convId.slice(0, 6)}`, `对话 ${convId.slice(0, 6)}`),
            addedAt: Number.isFinite(it?.addedAt) ? it.addedAt : Date.now(),
          });
        }
      }
      const icon = resolveProjectIconKey(p.icon, p.iconId);
      base.projects.push({
        id,
        name,
        color,
        icon,
        iconId: Number.isFinite(Number(p.iconId)) ? Number(p.iconId) : getAndroidIconIdForKey(icon),
        collapsed: Boolean(p.collapsed),
        items,
      });
    }
    return base;
  }

  function loadProjectState(accountIndex = getAccountIndex()) {
    const acct = String(accountIndex || '0');
    const raw = safeGetStorage(STORAGE_KEYS.projectsPrefix + acct);
    let parsed = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
    }
    projectStateAccount = acct;
    projectState = sanitizeProjectState(parsed);
    return projectState;
  }

  function ensureProjectStateLoaded() {
    const acct = getAccountIndex();
    if (!projectState || projectStateAccount !== acct) {
      loadProjectState(acct);
    }
    return projectState;
  }

  function isReplaceNotebooksEnabled() {
    const raw = safeGetStorage(STORAGE_KEYS.replaceNotebooks);
    return raw === null || raw === undefined ? true : raw !== '0';
  }

  function setReplaceNotebooksEnabled(enabled) {
    safeSetStorage(STORAGE_KEYS.replaceNotebooks, enabled ? '1' : '0');
    syncNotebooksReplacement();
    mountProjectsSection();
  }

  function loadWebDavConfig() {
    try {
      const raw = safeGetStorage(STORAGE_KEYS.webdav);
      if (!raw) {
        return { enabled: false, url: '', username: '', password: '', path: 'gemini-projects.json', autoSync: true, lastSyncAt: 0 };
      }
      const parsed = JSON.parse(raw);
      return {
        enabled: Boolean(parsed?.enabled),
        url: String(parsed?.url || '').trim(),
        username: String(parsed?.username || '').trim(),
        password: String(parsed?.password || ''),
        path: String(parsed?.path || 'gemini-projects.json').trim() || 'gemini-projects.json',
        autoSync: parsed?.autoSync !== false,
        lastSyncAt: Number(parsed?.lastSyncAt) || 0,
      };
    } catch {
      return { enabled: false, url: '', username: '', password: '', path: 'gemini-projects.json', autoSync: true, lastSyncAt: 0 };
    }
  }

  function saveWebDavConfig(cfg) {
    safeSetStorage(STORAGE_KEYS.webdav, JSON.stringify(cfg));
  }

  function buildWebDavFileUrl(cfg) {
    const base = String(cfg?.url || '').trim().replace(/\/+$/, '');
    const path = String(cfg?.path || 'gemini-projects.json').trim().replace(/^\/+/, '');
    if (!base) return '';
    return `${base}/${path}`;
  }

  function webdavRequest(method, url, headers = {}, data = null) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method,
          url,
          headers,
          data,
          timeout: 15000,
          onload: (res) => resolve({ status: res.status, text: res.responseText || '' }),
          onerror: (err) => reject(new Error(err?.error || 'Network error')),
          ontimeout: () => reject(new Error('Request timed out')),
        });
        return;
      }
      if (typeof fetch === 'function') {
        fetch(url, { method, headers, body: data || undefined })
          .then(async (res) => resolve({ status: res.status, text: await res.text() }))
          .catch(reject);
        return;
      }
      reject(new Error('No HTTP client available'));
    });
  }

  let webdavSyncTimer = null;
  let webdavSyncInFlight = false;

  function scheduleWebDavAutoSync(delayMs = 2500) {
    const cfg = loadWebDavConfig();
    if (!cfg.enabled || !cfg.autoSync || !cfg.url) return;
    if (webdavSyncTimer) clearTimeout(webdavSyncTimer);
    webdavSyncTimer = setTimeout(() => {
      webdavSyncTimer = null;
      syncProjectsWithWebDav({ silent: true });
    }, delayMs);
  }

  async function syncProjectsWithWebDav({ silent = false } = {}) {
    if (webdavSyncInFlight) return { ok: false, message: uiText('Sync already in progress', '同步正在进行中') };
    const cfg = loadWebDavConfig();
    const targetUrl = buildWebDavFileUrl(cfg);
    if (!targetUrl) return { ok: false, message: uiText('WebDAV URL is empty', 'WebDAV 地址为空') };

    webdavSyncInFlight = true;
    try {
      const headers = { Accept: 'application/json' };
      if (cfg.username || cfg.password) {
        headers.Authorization = 'Basic ' + btoa(unescape(encodeURIComponent(`${cfg.username}:${cfg.password}`)));
      }
      let remoteState = null;
      const getRes = await webdavRequest('GET', targetUrl, headers);
      if (getRes.status >= 200 && getRes.status < 300 && getRes.text.trim()) {
        try {
          remoteState = sanitizeProjectState(JSON.parse(getRes.text));
        } catch {
          remoteState = null;
        }
      } else if (getRes.status !== 404) {
        return { ok: false, message: uiText(`GET failed (HTTP ${getRes.status})`, `读取失败（HTTP ${getRes.status}）`) };
      }

      const local = ensureProjectStateLoaded();
      if (remoteState && remoteState.projects.length > 0) {
        const byName = new Map(local.projects.map((p) => [p.name.toLowerCase(), p]));
        for (const p of remoteState.projects) {
          const existing = byName.get(p.name.toLowerCase());
          if (existing) {
            for (const it of p.items) {
              if (!existing.items.some((x) => x.convId === it.convId)) {
                existing.items.push(it);
              }
            }
          } else {
            local.projects.push(p);
            byName.set(p.name.toLowerCase(), p);
          }
        }
      }

      const payload = JSON.stringify(local, null, 2);
      const putRes = await webdavRequest('PUT', targetUrl, { ...headers, 'Content-Type': 'application/json; charset=utf-8' }, payload);
      if (putRes.status < 200 || putRes.status >= 300) {
        return { ok: false, message: uiText(`PUT failed (HTTP ${putRes.status})`, `写入失败（HTTP ${putRes.status}）`) };
      }

      safeSetStorage(STORAGE_KEYS.projectsPrefix + projectStateAccount, payload);
      cfg.lastSyncAt = Date.now();
      saveWebDavConfig(cfg);
      renderProjectsSection(true);
      syncNativeConversationDots(true);
      return { ok: true, message: uiText(`Synced ${local.projects.length} projects`, `已同步 ${local.projects.length} 个项目`) };
    } catch (err) {
      return { ok: false, message: err?.message || uiText('WebDAV sync failed', 'WebDAV 同步失败') };
    } finally {
      webdavSyncInFlight = false;
    }
  }

  function saveProjectState() {
    const state = ensureProjectStateLoaded();
    safeSetStorage(STORAGE_KEYS.projectsPrefix + projectStateAccount, JSON.stringify(state));
    scheduleWebDavAutoSync(2500);
  }

  function findProjectByConversation(convId) {
    const id = normalizeConversationId(convId);
    if (!id) return null;
    const state = ensureProjectStateLoaded();
    return state.projects.find((p) => p.items.some((it) => it.convId === id)) || null;
  }

  function createProject(name, color = PROJECT_COLORS[0], icon = 'folder') {
    const clean = String(name || '').trim().slice(0, 60);
    if (!clean) return null;
    const state = ensureProjectStateLoaded();
    const chosenColor = PROJECT_COLORS.includes(color)
      ? color
      : PROJECT_COLORS[state.projects.length % PROJECT_COLORS.length];
    const chosenIcon = resolveProjectIconKey(icon);
    const proj = {
      id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      color: chosenColor,
      icon: chosenIcon,
      iconId: getAndroidIconIdForKey(chosenIcon),
      collapsed: false,
      items: [],
    };
    state.projects.push(proj);
    state.sectionCollapsed = false;
    saveProjectState();
    renderProjectsSection(true);
    syncNativeConversationDots(true);
    return proj;
  }

  function updateProject(projectId, { name, color, icon } = {}) {
    const state = ensureProjectStateLoaded();
    const proj = state.projects.find((p) => p.id === projectId);
    if (!proj) return false;
    if (typeof name === 'string' && name.trim()) {
      proj.name = name.trim().slice(0, 60);
    }
    if (color && PROJECT_COLORS.includes(color)) {
      proj.color = color;
    }
    if (icon) {
      proj.icon = resolveProjectIconKey(icon);
      proj.iconId = getAndroidIconIdForKey(proj.icon);
    }
    saveProjectState();
    renderProjectsSection(true);
    syncNativeConversationDots(true);
    return true;
  }

  function deleteProject(projectId) {
    const state = ensureProjectStateLoaded();
    const idx = state.projects.findIndex((p) => p.id === projectId);
    if (idx < 0) return false;
    state.projects.splice(idx, 1);
    saveProjectState();
    renderProjectsSection(true);
    syncNativeConversationDots(true);
    return true;
  }

  function assignConversationToProject(projectId, convInfo) {
    const convId = normalizeConversationId(convInfo?.convId || convInfo?.href || '');
    if (!convId) return false;
    const state = ensureProjectStateLoaded();
    const targetProj = state.projects.find((p) => p.id === projectId);
    if (!targetProj) return false;

    const cleanTitle =
      String(convInfo?.title || '').trim().slice(0, 120) ||
      uiText(`Chat ${convId.slice(0, 6)}`, `对话 ${convId.slice(0, 6)}`);

    // Move semantics: keep each conversation in at most one project
    for (const p of state.projects) {
      p.items = p.items.filter((it) => it.convId !== convId);
    }
    targetProj.items.unshift({
      convId,
      href: buildConversationHref(convId),
      title: cleanTitle,
      addedAt: Date.now(),
    });
    targetProj.collapsed = false;
    state.sectionCollapsed = false;
    saveProjectState();
    renderProjectsSection(true);
    syncNativeConversationDots(true);
    return true;
  }

  function removeConversationFromProjects(convId) {
    const id = normalizeConversationId(convId);
    if (!id) return false;
    const state = ensureProjectStateLoaded();
    let changed = false;
    for (const p of state.projects) {
      const before = p.items.length;
      p.items = p.items.filter((it) => it.convId !== id);
      if (p.items.length !== before) changed = true;
    }
    if (changed) {
      saveProjectState();
      renderProjectsSection(true);
      syncNativeConversationDots(true);
    }
    return changed;
  }

  function exportProjectsJson() {
    const state = ensureProjectStateLoaded();
    const json = JSON.stringify(state, null, 2);
    const filename = `gemini-projects-u${projectStateAccount || '0'}.json`;
    if (typeof Blob === 'function' && typeof URL?.createObjectURL === 'function') {
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: filename, style: 'display:none' });
      (document.body || document.documentElement).appendChild(a);
      a.click?.();
      a.remove?.();
      setTimeout(() => URL.revokeObjectURL?.(url), 1500);
    }
    return json;
  }

  function importProjectsJson(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return false;
    }
    const incoming = sanitizeProjectState(parsed);
    const state = ensureProjectStateLoaded();
    const byName = new Map(state.projects.map((p) => [p.name.toLowerCase(), p]));
    for (const p of incoming.projects) {
      const existing = byName.get(p.name.toLowerCase());
      if (existing) {
        for (const it of p.items) {
          if (!existing.items.some((x) => x.convId === it.convId)) {
            existing.items.push(it);
          }
        }
      } else {
        state.projects.push(p);
        byName.set(p.name.toLowerCase(), p);
      }
    }
    saveProjectState();
    renderProjectsSection(true);
    syncNativeConversationDots(true);
    return true;
  }

  function triggerImportProjectsFile() {
    const input = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none' });
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          importProjectsJson(reader.result);
        }
      };
      reader.readAsText(file);
      input.remove?.();
    });
    (document.body || document.documentElement).appendChild(input);
    input.click?.();
  }

  function hasGoogleSymbolFont() {
    try {
      if (typeof document.fonts?.check === 'function') {
        if (
          document.fonts.check('16px "Luminous Symbols"') ||
          document.fonts.check('16px "Google Symbols"') ||
          document.fonts.check('16px "Material Symbols Outlined"') ||
          document.fonts.check('16px "Material Symbols Rounded"')
        ) {
          return true;
        }
      }
      return Boolean(document.querySelector?.('sidenav-island-host, .google-symbols, .luminous-symbols, mat-icon'));
    } catch {
      return false;
    }
  }

  function makeLumiGlyph(ligature, size = 18, color = '') {
    const styleParts = [`font-size:${size}px`, `width:${size}px`, `height:${size}px`];
    if (color && color !== 'currentColor') styleParts.push(`color:${color}`);
    return h('span', {
      className: 'gxu-lumi-sym',
      'aria-hidden': 'true',
      style: styleParts.join(';'),
      textContent: ligature,
    });
  }

  function makeProjectIconSvg(iconKey, color, size = 18) {
    const def = PROJECT_ICON_MAP.get(resolveProjectIconKey(iconKey)) || PROJECT_ICONS[0];
    if (def.sym && hasGoogleSymbolFont()) {
      return makeLumiGlyph(def.sym, size, color);
    }
    return svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: String(size),
        height: String(size),
        fill: 'none',
        stroke: color || 'currentColor',
        'stroke-width': '1.8',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      def.paths.map((d) => svg('path', { d }))
    );
  }

  function makeFolderSvg(color, iconKey = 'folder') {
    return makeProjectIconSvg(iconKey, color, 18);
  }

  // Matches Gemini Web's exact native New Chat icon ("gemini_chat" in Luminous Symbols, or fallback SVG)
  function makeNewChatSvg(size = 16) {
    if (hasGoogleSymbolFont()) {
      return makeLumiGlyph('gemini_chat', size, 'currentColor');
    }
    return svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: String(size),
        height: String(size),
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.9',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      [
        svg('path', { d: 'M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6' }),
        svg('path', { d: 'M18.5 3.5a2.1 2.1 0 0 1 3 3L12 16l-4 1 1-4z' }),
      ]
    );
  }

  let pendingNewChatProject = null;
  const PENDING_NEW_CHAT_KEY = 'gxu_ut_pending_new_chat_proj_v1';

  function loadPendingNewChatProject() {
    if (pendingNewChatProject) {
      if (Date.now() - pendingNewChatProject.at < 10 * 60 * 1000) return pendingNewChatProject;
      pendingNewChatProject = null;
    }
    try {
      const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(PENDING_NEW_CHAT_KEY) : null;
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.projectId && Date.now() - Number(parsed.at || 0) < 10 * 60 * 1000) {
        pendingNewChatProject = parsed;
        return parsed;
      }
      sessionStorage?.removeItem?.(PENDING_NEW_CHAT_KEY);
    } catch {
      // ignore
    }
    return null;
  }

  function setPendingNewChatProject(projectId) {
    const cur = getCurrentConversationInfo();
    const payload = projectId
      ? { projectId, fromConvId: cur?.convId || '', at: Date.now() }
      : null;
    pendingNewChatProject = payload;
    try {
      if (payload) sessionStorage?.setItem?.(PENDING_NEW_CHAT_KEY, JSON.stringify(payload));
      else sessionStorage?.removeItem?.(PENDING_NEW_CHAT_KEY);
    } catch {
      // ignore
    }
  }

  function startNewChatInProject(projectId) {
    setPendingNewChatProject(projectId);
    const nativeNewChat =
      document.querySelector?.(
        'aside[data-test-id="side-nav"] a[href$="/app"], sidenav-island-host a[href$="/app"], bard-sidenav a[href$="/app"], [data-test-id="new-chat-button"], a[aria-label*="New chat" i], button[aria-label*="New chat" i], a[aria-label*="新对话"], button[aria-label*="新对话"]'
      ) || null;
    if (nativeNewChat && typeof nativeNewChat.click === 'function') {
      nativeNewChat.click();
    } else {
      const targetUrl = new URL(`${getAccountPrefix(getAccountIndex())}/app`, ORIGIN).toString();
      if (typeof location.assign === 'function') location.assign(targetUrl);
    }
    renderProjectsSection(true);
  }

  function maybeAssignPendingNewChat(currentConv) {
    const pending = loadPendingNewChatProject();
    if (!pending || !currentConv?.convId) return false;
    if (pending.fromConvId && currentConv.convId === pending.fromConvId) return false;
    const state = ensureProjectStateLoaded();
    if (!state.projects.some((p) => p.id === pending.projectId)) {
      setPendingNewChatProject(null);
      return false;
    }
    setPendingNewChatProject(null);
    return assignConversationToProject(pending.projectId, currentConv);
  }

  function makeChevronSvg() {
    return svg(
      'svg',
      {
        class: 'gxu-proj-chevron',
        viewBox: '0 0 24 24',
        width: '13',
        height: '13',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      [svg('polyline', { points: '6 9 12 15 18 9' })]
    );
  }

  function makePlusSvg(size = 14) {
    return svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: String(size),
        height: String(size),
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      [svg('line', { x1: '12', y1: '5', x2: '12', y2: '19' }), svg('line', { x1: '5', y1: '12', x2: '19', y2: '12' })]
    );
  }

  function makeDotsSvg() {
    return svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: '14',
        height: '14',
        fill: 'currentColor',
      },
      [
        svg('circle', { cx: '12', cy: '5', r: '1.7' }),
        svg('circle', { cx: '12', cy: '12', r: '1.7' }),
        svg('circle', { cx: '12', cy: '19', r: '1.7' }),
      ]
    );
  }

  function makeCloseSvg() {
    return svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: '12',
        height: '12',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      [svg('line', { x1: '18', y1: '6', x2: '6', y2: '18' }), svg('line', { x1: '6', y1: '6', x2: '18', y2: '18' })]
    );
  }

  function findNativeConversationLink(convId) {
    const id = normalizeConversationId(convId);
    if (!id) return null;
    const links = Array.from(
      document.querySelectorAll?.(
        'aside[data-test-id="side-nav"] a[href*="/app/"], sidenav-island-host a[href*="/app/"], bard-sidenav a[href*="/app/"], side-navigation-v2 a[href*="/app/"], conversations-list a[href*="/app/"]'
      ) || []
    );
    return (
      links.find((a) => {
        if (projectsSectionEl?.contains?.(a)) return false;
        const href = a.getAttribute?.('href') || '';
        return normalizeConversationId(href) === id;
      }) || null
    );
  }

  function navigateToConversation(convId) {
    const nativeLink = findNativeConversationLink(convId);
    if (nativeLink && typeof nativeLink.click === 'function') {
      nativeLink.click();
      return true;
    }
    const targetUrl = new URL(buildConversationHref(convId), ORIGIN).toString();
    if (typeof location.assign === 'function') {
      location.assign(targetUrl);
    }
    return false;
  }

  let projectSubmenuCloseTimer = null;
  let projectSubmenuHostMenu = null;

  function cancelProjectSubmenuClose() {
    if (projectSubmenuCloseTimer) {
      clearTimeout(projectSubmenuCloseTimer);
      projectSubmenuCloseTimer = null;
    }
  }

  function scheduleProjectSubmenuClose(delayMs = 180) {
    cancelProjectSubmenuClose();
    projectSubmenuCloseTimer = setTimeout(() => {
      projectSubmenuCloseTimer = null;
      if (projectPickerEl?.getAttribute('data-submenu') === 'true') {
        projectPickerEl.setAttribute('data-open', 'false');
        projectPickerEl.removeAttribute('data-submenu');
        projectSubmenuHostMenu = null;
      }
    }, delayMs);
  }

  function closeProjectPopups() {
    cancelProjectSubmenuClose();
    projectSubmenuHostMenu = null;
    if (projectPickerEl) {
      projectPickerEl.setAttribute('data-open', 'false');
      projectPickerEl.removeAttribute('data-submenu');
    }
    if (projectActionsMenuEl) projectActionsMenuEl.setAttribute('data-open', 'false');
  }

  function positionFloatingMenu(menuEl, anchorRect, placement = 'below') {
    if (!menuEl) return;
    const w = menuEl.offsetWidth || 224;
    const hPx = menuEl.offsetHeight || 180;
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;

    if (placement === 'submenu' && anchorRect) {
      const rightCandidate = anchorRect.right + 4;
      const leftCandidate = anchorRect.left - w - 4;
      const left = rightCandidate + w <= vw - 12
        ? Math.round(rightCandidate)
        : Math.max(12, Math.round(leftCandidate >= 12 ? leftCandidate : vw - w - 12));
      const top = Math.max(12, Math.min(vh - hPx - 12, Math.round(anchorRect.top - 6)));
      menuEl.style.left = `${left}px`;
      menuEl.style.top = `${top}px`;
      return;
    }

    const left = Math.round(
      Math.max(12, Math.min(anchorRect ? anchorRect.left : 220, vw - w - 12))
    );
    let top = Math.round(anchorRect ? anchorRect.bottom + 6 : 160);
    if (top + hPx > vh - 12) {
      top = Math.max(12, Math.round((anchorRect ? anchorRect.top : 200) - hPx - 6));
    }
    menuEl.style.left = `${left}px`;
    menuEl.style.top = `${top}px`;
  }

  function ensureProjectFloatingDOM() {
    if (!projectPickerEl) {
      projectPickerEl = h('div', {
        className: 'gxu-floating-menu',
        id: 'gxu-project-picker',
        'data-open': 'false',
      });
      projectPickerEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      projectPickerEl.addEventListener('click', (e) => e.stopPropagation());
      projectPickerEl.addEventListener('mouseenter', () => cancelProjectSubmenuClose());
      projectPickerEl.addEventListener('mouseleave', () => {
        if (projectPickerEl.getAttribute('data-submenu') === 'true') {
          scheduleProjectSubmenuClose(180);
        }
      });
    }
    if (!projectActionsMenuEl) {
      projectActionsMenuEl = h('div', {
        className: 'gxu-floating-menu',
        id: 'gxu-project-actions-menu',
        'data-open': 'false',
      });
      projectActionsMenuEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      projectActionsMenuEl.addEventListener('click', (e) => e.stopPropagation());
    }
    if (!projectModalBackdropEl) {
      projectModalBackdropEl = h('div', {
        className: 'gxu-modal-backdrop',
        id: 'gxu-project-modal',
        'data-open': 'false',
      });
      projectModalBackdropEl.addEventListener('pointerdown', (e) => {
        if (e.target === projectModalBackdropEl) {
          projectModalBackdropEl.setAttribute('data-open', 'false');
        }
      });
    }
    if (document.body) {
      if (projectPickerEl.parentElement !== document.body) document.body.appendChild(projectPickerEl);
      if (projectActionsMenuEl.parentElement !== document.body) document.body.appendChild(projectActionsMenuEl);
      if (projectModalBackdropEl.parentElement !== document.body) document.body.appendChild(projectModalBackdropEl);
    }
  }

  function openProjectModal({ mode = 'create', project = null, assignConv = null } = {}) {
    ensureProjectFloatingDOM();
    closeProjectPopups();
    clearChildren(projectModalBackdropEl);

    let selectedColor = project?.color || PROJECT_COLORS[ensureProjectStateLoaded().projects.length % PROJECT_COLORS.length];
    let selectedIcon = resolveProjectIconKey(project?.icon, project?.iconId);
    const titleText = mode === 'rename' ? uiText('Edit project', '编辑项目') : uiText('New project', '新建项目');

    const input = h('input', {
      type: 'text',
      className: 'gxu-modal-input',
      placeholder: uiText('Project name (e.g. Conduit, VPS, Research)', '项目名称（例如：资料整理）'),
      maxlength: '60',
    });
    input.value = project?.name || '';

    const iconSwatches = [];
    const renderIconSwatches = () => {
      for (const entry of iconSwatches) {
        clearChildren(entry.btn);
        entry.btn.appendChild(makeProjectIconSvg(entry.key, selectedColor, 17));
        entry.btn.setAttribute('data-selected', entry.key === selectedIcon ? 'true' : 'false');
      }
    };

    for (const ic of PROJECT_ICONS) {
      const btn = h('button', {
        type: 'button',
        className: 'gxu-icon-swatch',
        'data-icon': ic.key,
        'data-selected': ic.key === selectedIcon ? 'true' : 'false',
        title: ic.label,
        'aria-label': ic.label,
      }, [makeProjectIconSvg(ic.key, selectedColor, 17)]);
      btn.addEventListener('click', () => {
        selectedIcon = ic.key;
        renderIconSwatches();
      });
      iconSwatches.push({ key: ic.key, btn });
    }

    const swatches = PROJECT_COLORS.map((c) => {
      const btn = h('button', {
        type: 'button',
        className: 'gxu-color-swatch',
        'data-color': c,
        'data-selected': c === selectedColor ? 'true' : 'false',
        'aria-label': uiText(`Color ${c}`, `颜色 ${c}`),
        style: `background:${c}`,
      });
      btn.addEventListener('click', () => {
        selectedColor = c;
        swatches.forEach((s) => s.setAttribute('data-selected', s === btn ? 'true' : 'false'));
        renderIconSwatches();
      });
      return btn;
    });

    const closeModal = () => {
      projectModalBackdropEl.setAttribute('data-open', 'false');
    };

    const submit = () => {
      const val = (input.value || '').trim();
      if (!val) {
        input.focus?.();
        return;
      }
      if (mode === 'rename' && project) {
        updateProject(project.id, { name: val, color: selectedColor, icon: selectedIcon });
      } else {
        const created = createProject(val, selectedColor, selectedIcon);
        if (created && assignConv) {
          assignConversationToProject(created.id, assignConv);
        }
      }
      closeModal();
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
      }
    });

    const cancelBtn = h('button', { type: 'button', className: 'gxu-modal-btn', textContent: uiText('Cancel', '取消') });
    cancelBtn.addEventListener('click', closeModal);

    const saveBtn = h('button', {
      type: 'button',
      className: 'gxu-modal-btn',
      'data-primary': 'true',
      textContent: mode === 'rename' ? uiText('Save', '保存') : uiText('Create', '创建'),
    });
    saveBtn.addEventListener('click', submit);

    const card = h('div', { className: 'gxu-modal-card', role: 'dialog', 'aria-modal': 'true' }, [
      h('div', { className: 'gxu-modal-title', textContent: titleText }),
      input,
      h('div', { className: 'gxu-modal-colors' }, swatches),
      h('div', { className: 'gxu-modal-icons' }, iconSwatches.map((x) => x.btn)),
      h('div', { className: 'gxu-modal-actions' }, [cancelBtn, saveBtn]),
    ]);
    card.addEventListener('pointerdown', (e) => e.stopPropagation());
    card.addEventListener('click', (e) => e.stopPropagation());

    projectModalBackdropEl.appendChild(card);
    projectModalBackdropEl.setAttribute('data-open', 'true');
    setTimeout(() => {
      input.focus?.();
      input.select?.();
    }, 20);
  }

  function openProjectPickerForConversation(convInfo, anchorRect, { submenu = false, hostMenu = null } = {}) {
    if (!convInfo?.convId) return;
    ensureProjectFloatingDOM();
    cancelProjectSubmenuClose();
    if (!submenu) closeProjectPopups();
    else if (projectActionsMenuEl) projectActionsMenuEl.setAttribute('data-open', 'false');

    projectSubmenuHostMenu = submenu ? hostMenu : null;
    clearChildren(projectPickerEl);

    const state = ensureProjectStateLoaded();
    const currentProj = findProjectByConversation(convInfo.convId);

    const finishSelection = () => {
      closeProjectPopups();
      if (submenu) closeActiveMenuOverlay();
    };

    if (!submenu) {
      projectPickerEl.appendChild(
        h('div', { className: 'gxu-fm-head', textContent: uiText(`Move "${convInfo.title}"`, `移动「${convInfo.title}」`) })
      );
    }

    if (state.projects.length === 0) {
      projectPickerEl.appendChild(
        h('div', { className: 'gxu-proj-empty', textContent: uiText('No projects yet', '还没有项目') })
      );
    } else {
      for (const proj of state.projects) {
        const isMember = currentProj?.id === proj.id;
        const itemBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
          makeProjectIconSvg(proj.icon, proj.color, 16),
          h('span', { className: 'gxu-fm-label', textContent: proj.name }),
          isMember ? h('span', { className: 'gxu-fm-check', textContent: '✓' }) : null,
        ]);
        itemBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (isMember) {
            removeConversationFromProjects(convInfo.convId);
          } else {
            assignConversationToProject(proj.id, convInfo);
          }
          finishSelection();
        });
        projectPickerEl.appendChild(itemBtn);
      }
    }

    if (currentProj) {
      projectPickerEl.appendChild(h('div', { className: 'gxu-fm-sep' }));
      const removeBtn = h('button', { type: 'button', className: 'gxu-fm-item', 'data-danger': 'true' }, [
        makeCloseSvg(),
        h('span', { className: 'gxu-fm-label', textContent: uiText(`Remove from ${currentProj.name}`, `从「${currentProj.name}」移除`) }),
      ]);
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeConversationFromProjects(convInfo.convId);
        finishSelection();
      });
      projectPickerEl.appendChild(removeBtn);
    }

    projectPickerEl.appendChild(h('div', { className: 'gxu-fm-sep' }));
    const newBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      makePlusSvg(14),
      h('span', { className: 'gxu-fm-label', textContent: uiText('New project & add…', '新建项目并添加…') }),
    ]);
    newBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (submenu) closeActiveMenuOverlay();
      openProjectModal({ mode: 'create', assignConv: convInfo });
    });
    projectPickerEl.appendChild(newBtn);

    if (submenu) projectPickerEl.setAttribute('data-submenu', 'true');
    else projectPickerEl.removeAttribute('data-submenu');
    projectPickerEl.setAttribute('data-open', 'true');
    positionFloatingMenu(projectPickerEl, anchorRect, submenu ? 'submenu' : 'below');
  }

  function openProjectFolderMenu(proj, anchorRect) {
    ensureProjectFloatingDOM();
    closeProjectPopups();
    clearChildren(projectActionsMenuEl);

    const newChatMenuBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      makeNewChatSvg(14),
      h('span', { className: 'gxu-fm-label', textContent: uiText('New chat in project', '在此项目中新建对话') }),
    ]);
    newChatMenuBtn.addEventListener('click', () => {
      closeProjectPopups();
      startNewChatInProject(proj.id);
    });
    projectActionsMenuEl.appendChild(newChatMenuBtn);
    projectActionsMenuEl.appendChild(h('div', { className: 'gxu-fm-sep' }));

    const currentConv = getCurrentConversationInfo();
    if (currentConv) {
      const alreadyIn = proj.items.some((it) => it.convId === currentConv.convId);
      const addCurBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
        makePlusSvg(14),
        h('span', {
          className: 'gxu-fm-label',
          textContent: alreadyIn ? uiText('Remove current chat', '移除当前对话') : uiText('Add current chat', '添加当前对话'),
        }),
      ]);
      addCurBtn.addEventListener('click', () => {
        if (alreadyIn) removeConversationFromProjects(currentConv.convId);
        else assignConversationToProject(proj.id, currentConv);
        closeProjectPopups();
      });
      projectActionsMenuEl.appendChild(addCurBtn);
      projectActionsMenuEl.appendChild(h('div', { className: 'gxu-fm-sep' }));
    }

    const renameBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      h('span', { className: 'gxu-fm-label', textContent: uiText('Edit name, icon & color', '编辑名称、图标和颜色') }),
    ]);
    renameBtn.addEventListener('click', () => {
      openProjectModal({ mode: 'rename', project: proj });
    });
    projectActionsMenuEl.appendChild(renameBtn);

    const deleteBtn = h('button', { type: 'button', className: 'gxu-fm-item', 'data-danger': 'true' }, [
      h('span', { className: 'gxu-fm-label', textContent: uiText('Delete project', '删除项目') }),
    ]);
    deleteBtn.addEventListener('click', () => {
      deleteProject(proj.id);
      closeProjectPopups();
    });
    projectActionsMenuEl.appendChild(deleteBtn);

    projectActionsMenuEl.setAttribute('data-open', 'true');
    positionFloatingMenu(projectActionsMenuEl, anchorRect);
  }

  function openWebDavModal() {
    ensureProjectFloatingDOM();
    closeProjectPopups();
    clearChildren(projectModalBackdropEl);

    const cfg = loadWebDavConfig();
    const urlInput = h('input', {
      type: 'url',
      className: 'gxu-modal-input',
      placeholder: 'https://dav.example.com/dav',
      value: cfg.url,
    });
    const userInput = h('input', {
      type: 'text',
      className: 'gxu-modal-input',
      placeholder: uiText('Username', '用户名'),
      value: cfg.username,
    });
    const passInput = h('input', {
      type: 'password',
      className: 'gxu-modal-input',
      placeholder: uiText('Password / App password', '密码 / 应用专用密码'),
      value: cfg.password,
    });
    const pathInput = h('input', {
      type: 'text',
      className: 'gxu-modal-input',
      placeholder: 'gemini-projects.json',
      value: cfg.path || 'gemini-projects.json',
    });
    const autoCheckbox = h('input', { type: 'checkbox' });
    autoCheckbox.checked = cfg.autoSync !== false;

    const statusEl = h('div', {
      className: 'gxu-webdav-status',
      textContent: cfg.lastSyncAt ? uiText(`Last synced: ${new Date(cfg.lastSyncAt).toLocaleTimeString()}`, `上次同步：${new Date(cfg.lastSyncAt).toLocaleTimeString()}`) : uiText('Shares gemini-projects.json with Android Gemini Companion.', '与 Android 版 Gemini Companion 共用 gemini-projects.json。'),
    });

    const closeModal = () => projectModalBackdropEl.setAttribute('data-open', 'false');
    const persistCfg = () => {
      const next = {
        enabled: Boolean(urlInput.value.trim()),
        url: urlInput.value.trim(),
        username: userInput.value.trim(),
        password: passInput.value,
        path: pathInput.value.trim() || 'gemini-projects.json',
        autoSync: Boolean(autoCheckbox.checked),
        lastSyncAt: cfg.lastSyncAt || 0,
      };
      saveWebDavConfig(next);
      return next;
    };

    const cancelBtn = h('button', { type: 'button', className: 'gxu-modal-btn', textContent: uiText('Close', '关闭') });
    cancelBtn.addEventListener('click', closeModal);

    const syncBtn = h('button', { type: 'button', className: 'gxu-modal-btn', 'data-primary': 'true', textContent: uiText('Save & Sync', '保存并同步') });
    syncBtn.addEventListener('click', async () => {
      const next = persistCfg();
      if (!next.url) {
        setLocalizedTextValue(statusEl, uiText('WebDAV disabled (URL cleared).', 'WebDAV 已停用（网址已清空）。'));
        statusEl.removeAttribute('data-error');
        return;
      }
      setLocalizedTextValue(statusEl, uiText('Syncing with WebDAV…', '正在与 WebDAV 同步…'));
      statusEl.removeAttribute('data-error');
      const res = await syncProjectsWithWebDav({ silent: false });
      setLocalizedTextValue(statusEl, res.message);
      if (!res.ok) statusEl.setAttribute('data-error', 'true');
    });

    const card = h('div', { className: 'gxu-modal-card', role: 'dialog', 'aria-modal': 'true' }, [
      h('div', { className: 'gxu-modal-title', textContent: uiText('WebDAV Sync (Desktop ↔ Android)', 'WebDAV 同步（桌面端 ↔ Android）') }),
      h('div', { className: 'gxu-webdav-field' }, [h('span', { className: 'gxu-webdav-label', textContent: uiText('Server URL', '服务器地址') }), urlInput]),
      h('div', { className: 'gxu-webdav-field' }, [h('span', { className: 'gxu-webdav-label', textContent: uiText('Username', '用户名') }), userInput]),
      h('div', { className: 'gxu-webdav-field' }, [h('span', { className: 'gxu-webdav-label', textContent: uiText('Password', '密码') }), passInput]),
      h('div', { className: 'gxu-webdav-field' }, [h('span', { className: 'gxu-webdav-label', textContent: uiText('Remote JSON Path', '远程 JSON 路径') }), pathInput]),
      h('label', { className: 'gxu-webdav-check' }, [autoCheckbox, h('span', { textContent: uiText('Auto-sync on startup & changes', '启动及内容变更时自动同步') })]),
      statusEl,
      h('div', { className: 'gxu-modal-actions' }, [cancelBtn, syncBtn]),
    ]);
    card.addEventListener('pointerdown', (e) => e.stopPropagation());
    card.addEventListener('click', (e) => e.stopPropagation());

    projectModalBackdropEl.appendChild(card);
    projectModalBackdropEl.setAttribute('data-open', 'true');
  }

  function openProjectsHeaderMenu(anchorRect) {
    ensureProjectFloatingDOM();
    closeProjectPopups();
    clearChildren(projectActionsMenuEl);

    const replaceOn = isReplaceNotebooksEnabled();
    const replaceBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      h('span', { className: 'gxu-fm-label', textContent: uiText('Replace Notebooks', '替换笔记本') }),
      replaceOn ? h('span', { className: 'gxu-fm-check', textContent: '✓' }) : null,
    ]);
    replaceBtn.addEventListener('click', () => {
      setReplaceNotebooksEnabled(!replaceOn);
      closeProjectPopups();
    });

    const webdavCfg = loadWebDavConfig();
    const webdavBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      h('span', { className: 'gxu-fm-label', textContent: uiText('WebDAV Sync…', 'WebDAV 同步…') }),
    ]);
    webdavBtn.addEventListener('click', () => {
      openWebDavModal();
    });

    projectActionsMenuEl.appendChild(replaceBtn);
    projectActionsMenuEl.appendChild(webdavBtn);
    if (webdavCfg.enabled && webdavCfg.url) {
      const syncNowBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
        h('span', { className: 'gxu-fm-label', textContent: uiText('Sync WebDAV now', '立即同步 WebDAV') }),
      ]);
      syncNowBtn.addEventListener('click', () => {
        closeProjectPopups();
        syncProjectsWithWebDav({ silent: false });
      });
      projectActionsMenuEl.appendChild(syncNowBtn);
    }
    projectActionsMenuEl.appendChild(h('div', { className: 'gxu-fm-sep' }));

    const exportBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      h('span', { className: 'gxu-fm-label', textContent: uiText('Export projects (JSON)', '导出项目（JSON）') }),
    ]);
    exportBtn.addEventListener('click', () => {
      exportProjectsJson();
      closeProjectPopups();
    });

    const importBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      h('span', { className: 'gxu-fm-label', textContent: uiText('Import projects (JSON)', '导入项目（JSON）') }),
    ]);
    importBtn.addEventListener('click', () => {
      closeProjectPopups();
      triggerImportProjectsFile();
    });

    projectActionsMenuEl.appendChild(exportBtn);
    projectActionsMenuEl.appendChild(importBtn);
    projectActionsMenuEl.setAttribute('data-open', 'true');
    positionFloatingMenu(projectActionsMenuEl, anchorRect);
  }

  function createProjectsSectionDOM() {
    if (projectsSectionEl) return;

    projectsChevronEl = makeChevronSvg();
    const titleBtn = h(
      'button',
      {
        type: 'button',
        className: 'gxu-proj-title-btn',
        title: uiText('Toggle Projects section', '展开或收起项目'),
      },
      [h('span', { textContent: uiText('Projects', '项目') }), projectsChevronEl]
    );
    titleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const state = ensureProjectStateLoaded();
      state.sectionCollapsed = !state.sectionCollapsed;
      saveProjectState();
      renderProjectsSection(true);
    });

    const folderPlusIcon = svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: '14',
        height: '14',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.9',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      [
        svg('path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }),
        svg('line', { x1: '12', y1: '11', x2: '12', y2: '15' }),
        svg('line', { x1: '10', y1: '13', x2: '14', y2: '13' }),
      ]
    );
    projectsAddCurrentBtn = h(
      'button',
      {
        type: 'button',
        className: 'gxu-proj-icon-btn',
        id: 'gxu-proj-add-current-btn',
        title: uiText('Add current conversation to a Project', '将当前对话添加到项目'),
        'data-hidden': 'true',
      },
      [folderPlusIcon]
    );
    projectsAddCurrentBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const current = getCurrentConversationInfo();
      if (current) {
        openProjectPickerForConversation(current, projectsAddCurrentBtn.getBoundingClientRect?.());
      }
    });

    const newProjHeaderBtn = h(
      'button',
      {
        type: 'button',
        className: 'gxu-proj-icon-btn',
        id: 'gxu-proj-new-btn',
        title: uiText('New project', '新建项目'),
      },
      [makePlusSvg(14)]
    );
    newProjHeaderBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openProjectModal({ mode: 'create' });
    });

    const menuHeaderBtn = h(
      'button',
      {
        type: 'button',
        className: 'gxu-proj-icon-btn',
        id: 'gxu-proj-backup-btn',
        title: uiText('Export / Import projects', '导出或导入项目'),
      },
      [makeDotsSvg()]
    );
    menuHeaderBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openProjectsHeaderMenu(menuHeaderBtn.getBoundingClientRect?.());
    });

    projectsListEl = h('div', { className: 'gxu-proj-list', id: 'gxu-proj-list' });

    projectsSectionEl = h(
      'section',
      {
        className: 'gxu-projects-section',
        id: 'gxu-projects-section',
        'aria-label': uiText('Projects', '项目'),
      },
      [
        h('div', { className: 'gxu-proj-header' }, [
          titleBtn,
          h('div', { className: 'gxu-proj-header-actions' }, [
            projectsAddCurrentBtn,
            newProjHeaderBtn,
            menuHeaderBtn,
          ]),
        ]),
        projectsListEl,
      ]
    );

    ensureProjectFloatingDOM();
  }

  function findProjectsMountAnchor() {
    // 1. React / Base-UI Island (`aside[data-test-id="side-nav"]` OR `sidenav-island-host` inside `<bard-sidenav>`)
    const reactSideNav = document.querySelector?.(
      'aside[data-test-id="side-nav"], sidenav-island-host, .sidenav-island-root'
    );
    if (reactSideNav) {
      const navRect = reactSideNav.getBoundingClientRect?.();
      const collapsed = Boolean(navRect && navRect.width > 0 && navRect.width < 170);

      const nbSec = findNotebooksSectionElement();
      const firstConv = reactSideNav.querySelector?.('[data-test-id="conversation"], section a[href*="/app/"]');
      const convSection = firstConv?.closest?.('section');
      const anchorSec = (isReplaceNotebooksEnabled() && nbSec) ? nbSec : (convSection || nbSec);

      if (anchorSec && anchorSec.parentElement) {
        // Walk up single-child wrapper divs until we reach a multi-child container (stopping before <nav> or sideNav root)
        let target = anchorSec;
        for (let depth = 0; depth < 4; depth++) {
          const p = target.parentElement;
          if (!p || p === reactSideNav || p.tagName?.toLowerCase() === 'nav') break;
          if (p.children && p.children.length === 1 && p.parentElement && p.parentElement.tagName?.toLowerCase() !== 'nav') {
            target = p;
          } else {
            break;
          }
        }
        if (target.parentElement) {
          return { parent: target.parentElement, before: target, collapsed };
        }
      }

      const sections = Array.from(reactSideNav.querySelectorAll?.('section') || []).filter(
        (s) => s !== projectsSectionEl && !projectsSectionEl?.contains?.(s)
      );
      const lastSection = sections[sections.length - 1];
      if (lastSection && lastSection.parentElement) {
        let target = lastSection;
        for (let depth = 0; depth < 4; depth++) {
          const p = target.parentElement;
          if (!p || p === reactSideNav || p.tagName?.toLowerCase() === 'nav') break;
          if (p.children && p.children.length === 1 && p.parentElement && p.parentElement.tagName?.toLowerCase() !== 'nav') {
            target = p;
          } else {
            break;
          }
        }
        if (target.parentElement) {
          return { parent: target.parentElement, before: target, collapsed };
        }
      }
    }

    // 2. Angular: insert right before <conversations-list> inside .chat-history-list (or fallback to sidenav scroll container)
    const angularConvList = document.querySelector?.(
      'conversations-list, [data-test-id="all-conversations"]'
    );
    if (angularConvList && angularConvList.parentElement) {
      const gear = findSettingsGearButton();
      const gearRect = gear?.getBoundingClientRect?.();
      const collapsed = Boolean(gearRect && gearRect.right < 165);
      return { parent: angularConvList.parentElement, before: angularConvList, collapsed };
    }

    const angularFallbackContainer = document.querySelector?.(
      '.chat-history-list, side-navigation-v2 .overflow-container, bard-sidenav .overflow-container'
    );
    if (angularFallbackContainer) {
      const gear = findSettingsGearButton();
      const gearRect = gear?.getBoundingClientRect?.();
      const collapsed = Boolean(gearRect && gearRect.right < 165);
      return { parent: angularFallbackContainer, before: angularFallbackContainer.firstChild || null, collapsed };
    }

    return null;
  }

  function syncProjectTitlesFromDom() {
    const state = ensureProjectStateLoaded();
    if (state.projects.length === 0) return false;
    let changed = false;

    const currentConv = getCurrentConversationInfo();
    for (const proj of state.projects) {
      for (const item of proj.items) {
        if (currentConv && currentConv.convId === item.convId && currentConv.title && currentConv.title !== item.title) {
          if (!/^Gemini Conversation$/i.test(currentConv.title)) {
            item.title = currentConv.title;
            changed = true;
          }
          continue;
        }
        const link = findNativeConversationLink(item.convId);
        if (link) {
          const liveTitle = stripMaterialIconLigatures(link.innerText || link.textContent || '');
          if (liveTitle && liveTitle !== item.title) {
            item.title = liveTitle.slice(0, 120);
            changed = true;
          }
        }
      }
    }
    if (changed) saveProjectState();
    return changed;
  }

  function renderProjectsSection(force = false) {
    createProjectsSectionDOM();
    const state = ensureProjectStateLoaded();
    const currentConv = getCurrentConversationInfo();
    if (currentConv) maybeAssignPendingNewChat(currentConv);
    const activeConvId = currentConv?.convId || '';
    const pendingProj = !activeConvId ? loadPendingNewChatProject() : null;
    const activeProj = activeConvId
      ? findProjectByConversation(activeConvId)
      : pendingProj
        ? state.projects.find((p) => p.id === pendingProj.projectId) || null
        : null;

    if (projectsAddCurrentBtn) {
      setAttrIfChanged(projectsAddCurrentBtn, 'data-hidden', activeConvId ? 'false' : 'true');
      setAttrIfChanged(projectsAddCurrentBtn, 'data-active', activeProj ? 'true' : 'false');
      setAttrIfChanged(
        projectsAddCurrentBtn,
        'title',
        activeProj ? uiText(`In project: ${activeProj.name} (click to move/remove)`, `所在项目：${activeProj.name}（点击移动或移除）`) : uiText('Add current conversation to a Project', '将当前对话添加到项目')
      );
    }

    const renderSig = JSON.stringify({
      acct: projectStateAccount,
      activeConvId,
      sectionCollapsed: state.sectionCollapsed,
      projects: state.projects.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        icon: p.icon || 'folder',
        collapsed: p.collapsed,
        items: p.items.map((it) => `${it.convId}:${it.title}`),
      })),
    });
    if (!force && renderSig === lastProjectsRenderSig) return;
    lastProjectsRenderSig = renderSig;

    setAttrIfChanged(projectsChevronEl, 'data-collapsed', state.sectionCollapsed ? 'true' : 'false');
    setAttrIfChanged(projectsListEl, 'data-hidden', state.sectionCollapsed ? 'true' : 'false');

    clearChildren(projectsListEl);

    if (state.projects.length === 0) {
      const newRow = h('button', { type: 'button', className: 'gxu-proj-new-row', id: 'gxu-proj-empty-new' }, [
        makePlusSvg(15),
        h('span', { textContent: uiText('New project', '新建项目') }),
      ]);
      newRow.addEventListener('click', (e) => {
        e.stopPropagation();
        openProjectModal({ mode: 'create' });
      });
      projectsListEl.appendChild(newRow);
      return;
    }

    for (const proj of state.projects) {
      const folderEl = h('div', { className: 'gxu-proj-folder', 'data-project-id': proj.id });

      const newChatBtn = h(
        'button',
        {
          type: 'button',
          className: 'gxu-proj-icon-btn gxu-proj-new-chat',
          title: uiText(`New chat in ${proj.name}`, `在「${proj.name}」中新建对话`),
          'aria-label': uiText(`New chat in ${proj.name}`, `在「${proj.name}」中新建对话`),
        },
        [makeNewChatSvg(14)]
      );
      newChatBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        startNewChatInProject(proj.id);
      });

      const moreBtn = h(
        'button',
        {
          type: 'button',
          className: 'gxu-proj-icon-btn gxu-proj-more',
          title: uiText(`Options for ${proj.name}`, `「${proj.name}」的选项`),
        },
        [makeDotsSvg()]
      );
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openProjectFolderMenu(proj, moreBtn.getBoundingClientRect?.());
      });

      const rowActions = h('div', { className: 'gxu-proj-row-actions' }, [newChatBtn, moreBtn]);

      const isActiveProj = Boolean(activeProj && activeProj.id === proj.id);
      const rowMain = h('div', { className: 'gxu-proj-row-main' }, [
        h('span', { className: 'gxu-proj-folder-icon' }, [makeProjectIconSvg(proj.icon, proj.color, 16)]),
        h('span', { className: 'gxu-proj-name', textContent: proj.name, title: proj.name }),
        h('span', { className: 'gxu-proj-count', textContent: String(proj.items.length) }),
      ]);

      const row = h(
        'div',
        {
          className: 'gxu-proj-row',
          role: 'button',
          tabindex: '0',
          'data-active': isActiveProj ? 'true' : 'false',
        },
        [rowMain, rowActions]
      );
      row.addEventListener('click', (e) => {
        if (rowActions.contains?.(e.target)) return;
        e.stopPropagation();
        proj.collapsed = !proj.collapsed;
        saveProjectState();
        renderProjectsSection(true);
      });
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          proj.collapsed = !proj.collapsed;
          saveProjectState();
          renderProjectsSection(true);
        }
      });

      const itemsContainer = h('div', {
        className: 'gxu-proj-items',
        'data-hidden': proj.collapsed ? 'true' : 'false',
      });

      if (proj.items.length === 0) {
        itemsContainer.appendChild(
          h('div', { className: 'gxu-proj-empty', textContent: uiText('Use ⋯ on any chat to add here', '通过对话旁的 ⋯ 添加到此项目') })
        );
      } else {
        for (const item of proj.items) {
          const isCurrent = activeConvId && item.convId === activeConvId;
          const link = h(
            'a',
            {
              className: 'gxu-proj-chat-link',
              href: buildConversationHref(item.convId),
              title: item.title,
            },
            [
              h('span', { className: 'gxu-proj-chat-title', textContent: item.title }),
            ]
          );
          link.addEventListener('click', (e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
            e.preventDefault();
            e.stopPropagation();
            navigateToConversation(item.convId);
          });

          const removeBtn = h(
            'button',
            {
              type: 'button',
              className: 'gxu-proj-icon-btn gxu-proj-chat-remove',
              title: uiText(`Remove from ${proj.name}`, `从「${proj.name}」移除`),
            },
            [makeCloseSvg()]
          );
          removeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            removeConversationFromProjects(item.convId);
          });

          const chatRow = h(
            'div',
            {
              className: 'gxu-proj-chat-row',
              'data-active': isCurrent ? 'true' : 'false',
              'data-conv-id': item.convId,
            },
            [link, removeBtn]
          );
          itemsContainer.appendChild(chatRow);
        }
      }

      folderEl.appendChild(row);
      folderEl.appendChild(itemsContainer);
      projectsListEl.appendChild(folderEl);
    }
  }

  function findNotebooksSectionElement() {
    const sideNav = document.querySelector?.(
      'aside[data-test-id="side-nav"], sidenav-island-host, bard-sidenav, side-navigation-v2'
    );
    if (!sideNav) return null;
    const sections = Array.from(sideNav.querySelectorAll?.('nav section, section, [data-test-id*="notebook"]') || []);
    for (const sec of sections) {
      if (sec === projectsSectionEl || projectsSectionEl?.contains?.(sec)) continue;
      if (sec.querySelector?.('[data-test-id="conversation"], a[href*="/app/"]')) continue;
      const headText = (sec.querySelector?.('h2, h3, [role="heading"], span, div')?.textContent || sec.textContent || '').trim();
      if (/^(?:notebooks|笔记本)\b/i.test(headText) || /\bnew notebook\b|新建笔记本/i.test(sec.textContent || '')) {
        return sec;
      }
    }
    return null;
  }

  function syncNotebooksReplacement() {
    const replace = isReplaceNotebooksEnabled();
    const prevHidden = Array.from(document.querySelectorAll?.('[data-gxu-nb-hidden="true"]') || []);
    const nbSec = findNotebooksSectionElement();
    for (const el of prevHidden) {
      if (!replace || el !== nbSec) {
        el.removeAttribute?.('data-gxu-nb-hidden');
      }
    }
    if (replace && nbSec) {
      setAttrIfChanged(nbSec, 'data-gxu-nb-hidden', 'true');
    }
  }

  function mountProjectsSection() {
    createProjectsSectionDOM();
    ensureProjectStateLoaded();
    syncNotebooksReplacement();
    const anchor = findProjectsMountAnchor();
    if (!anchor) {
      setAttrIfChanged(projectsSectionEl, 'data-hidden', 'true');
      return false;
    }

    setAttrIfChanged(projectsSectionEl, 'data-hidden', anchor.collapsed ? 'true' : 'false');
    try {
      if (projectsSectionEl.parentElement !== anchor.parent || projectsSectionEl.nextElementSibling !== anchor.before) {
        if (!anchor.before || anchor.before.parentElement === anchor.parent) {
          anchor.parent.insertBefore(projectsSectionEl, anchor.before || null);
        }
      }
    } catch {
      // Avoid interfering with mid-reconciliation DOM transitions
    }
    syncProjectTitlesFromDom();
    renderProjectsSection(false);
    syncNativeConversationDots(false);
    return true;
  }

  function syncNativeConversationDots() {
    const state = ensureProjectStateLoaded();
    const convToProj = new Map();
    for (const p of state.projects) {
      for (const it of p.items) {
        convToProj.set(it.convId, p);
      }
    }
    const links = Array.from(
      document.querySelectorAll?.(
        'aside[data-test-id="side-nav"] a[href*="/app/"], sidenav-island-host a[href*="/app/"], bard-sidenav a[href*="/app/"], side-navigation-v2 a[href*="/app/"], conversations-list a[href*="/app/"]'
      ) || []
    ).filter((a) => !projectsSectionEl?.contains?.(a));

    // CSS pseudo-element indicator; leave React-owned children untouched.
    for (const a of links) {
      const convId = normalizeConversationId(a.getAttribute?.('href') || '');
      const proj = convId ? convToProj.get(convId) : null;
      if (!proj) {
        if (a.hasAttribute?.('data-gxu-proj-dot')) {
          a.removeAttribute('data-gxu-proj-dot');
          a.removeAttribute('data-gxu-dot-host');
          a.style?.removeProperty?.('--gxu-proj-color');
        }
        continue;
      }
      try {
        if (typeof getComputedStyle === 'function' && getComputedStyle(a).position === 'static') {
          setAttrIfChanged(a, 'data-gxu-dot-host', 'true');
        }
      } catch {
        setAttrIfChanged(a, 'data-gxu-dot-host', 'true');
      }
      setAttrIfChanged(a, 'data-gxu-proj-dot', 'true');
      a.style?.setProperty?.('--gxu-proj-color', proj.color);
    }
  }

  function extractConversationFromRow(rowEl) {
    if (!rowEl) return null;
    const link = rowEl.matches?.('a[href*="/app/"]') ? rowEl : rowEl.querySelector?.('a[href*="/app/"]');
    const convId =
      normalizeConversationId(link?.getAttribute?.('href') || '') ||
      normalizeConversationId(rowEl.getAttribute?.('data-conversation-id') || '') ||
      normalizeConversationId(rowEl.querySelector?.('[data-conversation-id]')?.getAttribute?.('data-conversation-id') || '');
    if (!convId) return null;
    const rawTitle = link
      ? link.innerText || link.textContent || link.getAttribute?.('aria-label') || ''
      : rowEl.innerText || rowEl.textContent || '';
    const title = stripMaterialIconLigatures(rawTitle) || uiText(`Chat ${convId.slice(0, 6)}`, `对话 ${convId.slice(0, 6)}`);
    return {
      convId,
      href: buildConversationHref(convId),
      title: title.slice(0, 120),
    };
  }

  function isSidebarConversationMenu(menuEl) {
    if (!menuEl) return false;
    const items = Array.from(menuEl.querySelectorAll?.('button, [role="menuitem"], a') || []);
    if (items.length === 0) return false;
    const labels = items.map(menuItemLabel);
    const hasPinAndDelete =
      labels.some((t) => MENU_PIN_RE.test(t)) &&
      labels.some((t) => MENU_DELETE_RE.test(t));
    if (!hasPinAndDelete) return false;
    if (menuEl.getBoundingClientRect) {
      const r = menuEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        return r.left < (window.innerWidth || 1200) * 0.5;
      }
    }
    return Boolean(lastSidebarMenuConv && Date.now() - lastSidebarMenuConv.at < 4000);
  }

  function cloneMenuItemWithLabel(container, id, labelText, iconName) {
    const existingItems = Array.from(container.children || []);
    const templateItem =
      existingItems.find((el) => /pin|rename|download|export/i.test((el.textContent || '').trim())) ||
      existingItems[0];

    if (templateItem && typeof templateItem.cloneNode === 'function') {
      const itemBtn = templateItem.cloneNode(true);
      itemBtn.id = id;
      itemBtn.removeAttribute?.('data-test-id');
      itemBtn.removeAttribute?.('jslog');
      itemBtn.removeAttribute?.('aria-describedby');
      itemBtn.removeAttribute?.('aria-labelledby');
      itemBtn.setAttribute('aria-label', labelText);

      const iconEl = itemBtn.querySelector?.('mat-icon, .google-symbols, .luminous-symbols, .material-symbols-rounded');
      if (iconEl) {
        const hasFonticon = Boolean(iconEl.hasAttribute?.('fonticon'));
        const hasMatName = Boolean(iconEl.hasAttribute?.('data-mat-icon-name'));
        if (hasFonticon) iconEl.setAttribute('fonticon', iconName);
        if (hasMatName) iconEl.setAttribute('data-mat-icon-name', iconName);
        const hasSvg = Boolean(iconEl.querySelector?.('svg'));
        if (hasSvg) {
          clearChildren(iconEl);
          iconEl.appendChild(makeFolderSvg('currentColor'));
        } else {
          iconEl.textContent = hasFonticon ? '' : iconName;
        }
      }

      const labelEl = itemBtn.querySelector?.('.mat-mdc-menu-item-text, .mdc-list-item__primary-text');
      if (labelEl) {
        labelEl.textContent = labelText;
      } else {
        const walker = typeof document.createTreeWalker === 'function' ? document.createTreeWalker(itemBtn, 4) : null;
        const textNodes = [];
        while (walker?.nextNode?.()) {
          const n = walker.currentNode;
          if (n.parentElement?.closest?.('mat-icon')) continue;
          const t = (n.textContent || '').trim();
          if (t) textNodes.push({ node: n, text: t, hidden: Boolean(n.parentElement?.closest?.('[aria-hidden="true"]')) });
        }
        const iconLigatureNode = textNodes.find((x) => x.hidden || /^[a-z][a-z0-9_]*$/.test(x.text));
        if (iconLigatureNode) {
          iconLigatureNode.node.textContent = iconName;
        }
        const labelNode =
          textNodes.find((x) => !x.hidden && !/^[a-z][a-z0-9_]*$/.test(x.text)) ||
          textNodes[textNodes.length - 1];
        if (labelNode) {
          labelNode.node.textContent = labelText;
        } else {
          itemBtn.textContent = labelText;
        }
      }
      return itemBtn;
    }

    return h(
      'button',
      {
        type: 'button',
        role: 'menuitem',
        className: 'mat-mdc-menu-item mat-focus-indicator gxu-menu-export-item--fallback',
        id,
      },
      [makeFolderSvg('currentColor'), h('span', { className: 'mat-mdc-menu-item-text', textContent: labelText })]
    );
  }

  function syncMenuProjectItem() {
    if (projectSubmenuHostMenu && !projectSubmenuHostMenu.isConnected) {
      closeProjectPopups();
    }
    const menus = Array.from(
      document.querySelectorAll?.('[role="menu"], .mat-mdc-menu-panel, .mat-menu-panel') || []
    );
    for (const menu of menus) {
      const container = menu.querySelector?.('.mat-mdc-menu-content, .mat-menu-content') || menu;
      if (container.querySelector?.('#gxu-menu-project-item')) continue;

      let convInfo = null;
      if (isTopRightConversationMenu(menu)) {
        convInfo = getCurrentConversationInfo();
      } else if (isSidebarConversationMenu(menu) && lastSidebarMenuConv && Date.now() - lastSidebarMenuConv.at < 8000) {
        convInfo = lastSidebarMenuConv.info;
      }
      if (!convInfo) continue;

      const currentProj = findProjectByConversation(convInfo.convId);
      const label = currentProj ? uiText(`Project: ${currentProj.name}`, `项目：${currentProj.name}`) : uiText('Move to Project', '移至项目');
      const itemBtn = cloneMenuItemWithLabel(container, 'gxu-menu-project-item', label, 'folder');
      itemBtn.setAttribute?.('aria-haspopup', 'menu');

      const arrow = h('span', { className: 'gxu-submenu-arrow', 'aria-hidden': 'true' }, [
        svg(
          'svg',
          {
            viewBox: '0 0 24 24',
            width: '14',
            height: '14',
            fill: 'none',
            stroke: 'currentColor',
            'stroke-width': '2',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          },
          [svg('polyline', { points: '9 6 15 12 9 18' })]
        ),
      ]);
      itemBtn.appendChild(arrow);

      const openSubmenu = () => {
        const itemRect = itemBtn.getBoundingClientRect?.();
        const menuRect = menu.getBoundingClientRect?.();
        const anchorRect = itemRect && itemRect.width > 0
          ? {
              left: menuRect ? menuRect.left : itemRect.left,
              right: menuRect ? menuRect.right : itemRect.right,
              top: itemRect.top,
              bottom: itemRect.bottom,
            }
          : menuRect || { left: 260, right: 444, top: 200, bottom: 232 };
        openProjectPickerForConversation(convInfo, anchorRect, { submenu: true, hostMenu: menu });
      };

      itemBtn.addEventListener('mouseenter', openSubmenu);
      itemBtn.addEventListener('pointerenter', openSubmenu);
      itemBtn.addEventListener('mouseleave', () => scheduleProjectSubmenuClose(180));
      itemBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openSubmenu();
      });

      const existingItems = Array.from(container.children || []);
      for (const sibling of existingItems) {
        sibling.addEventListener?.('mouseenter', () => scheduleProjectSubmenuClose(80));
      }

      const deleteItem = existingItems.find((el) => MENU_DELETE_RE.test(menuItemLabel(el)));
      if (deleteItem) {
        container.insertBefore(itemBtn, deleteItem);
      } else {
        container.appendChild(itemBtn);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Generation Completion Watcher & Lifecycle Orchestration
  // ---------------------------------------------------------------------------

  function checkGenerationTransition() {
    const nowGenerating = Boolean(findStopControl());
    if (nowGenerating && !isGenerating) {
      isGenerating = true;
    } else if (!nowGenerating && isGenerating) {
      isGenerating = false;
      setTimeout(() => refreshQuota({ force: true }), 1200);
    }
  }

  function isOwnNode(node) {
    if (!node) return false;
    if (
      node === badgeEl ||
      node === popoverEl ||
      node === railEl ||
      node === cardEl ||
      node === projectsSectionEl ||
      node === projectPickerEl ||
      node === projectActionsMenuEl ||
      node === projectModalBackdropEl ||
      node.id === 'gxu-menu-export-md' ||
      node.id === 'gxu-menu-project-item' ||
      node.id === STYLE_ID ||
      node.classList?.contains?.('gxu-conv-project-dot')
    ) {
      return true;
    }
    return Boolean(
      badgeEl?.contains?.(node) ||
      popoverEl?.contains?.(node) ||
      railEl?.contains?.(node) ||
      cardEl?.contains?.(node) ||
      projectsSectionEl?.contains?.(node) ||
      projectPickerEl?.contains?.(node) ||
      projectActionsMenuEl?.contains?.(node) ||
      projectModalBackdropEl?.contains?.(node)
    );
  }

  function hasExternalMutation(mutations) {
    if (!Array.isArray(mutations) || mutations.length === 0) return true;
    for (const m of mutations) {
      if (isOwnNode(m.target)) continue;
      if (m.type === 'childList') {
        const touched = [
          ...Array.from(m.addedNodes || []),
          ...Array.from(m.removedNodes || []),
        ];
        if (touched.length > 0 && touched.every(isOwnNode)) {
          continue;
        }
      }
      return true;
    }
    return false;
  }

  let syncScheduled = false;
  let lastHref = location.href;

  function handleUrlTransitionIfNeeded() {
    if (location.href === lastHref) return false;
    const prevHref = lastHref;
    const prevAccount = getAccountIndex(prevHref);
    const prevConvKey = lastObservedConvKey;
    const prevMode = lastObservedWorkspaceMode;
    lastHref = location.href;

    const nextConvKey = extractConversationKey();
    if (
      isDraftConversationKey(prevConvKey) &&
      prevMode === 'task' &&
      nextConvKey &&
      !isDraftConversationKey(nextConvKey)
    ) {
      detectedTaskConvs.add(nextConvKey);
    }

    resetAutoHighForNavigation(450);

    const nextAccount = getAccountIndex(lastHref);
    if (nextAccount !== prevAccount) {
      currentQuota = loadCachedQuota(nextAccount);
      loadProjectState(nextAccount);
      renderQuotaUI();
      refreshQuota({ force: true });
    }
    renderProjectsSection(false);
    return true;
  }

  function scheduleUISync() {
    if (syncScheduled) return;
    syncScheduled = true;
    setTimeout(() => {
      syncScheduled = false;
      const navigated = handleUrlTransitionIfNeeded();
      syncTheme();
      mountQuotaWidget();
      mountProjectsSection();
      syncWorkspaceModeUI();
      syncTimeline();
      syncMenuExportItem();
      syncMenuProjectItem();
      checkGenerationTransition();
      if (!navigated) {
        ensureHighThinkingLevel();
      }
      if (popoverOpen) positionPopover();
    }, 80);
  }

  function init() {
    ensureStyles();
    syncTheme();

    const acct = getAccountIndex();
    currentQuota = loadCachedQuota(acct);
    loadProjectState(acct);

    mountQuotaWidget();
    mountProjectsSection();
    syncWorkspaceModeUI();
    renderQuotaUI();
    syncTimeline();
    ensureHighThinkingLevel();
    refreshQuota({ force: false });
    scheduleWebDavAutoSync(2000);

    const observer = new MutationObserver((mutations) => {
      if (!hasExternalMutation(mutations)) return;
      syncMenuExportItem();
      syncMenuProjectItem();
      scheduleUISync();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'aria-expanded', 'aria-selected', 'aria-pressed', 'aria-label', 'href'],
    });

    document.addEventListener(
      'transitionend',
      (e) => {
        const t = e?.target;
        if (t && (t.matches?.(SIDENAV_SELECTOR) || t.closest?.(SIDENAV_SELECTOR))) {
          mountQuotaWidget();
          mountProjectsSection();
          if (popoverOpen) positionPopover();
        }
      },
      true
    );

    window.addEventListener('resize', () => {
      updateTimelinePosition();
      mountQuotaWidget();
      mountProjectsSection();
      if (popoverOpen) positionPopover();
    });

    window.addEventListener('popstate', scheduleUISync);

    window.addEventListener('storage', (e) => {
      if (e?.key === STORAGE_KEYS.projectsPrefix + getAccountIndex()) {
        loadProjectState(getAccountIndex());
        renderProjectsSection(true);
        syncNativeConversationDots(true);
      }
    });

    document.addEventListener(
      'pointerdown',
      (e) => {
        const target = e?.target;
        // Close floating project pickers/menus on outside press
        if (
          target &&
          !projectPickerEl?.contains?.(target) &&
          !projectActionsMenuEl?.contains?.(target) &&
          !projectsSectionEl?.contains?.(target)
        ) {
          closeProjectPopups();
        }
        // Capture which sidebar conversation's ⋯ button was clicked so syncMenuProjectItem knows its target
        const row = target?.closest?.('[data-test-id="conversation"], gem-nav-list-item');
        if (row && !projectsSectionEl?.contains?.(row)) {
          const info = extractConversationFromRow(row);
          if (info) {
            lastSidebarMenuConv = { info, at: Date.now() };
          }
        }
      },
      true
    );

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeProjectPopups();
        if (projectModalBackdropEl?.getAttribute('data-open') === 'true') {
          projectModalBackdropEl.setAttribute('data-open', 'false');
        }
      }
    });

    document.addEventListener(
      'click',
      (e) => {
        if (!e?.isTrusted) return;
        const target = e.target;
        const radio = target?.closest?.('gem-menu-item[role="menuitemradio"], [role="menuitemradio"]');
        if (radio) {
          if (isModelOptionItem(radio)) {
            clearAutoHighForConv(extractConversationKey());
            resetAutoHighForNavigation(220);
            return;
          }
          const level = classifyThinkingLevelItem(radio);
          if (level) {
            const btn = findModePickerButton();
            if (btn) {
              const { scopeKey } = getCurrentAutoHighScope(btn);
              if (level === 'high') {
                autoHighUserOverrides.delete(scopeKey);
                autoHighDoneScopes.add(scopeKey);
              } else {
                autoHighUserOverrides.add(scopeKey);
                autoHighDoneScopes.add(scopeKey);
              }
            }
            return;
          }
        }

        const switcher = target?.closest?.('.gem-segmented-button-action, [role="tab"]');
        if (switcher) {
          const kind = classifyDraftSwitcherItem(switcher);
          if (kind === 'chat') {
            clearAutoHighForConv(extractConversationKey());
            resetAutoHighForNavigation(220);
          } else if (kind === 'task') {
            setTimeout(() => syncWorkspaceModeUI(), 80);
          }
        }
      },
      true
    );

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        scheduleUISync();
        refreshQuota({ force: false });
      }
    });

    setInterval(() => {
      if (!document.hidden) {
        refreshQuota({ force: false });
      }
    }, POLL_INTERVAL_MS);
  }

  if (typeof window.__GXU_TEST_HOOK__ === 'function') {
    window.__GXU_TEST_HOOK__({
      getLanguagePreference,
      setLanguagePreference,
      getAccountIndex,
      getAccountPrefix,
      buildExecuteQueryUrl,
      parseGraphqlUsageResponse,
      extractBundleUrlFromHtml,
      extractQuerySignatureFromBundle,
      formatResetTime,
      extractConversationKey,
      cleanPromptLines,
      extractTurnPrompt,
      severityLevel,
      refreshQuota,
      syncTimeline,
      mountQuotaWidget,
      hasExternalMutation,
      togglePopover,
      collectConversationMessages,
      buildConversationMarkdown,
      exportConversationMarkdown,
      syncMenuExportItem,
      ensureHighThinkingLevel,
      getWorkspaceMode,
      classifyThinkingLevelItem,
      isModelOptionItem,
      createProject,
      updateProject,
      deleteProject,
      assignConversationToProject,
      removeConversationFromProjects,
      findProjectByConversation,
      mountProjectsSection,
      openWebDavModal,
      openProjectsHeaderMenu,
      syncNativeConversationDots,
      syncMenuProjectItem,
      exportProjectsJson,
      importProjectsJson,
      loadProjectState,
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
