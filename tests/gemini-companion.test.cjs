'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const repository = path.join(__dirname, '..');
const scriptSource = readFileSync(path.join(repository, 'gemini-companion.user.js'), 'utf8');
const metaSource = readFileSync(path.join(repository, 'gemini-companion.meta.js'), 'utf8');

function createMiniDOM({
  href = 'https://gemini.google.com/u/1/app/2bbfca266bd7c135',
  theme = 'light-theme',
  sidenavZeroRect = true,
  gearRight = 256,
  turns = [],
  storage = new Map(),
  consoleImpl = console,
  fetchImpl = async () => ({ ok: false, status: 500, text: async () => '' }),
} = {}) {
  const listeners = new Map();

  class MiniElement {
    constructor(tagName, namespaceURI = null) {
      this.tagName = String(tagName).toUpperCase();
      this.namespaceURI = namespaceURI;
      this.nodeType = 1;
      this.id = '';
      this.className = '';
      this.textContent = '';
      this.children = [];
      this.parentElement = null;
      this.attributes = new Map();
      this.eventListeners = new Map();
      this._rect = { left: 112, top: 850, right: 210, bottom: 882, width: 98, height: 32 };
      const self = this;
      this._appendCount = 0;
      this.style = {
        left: '',
        right: '',
        top: '',
        bottom: '',
        width: '',
        _props: new Map(),
        setProperty(k, v) { self.style._props.set(k, String(v)); },
        removeProperty(k) {
          self.style._props.delete(k);
          if (k === 'left') self.style.left = '';
          if (k === 'top') self.style.top = '';
          if (k === 'bottom') self.style.bottom = '';
        },
      };
      this.classList = {
        contains: (cls) => self.className.split(/\s+/).filter(Boolean).includes(cls),
        add: (cls) => {
          if (!self.classList.contains(cls)) {
            self.className = (self.className + ' ' + cls).trim();
          }
        },
        remove: (cls) => {
          self.className = self.className
            .split(/\s+/)
            .filter((c) => c && c !== cls)
            .join(' ');
        },
      };
    }

    get isConnected() {
      return true;
    }

    get firstChild() {
      return this.children[0] || null;
    }

    get nextElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 ? this.parentElement.children[idx + 1] || null : null;
    }

    remove() {
      if (this.parentElement) this.parentElement.removeChild(this);
    }

    setAttribute(name, value) {
      const v = String(value);
      this.attributes.set(name, v);
      if (name === 'id') this.id = v;
      if (name === 'class') this.className = v;
    }

    getAttribute(name) {
      if (name === 'id' && this.id) return this.id;
      if (name === 'class' && this.className) return this.className;
      return this.attributes.get(name) ?? null;
    }

    hasAttribute(name) {
      return this.getAttribute(name) !== null;
    }

    removeAttribute(name) {
      this.attributes.delete(name);
      if (name === 'id') this.id = '';
    }

    appendChild(child) {
      if (child && typeof child === 'object') {
        if (child.parentElement) {
          const i = child.parentElement.children.indexOf(child);
          if (i >= 0) child.parentElement.children.splice(i, 1);
        }
        child._appendCount = (child._appendCount || 0) + 1;
        child.parentElement = this;
        this.children.push(child);
      }
      return child;
    }

    insertBefore(newNode, refNode) {
      if (!refNode) return this.appendChild(newNode);
      if (newNode.parentElement) {
        const oldIdx = newNode.parentElement.children.indexOf(newNode);
        if (oldIdx >= 0) newNode.parentElement.children.splice(oldIdx, 1);
      }
      const idx = this.children.indexOf(refNode);
      newNode.parentElement = this;
      if (idx >= 0) this.children.splice(idx, 0, newNode);
      else this.children.push(newNode);
      return newNode;
    }

    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        child.parentElement = null;
      }
      return child;
    }

    replaceChildren(...nodes) {
      for (const c of this.children) c.parentElement = null;
      this.children = [];
      for (const n of nodes) this.appendChild(n);
    }

    contains(other) {
      if (other === this) return true;
      return this.children.some((c) => c.contains?.(other));
    }

    addEventListener(type, fn) {
      if (!this.eventListeners.has(type)) this.eventListeners.set(type, []);
      this.eventListeners.get(type).push(fn);
    }

    removeEventListener() {}

    dispatch(type, event = {}) {
      const fns = this.eventListeners.get(type) || [];
      const evt = {
        stopPropagation() {},
        preventDefault() {},
        target: this,
        ...event,
      };
      for (const fn of fns) fn(evt);
    }

    dispatchEvent(event) {
      this.dispatch(event.type, event);
      return true;
    }

    click() {
      this.dispatch('click');
    }

    getBoundingClientRect() {
      return this._rect;
    }

    replaceChild(newNode, oldNode) {
      const idx = this.children.indexOf(oldNode);
      if (idx < 0) return oldNode;
      if (newNode.parentElement) {
        const oldIdx = newNode.parentElement.children.indexOf(newNode);
        if (oldIdx >= 0) newNode.parentElement.children.splice(oldIdx, 1);
      }
      oldNode.parentElement = null;
      newNode.parentElement = this;
      this.children[idx] = newNode;
      return oldNode;
    }

    get parentNode() {
      return this.parentElement;
    }

    get childNodes() {
      if (this.children.length > 0) return this.children;
      if (this.textContent) return [{ nodeType: 3, textContent: this.textContent, parentElement: this }];
      return [];
    }

    cloneNode(deep = false) {
      const copy = new MiniElement(this.tagName, this.namespaceURI);
      copy.id = this.id;
      copy.className = this.className;
      copy.textContent = this.textContent;
      for (const [k, v] of this.attributes.entries()) {
        copy.attributes.set(k, v);
      }
      if (deep) {
        for (const c of this.children) {
          copy.appendChild(c.cloneNode ? c.cloneNode(true) : c);
        }
      }
      return copy;
    }

    matchesCompound(compound) {
      let s = compound.trim();
      if (!s) return false;

      const attrRe = /\[([A-Za-z0-9_:-]+)(?:([*^$]?=)"([^"]*)"|([*^$]?=)'([^']*)'|)?\]/g;
      let attrMatch;
      while ((attrMatch = attrRe.exec(s)) !== null) {
        const attrName = attrMatch[1];
        const op = attrMatch[2] || attrMatch[4] || '';
        const expected = attrMatch[3] ?? attrMatch[5] ?? '';
        const hasFlagI = false;
        void hasFlagI;
        const actual = this.getAttribute(attrName);
        if (!op) {
          if (actual === null) return false;
        } else if (op === '=') {
          if (actual !== expected) return false;
        } else if (op === '*=') {
          if (actual === null || !actual.includes(expected)) return false;
        } else if (op === '^=') {
          if (actual === null || !actual.startsWith(expected)) return false;
        } else if (op === '$=') {
          if (actual === null || !actual.endsWith(expected)) return false;
        }
      }

      // Also handle case-insensitive attribute selector e.g. [aria-label*="Stop" i]
      const attrCiRe = /\[([A-Za-z0-9_:-]+)([*^$]?=)"([^"]*)"\s+i\]/g;
      let ciMatch;
      while ((ciMatch = attrCiRe.exec(s)) !== null) {
        const actual = (this.getAttribute(ciMatch[1]) || '').toLowerCase();
        const expected = ciMatch[3].toLowerCase();
        if (!this.hasAttribute(ciMatch[1])) return false;
        if (ciMatch[2] === '*=' && !actual.includes(expected)) return false;
        if (ciMatch[2] === '^=' && !actual.startsWith(expected)) return false;
        if (ciMatch[2] === '=' && actual !== expected) return false;
      }

      const stripped = s
        .replace(/\[[^\]]+\]/g, '')
        .trim();
      if (!stripped || stripped === '*') return true;

      const idMatch = stripped.match(/#([A-Za-z0-9_-]+)/);
      if (idMatch && this.id !== idMatch[1]) return false;

      const classMatches = Array.from(stripped.matchAll(/\.([A-Za-z0-9_-]+)/g)).map((m) => m[1]);
      for (const cls of classMatches) {
        if (!this.classList.contains(cls)) return false;
      }

      const tagPart = stripped.replace(/#[A-Za-z0-9_-]+/g, '').replace(/\.[A-Za-z0-9_-]+/g, '').trim();
      if (tagPart && this.tagName !== tagPart.toUpperCase()) return false;

      return true;
    }

    matchesSimple(sel) {
      const tokens = sel.trim().match(/(?:\[[^\]]*\]|[^\s])+/g) || [];
      if (tokens.length === 0) return false;
      if (!this.matchesCompound(tokens[tokens.length - 1])) return false;
      let cur = this.parentElement;
      for (let i = tokens.length - 2; i >= 0; i--) {
        while (cur && !cur.matchesCompound?.(tokens[i])) {
          cur = cur.parentElement;
        }
        if (!cur) return false;
        cur = cur.parentElement;
      }
      return true;
    }

    matches(selector) {
      return String(selector || '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
        .some((p) => this.matchesSimple(p));
    }

    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.matches?.(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }

    querySelectorAll(selector) {
      const parts = String(selector || '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const out = [];
      const visit = (node) => {
        for (const child of node.children || []) {
          if (parts.some((p) => child.matchesSimple?.(p))) {
            out.push(child);
          }
          visit(child);
        }
      };
      visit(this);
      return out;
    }

    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
  }

  const documentElement = new MiniElement('html');
  const head = new MiniElement('head');
  const body = new MiniElement('body');
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  const themeHost = new MiniElement('div');
  themeHost.className = `theme-host ${theme}`;
  body.appendChild(themeHost);

  // Reproduce Angular <bard-sidenav> having display:contents / 0x0 host rect!
  const sidenav = new MiniElement('bard-sidenav');
  sidenav._rect = sidenavZeroRect
    ? { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
    : { left: 0, top: 0, right: 268, bottom: 900, width: 268, height: 900 };

  const footerRow = new MiniElement('div');
  footerRow.className = 'sidenav-footer-row';
  footerRow._display = 'flex';

  const profileBlock = new MiniElement('div');
  profileBlock.className = 'user-profile-block';
  profileBlock.textContent = 'log Ultra';
  profileBlock._rect = { left: 12, top: 848, right: 94, bottom: 888, width: 82, height: 40 };

  const gearBtn = new MiniElement('button');
  gearBtn.setAttribute('aria-label', 'Settings and help');
  gearBtn._rect = { left: gearRight - 32, top: 850, right: gearRight, bottom: 882, width: 32, height: 32 };

  footerRow.appendChild(profileBlock);
  footerRow.appendChild(gearBtn);
  sidenav.appendChild(footerRow);
  themeHost.appendChild(sidenav);

  const scroller = new MiniElement('div');
  scroller.id = 'chat-history';
  scroller._rect = { left: 276, top: 0, right: 1440, bottom: 900, width: 1164, height: 900 };

  turns.forEach((t, idx) => {
    const turnEl = new MiniElement('user-query');
    turnEl.id = t.id || `turn-${idx}`;
    turnEl._rect = {
      left: 420,
      top: t.top ?? idx * 240 + 80,
      right: 1120,
      bottom: (t.top ?? idx * 240 + 80) + 64,
      width: 700,
      height: 64,
    };
    turnEl.scrollIntoView = () => {
      turnEl._scrolled = true;
    };
    for (const line of t.lines || [t.text || '']) {
      const lineEl = new MiniElement('p');
      lineEl.className = 'query-text-line';
      lineEl.textContent = line;
      turnEl.appendChild(lineEl);
    }
    scroller.appendChild(turnEl);
  });
  themeHost.appendChild(scroller);

  const document = {
    readyState: 'complete',
    hidden: false,
    documentElement,
    head,
    body,
    createElement: (tag) => new MiniElement(tag),
    createElementNS: (ns, tag) => new MiniElement(tag, ns),
    createTextNode: (txt) => ({ nodeType: 3, textContent: String(txt) }),
    getElementById(id) {
      const findId = (node) => {
        if (node.id === id) return node;
        for (const c of node.children || []) {
          const hit = findId(c);
          if (hit) return hit;
        }
        return null;
      };
      return findId(documentElement);
    },
    querySelectorAll: (sel) => documentElement.querySelectorAll(sel),
    querySelector: (sel) => documentElement.querySelector(sel),
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, event = {}) {
      const fns = listeners.get(type) || [];
      const evt = {
        stopPropagation() {},
        preventDefault() {},
        target: body,
        ...event,
      };
      for (const fn of fns) fn(evt);
    },
  };

  let hookApi = null;
  const parsedUrl = new URL(href);
  const location = {
    href: parsedUrl.href,
    origin: parsedUrl.origin,
    pathname: parsedUrl.pathname,
    search: parsedUrl.search,
  };

  const windowListeners = new Map();
  const windowObj = {
    innerWidth: 1440,
    innerHeight: 900,
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    dispatch(type, event = {}) {
      for (const fn of windowListeners.get(type) || []) fn(event);
    },
    matchMedia: () => ({ matches: false }),
    __GXU_TEST_HOOK__(api) {
      hookApi = api;
    },
  };
  windowObj.top = windowObj;
  windowObj.self = windowObj;

  class FakeMutationObserver {
    constructor(cb) { this.cb = cb; }
    observe() {}
    disconnect() {}
  }

  const context = {
    window: windowObj,
    document,
    location,
    localStorage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, String(v)),
    },
    fetch: fetchImpl,
    getComputedStyle: (el) => ({
      display: el?._display || 'block',
      flexDirection: 'row',
      overflowY: el?._overflowY ?? (el?.id === 'chat-history' ? 'auto' : 'visible'),
      backgroundColor: theme === 'dark-theme' ? 'rgb(19, 19, 20)' : 'rgb(255, 255, 255)',
    }),
    MutationObserver: FakeMutationObserver,
    Event: class Event { constructor(type) { this.type = type; } },
    WheelEvent: class WheelEvent { constructor(type, options) { this.type = type; Object.assign(this, options); } },
    console: consoleImpl,
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    URL,
    URLSearchParams,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    JSON,
    Promise,
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
  };

  vm.runInNewContext(scriptSource, context, { filename: 'gemini-companion.user.js' });
  return { hookApi, document, location, window: context.window, footerRow, profileBlock, gearBtn, scroller, storage, sidenav };
}

test('v2.2.38 keeps Gemini Companion identity, native M3 tokens, blue icon, matches metadata, and avoids innerHTML', () => {
  assert.match(scriptSource, /@name\s+Gemini Companion/);
  assert.match(metaSource, /@name\s+Gemini Companion/);
  assert.match(scriptSource, /@icon\s+data:image\/svg\+xml/);
  assert.match(scriptSource, /@version\s+2\.2\.38/);
  assert.match(metaSource, /@version\s+2\.2\.38/);
  assert.match(scriptSource, /@grant\s+unsafeWindow/);
  assert.match(metaSource, /@grant\s+unsafeWindow/);
  assert.match(scriptSource, /:has\(> \.gxu-all-proj-icon\)/);
  assert.doesNotMatch(scriptSource, /loadCachedQuota\([^)]*\);\s*loadProjectState\([^)]+\)/);
  assert.doesNotMatch(scriptSource, /\.innerHTML\s*=/);
  assert.doesNotMatch(scriptSource, /makeLumiGlyph|gxu-lumi-sym/);
  assert.doesNotMatch(scriptSource, /data-gxu-proj-dot="true"\]::after/);
  assert.match(scriptSource, /\.gxu-avatar-quota\s+\*\s*\{[\s\S]*?pointer-events:\s*none;/);
  assert.match(scriptSource, /Usage limits/);
  assert.match(scriptSource, /5-hour limit/);
  assert.match(scriptSource, /Weekly limit/);
  assert.match(scriptSource, /PROJECT_ICONS/);
  assert.match(scriptSource, /\.gxu-proj-row\[data-active="true"\]/);
  assert.match(scriptSource, /Auto: Medium/);
});

test('localizes script controls when Gemini language is Chinese', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/abc?hl=zh-CN' });
  assert.equal(env.document.getElementById('gxu-avatar-quota').getAttribute('aria-label'), '查看 5 小时和每周用量上限');
  assert.match(env.document.getElementById('gxu-mode-btn').title || env.document.getElementById('gxu-mode-btn').getAttribute('title'), /切换/);
});

test('switches mounted script UI independently of Gemini language and persists the choice', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/abc?hl=en' });
  env.document.documentElement.setAttribute('lang', 'en');
  const select = env.document.getElementById('gxu-language-select');
  const title = env.document.querySelector('.gxu-pop-title');
  const exportButton = env.document.getElementById('gxu-export-btn');
  assert.equal(select.value, 'auto');
  assert.equal(title.textContent, 'Usage limits');

  select.value = 'zh';
  select.dispatch('change');
  assert.equal(env.document.documentElement.getAttribute('lang'), 'en');
  assert.equal(title.textContent, '用量上限');
  assert.equal(exportButton.getAttribute('title'), '将对话导出为 Markdown');
  assert.equal(select.getAttribute('aria-label'), '脚本语言');
  const reloaded = createMiniDOM({ href: env.location.href, storage: env.storage });
  assert.equal(reloaded.document.getElementById('gxu-language-select').value, 'zh');
  assert.equal(reloaded.document.querySelector('.gxu-pop-title').textContent, '用量上限');

  env.document.documentElement.setAttribute('lang', 'zh-CN');
  select.value = 'en';
  select.dispatch('change');
  assert.equal(title.textContent, 'Usage limits');
  select.value = 'auto';
  select.dispatch('change');
  assert.equal(title.textContent, '用量上限');
});


test('localizes Replace Notebooks and the WebDAV modal, including labels after a language switch', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/app/c919fcece40da601?hl=zh-CN' });
  env.hookApi.openProjectsHeaderMenu({ left: 100, top: 100, bottom: 120 });
  const actions = env.document.getElementById('gxu-project-actions-menu');
  assert.match(Array.from(actions.querySelectorAll('.gxu-fm-label'), (el) => el.textContent).join(' | '), /替换笔记本/);
  env.hookApi.openWebDavModal();
  const modal = env.document.getElementById('gxu-project-modal');
  const modalLabels = () => Array.from(modal.querySelectorAll('.gxu-modal-title, .gxu-webdav-label, .gxu-webdav-check span, .gxu-modal-btn'), (el) => el.textContent).join(' | ');
  assert.match(modalLabels(), /WebDAV 同步/);
  assert.match(modalLabels(), /服务器地址/);
  env.hookApi.setLanguagePreference('en');
  assert.match(Array.from(actions.querySelectorAll('.gxu-fm-label'), (el) => el.textContent).join(' | '), /Replace Notebooks/);
  assert.match(modalLabels(), /WebDAV Sync/);
  assert.match(modalLabels(), /Server URL/);
  assert.match(modalLabels(), /Save & Sync/);
});

test('localizes countdowns, attachment placeholders and compact quota labels', () => {
  const zh = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/abc?hl=zh-CN' });
  const en = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/abc?hl=en' });
  const now = Date.UTC(2026, 0, 1);
  const reset = now + (2 * 60 + 5) * 60000;
  assert.match(zh.hookApi.formatResetTime(reset, now), /^2小时 5分钟后重置/);
  assert.match(en.hookApi.formatResetTime(reset, now), /^Resets in 2h 5m/);
  assert.match(zh.hookApi.formatResetTime(now + 25 * 3600000, now, 'weekly'), /^1天 1小时后重置/);
  assert.match(en.hookApi.formatResetTime(now + 25 * 3600000, now, 'weekly'), /^Resets in 1d 1h/);
  assert.equal(zh.hookApi.cleanPromptLines('').title, '[附件]');
  assert.equal(en.hookApi.cleanPromptLines('').title, '[Attachment]');
  assert.deepEqual(Array.from(zh.document.querySelectorAll('.gxu-quota-mini-label'), el => el.textContent), ['5小时', '7天']);
  assert.deepEqual(Array.from(en.document.querySelectorAll('.gxu-quota-mini-label'), el => el.textContent), ['5h', '7d']);
});

test('discards an in-flight quota result when the active account changes', async () => {
  let releaseFirst;
  const firstResponse = new Promise((resolve) => { releaseFirst = resolve; });
  const requests = [];
  const response = (percentage) => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify([{ data: { viewer: { rpcs: { getUsageInfo: {
      subscriptionTier: 'TIER_ULTRA',
      pools: [{ poolType: 'GXU_FIVE_HOURLY', percentageUsed: percentage }],
    } } } } }]),
  });
  const env = createMiniDOM({ fetchImpl: async (url) => {
    requests.push(String(url));
    return requests.length === 1 ? firstResponse : response(0.2);
  } });
  const oldRequest = env.hookApi.refreshQuota({ force: true });
  env.location.href = 'https://gemini.google.com/u/2/app/abc';
  env.location.pathname = '/u/2/app/abc';
  const newRequest = env.hookApi.refreshQuota({ force: true });
  releaseFirst(response(0.9));
  assert.equal((await oldRequest).reason, 'account_changed');
  const result = await newRequest;
  assert.equal(result.accountIndex, '2');
  assert.equal(result.ok, true);
  assert.ok(requests.some((url) => url.includes('/u/2/')));
});

test('mounts once on document.body in the avatar-to-gear gap without reparenting or hover-loop churn', async () => {
  const env = createMiniDOM({
    sidenavZeroRect: true,
    gearRight: 256,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => `)]}'\n` + JSON.stringify([
        {
          data: {
            viewer: {
              rpcs: {
                getUsageInfo: {
                  subscriptionTier: 'TIER_ULTRA',
                  pools: [
                    { poolType: 'GXU_FIVE_HOURLY', percentageUsed: 0.02, gxu: { windowRefreshesAt: '2026-11-12T12:00:00Z' } },
                    { poolType: 'GXU_WEEKLY', percentageUsed: 0.03, gxu: { windowRefreshesAt: '2026-11-18T00:00:00Z' } },
                  ],
                },
              },
            },
          },
        },
      ]),
    }),
  });

  await new Promise((r) => setTimeout(r, 25));

  const badge = env.document.getElementById('gxu-avatar-quota');
  assert.equal(badge.hasAttribute('data-hidden'), false, 'visible when gear button is in expanded sidebar');
  assert.equal(badge.parentElement, env.document.body, 'mounted directly on document.body (isolated from Angular sidenav hover/flex)');
  assert.equal(badge._appendCount, 1, 'appended exactly once');

  const leftPx = parseInt(badge.style.left, 10);
  const widthPx = parseInt(badge.style.width, 10);
  assert.ok(leftPx >= 94 + 8, `badge left (${leftPx}) clears profile text right edge (94)`);
  assert.ok(leftPx + widthPx <= 224 - 5, `badge right (${leftPx + widthPx}) clears gear left edge (224)`);
  assert.equal(env.document.getElementById('gxu-mini-5h-val').textContent, '2%');
  assert.equal(env.document.getElementById('gxu-mini-wk-val').textContent, '3%');

  // Calling mountQuotaWidget 20 times (including sub-1px jitter) must NEVER reparent or rewrite coordinates
  const initialLeft = badge.style.left;
  env.gearBtn._rect = { left: 224.4, top: 850.3, right: 256.4, bottom: 882.3, width: 32, height: 32 };
  for (let i = 0; i < 20; i++) {
    env.hookApi.mountQuotaWidget();
  }
  assert.equal(badge._appendCount, 1, 'zero reparenting across repeated sync cycles');
  assert.equal(badge.style.left, initialLeft, '1px hysteresis prevents subpixel jitter');

  // Simulate sidebar collapsed -> hides cleanly instead of floating over avatar
  env.gearBtn._rect = { left: 16, top: 850, right: 48, bottom: 882, width: 32, height: 32 };
  env.hookApi.mountQuotaWidget();
  assert.equal(badge.getAttribute('data-hidden'), 'true');
});

test('ignores self-mutations in MutationObserver and responds to every single click reliably', () => {
  const env = createMiniDOM({ sidenavZeroRect: true, gearRight: 256 });
  const badge = env.document.getElementById('gxu-avatar-quota');
  const popover = env.document.getElementById('gxu-quota-popover');
  const miniVal = env.document.getElementById('gxu-mini-5h-val');

  // Self-mutations inside badge/popover or attaching badge to body must be ignored
  assert.equal(
    env.hookApi.hasExternalMutation([
      { type: 'attributes', target: badge },
      { type: 'characterData', target: miniVal },
      { type: 'attributes', target: popover },
      { type: 'childList', target: env.document.body, addedNodes: [badge], removedNodes: [] },
    ]),
    false,
    'own UI mutations do not re-trigger scheduleUISync'
  );
  assert.equal(
    env.hookApi.hasExternalMutation([{ type: 'attributes', target: env.sidenav }]),
    true,
    'external Gemini sidenav mutations still trigger sync'
  );

  // 10 consecutive clicks on badge must toggle popover 10/10 times without dropping a single click
  for (let i = 1; i <= 10; i++) {
    env.document.dispatch('pointerdown', { target: badge });
    badge.dispatch('pointerdown', { target: badge });
    badge.dispatch('mousedown', { target: badge });
    badge.dispatch('click', { target: badge });
    const expected = i % 2 === 1 ? 'true' : 'false';
    assert.equal(popover.getAttribute('data-open'), expected, `click #${i} should set data-open=${expected}`);
  }

  // Open popover, verify clicking inside popover keeps it open, and pointerdown outside closes it
  badge.dispatch('click', { target: badge });
  assert.equal(popover.getAttribute('data-open'), 'true');
  env.document.dispatch('pointerdown', { target: popover });
  popover.dispatch('click', { target: popover });
  assert.equal(popover.getAttribute('data-open'), 'true', 'clicking inside popover keeps it open');

  env.document.dispatch('pointerdown', { target: env.scroller });
  assert.equal(popover.getAttribute('data-open'), 'false', 'clicking outside closes popover cleanly');
});

test('renders timeline on the RIGHT side and opens preview card to the LEFT of ticks', () => {
  const env = createMiniDOM({
    turns: [
      { id: 'q1', top: 120, lines: ['First user prompt', 'Additional context line'] },
      { id: 'q2', top: 520, lines: ['Second user prompt'] },
    ],
  });

  const rail = env.document.getElementById('gxu-timeline-rail');
  assert.equal(rail.getAttribute('data-hidden'), 'false');
  assert.equal(rail.style.right, '16px', 'anchored to the right edge of chat scroller');
  assert.equal(rail.style.left, 'auto', 'never placed on the left conversation list');

  // Set realistic right-side tick rect and verify hover preview card opens to its left
  rail.children[0]._rect = { left: 1396, top: 440, right: 1424, bottom: 453, width: 28, height: 13 };
  rail.children[0].dispatch('mouseenter');

  const card = env.document.getElementById('gxu-timeline-card');
  assert.equal(card.getAttribute('data-open'), 'true');
  const cardLeft = parseInt(card.style.left, 10);
  assert.ok(cardLeft < 1396 - 200, `card opens to the left of right-side rail (got left=${cardLeft})`);
});

test('ignores upper sidebar or conversation-area settings matches and anchors to bottom footer gear', () => {
  const env = createMiniDOM({ sidenavZeroRect: true, gearRight: 256 });
  const fakeUpperMatch = env.document.createElement('div');
  fakeUpperMatch.setAttribute('role', 'button');
  fakeUpperMatch.setAttribute('aria-label', 'Conversation settings');
  fakeUpperMatch._rect = { left: 16, top: 500, right: 240, bottom: 536, width: 224, height: 36 };
  env.sidenav.insertBefore(fakeUpperMatch, env.footerRow);

  env.hookApi.mountQuotaWidget();

  const badge = env.document.getElementById('gxu-avatar-quota');
  const topPx = badge._rect.top;
  const bottomPx = parseInt(badge.style.bottom, 10);
  assert.equal(badge.hasAttribute('data-hidden'), false);
  assert.equal(badge.style.top, 'auto');
  assert.ok(bottomPx >= 4 && bottomPx <= 40, `expected badge bottom near footer (4..40), got ${bottomPx}`);
  assert.ok(topPx >= 840, `expected badge top near bottom footer (>=840), got ${topPx}`);
});

test('exports conversation as Markdown with user and assistant messages while excluding thoughts and executed commands', () => {
  const env = createMiniDOM({
    turns: [
      { id: 'q1', top: 120, lines: ['How do I list files?'] },
    ],
  });

  const resp = env.document.createElement('model-response');
  resp._rect = { left: 420, top: 220, right: 1120, bottom: 420, width: 700, height: 200 };

  const thoughts = env.document.createElement('model-thoughts');
  thoughts.textContent = 'Internal thinking should be excluded';
  resp.appendChild(thoughts);

  const toolCall = env.document.createElement('div');
  toolCall.className = 'tool-call';
  toolCall.textContent = 'ls -la /tmp/secret_cmd';
  resp.appendChild(toolCall);

  const msgContent = env.document.createElement('message-content');
  const p = env.document.createElement('p');
  p.textContent = 'Run this command:';
  const pre = env.document.createElement('pre');
  const code = env.document.createElement('code');
  code.className = 'language-bash';
  code.textContent = 'ls -la';
  pre.appendChild(code);
  msgContent.appendChild(p);
  msgContent.appendChild(pre);
  resp.appendChild(msgContent);
  env.scroller.appendChild(resp);

  const md = env.hookApi.buildConversationMarkdown();
  assert.match(md, /## User\n\nHow do I list files\?/);
  assert.match(md, /## Gemini\n\nRun this command:/);
  assert.match(md, /```bash\nls -la\n```/);
  assert.doesNotMatch(md, /Internal thinking should be excluded/);
  assert.doesNotMatch(md, /secret_cmd/);
  assert.ok(env.document.getElementById('gxu-export-btn'), 'export button present in quota popover');
  assert.equal(env.document.getElementById('gxu-timeline-export'), null, 'export button moved out of timeline rail into top-right menu');
});

test('injects Export Markdown into top-right conversation menu without polluting left sidebar menus', () => {
  const env = createMiniDOM({
    turns: [{ id: 'q1', top: 120, lines: ['Hello Gemini'] }],
  });

  // Left sidebar menu (should NOT get Export Markdown)
  const sidebarMenu = env.document.createElement('div');
  sidebarMenu.setAttribute('role', 'menu');
  sidebarMenu._rect = { left: 120, top: 400, right: 280, bottom: 520, width: 160, height: 120 };
  for (const label of ['Pin', 'Rename', 'Delete']) {
    const b = env.document.createElement('button');
    b.setAttribute('role', 'menuitem');
    b.textContent = label;
    sidebarMenu.appendChild(b);
  }
  env.document.body.appendChild(sidebarMenu);

  // Top-right conversation menu (should get Export Markdown before Delete)
  const topRightMenu = env.document.createElement('div');
  topRightMenu.setAttribute('role', 'menu');
  topRightMenu._rect = { left: 1220, top: 80, right: 1410, bottom: 290, width: 190, height: 210 };
  for (const label of ['Pin', 'Rename', 'Download PDF', 'Export to Docs', 'Delete']) {
    const b = env.document.createElement('button');
    b.setAttribute('role', 'menuitem');
    b.textContent = label;
    topRightMenu.appendChild(b);
  }
  env.document.body.appendChild(topRightMenu);

  env.hookApi.syncMenuExportItem();

  assert.equal(sidebarMenu.querySelector('#gxu-menu-export-md'), null, 'sidebar menu untouched');
  const injected = topRightMenu.querySelector('#gxu-menu-export-md');
  assert.ok(injected, 'Export Markdown injected into top-right menu');
  const labels = topRightMenu.children.map((c) => c.textContent);
  assert.deepEqual(labels, ['Pin', 'Rename', 'Download PDF', 'Export to Docs', 'Export Markdown', 'Delete']);
  env.hookApi.setLanguagePreference('zh');
  assert.equal(topRightMenu.querySelector('#gxu-menu-export-md').textContent, '导出 Markdown');
  assert.equal(topRightMenu.querySelector('#gxu-menu-project-item').getAttribute('aria-label'), '添加到项目');
  assert.ok(topRightMenu.children.some((item) => item.textContent === 'Download PDF'));
  env.hookApi.setLanguagePreference('en');
  assert.equal(topRightMenu.querySelector('#gxu-menu-export-md').textContent, 'Export Markdown');
  assert.equal(topRightMenu.querySelector('#gxu-menu-project-item').getAttribute('aria-label'), 'Add to project');
});

test('skips hollow agent/system user-query shells while keeping genuine attachment-only user turns', () => {
  const env = createMiniDOM({
    turns: [
      { id: 'q1', top: 120, lines: ['Real user message'] },
    ],
  });

  // Hollow shell generated by Gemini agent/tool-call continuation turns (12px tall, empty file-preview-container)
  const hollow = env.document.createElement('user-query');
  hollow.id = 'hollow-1';
  hollow._rect = { left: 420, top: 260, right: 1128, bottom: 272, width: 708, height: 12 };
  const emptyPreview = env.document.createElement('div');
  emptyPreview.className = 'file-preview-container';
  hollow.appendChild(emptyPreview);
  env.scroller.appendChild(hollow);

  // Genuine image-only user turn
  const imgTurn = env.document.createElement('user-query');
  imgTurn.id = 'img-1';
  imgTurn._rect = { left: 420, top: 380, right: 1128, bottom: 512, width: 708, height: 132 };
  const filePreview = env.document.createElement('user-query-file-preview');
  imgTurn.appendChild(filePreview);
  env.scroller.appendChild(imgTurn);
  assert.match(env.hookApi.buildConversationMarkdown(), /## User\n\n\[Attachment\]/);

  env.hookApi.syncTimeline();

  const rail = env.document.getElementById('gxu-timeline-rail');
  const items = rail.querySelectorAll('.gxu-timeline-item');
  assert.equal(items.length, 2, 'hollow shell skipped, text turn + real attachment turn kept');
});

test('auto-selects High thinking level once per conversation and model without fighting manual overrides', async () => {
  const env = createMiniDOM({
    turns: [{ id: 'q1', top: 120, lines: ['Hello'] }],
  });

  const modeBtn = env.document.createElement('button');
  modeBtn.setAttribute('data-test-id', 'bard-mode-menu-button');
  modeBtn.setAttribute('aria-label', 'Open mode picker, currently Neon');
  modeBtn.setAttribute('aria-expanded', 'false');
  modeBtn.setAttribute('aria-controls', 'ng-menu-test-1');
  modeBtn.textContent = 'Neon';
  modeBtn._rect = { left: 1065, top: 319, right: 1161, bottom: 359, width: 96, height: 40 };

  const menu = env.document.createElement('gem-menu');
  menu.id = 'ng-menu-test-1';
  menu.setAttribute('data-test-id', 'gem-mode-menu');
  menu.setAttribute('role', 'menu');

  let highClicks = 0;
  for (const [label, checked] of [['Low', 'true'], ['Medium', 'false'], ['High', 'false']]) {
    const item = env.document.createElement('gem-menu-item');
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', checked);
    const lbl = env.document.createElement('span');
    lbl.className = 'label';
    lbl.textContent = label;
    item.appendChild(lbl);
    if (label === 'High') {
      item.addEventListener('click', () => {
        highClicks += 1;
        item.setAttribute('aria-checked', 'true');
        modeBtn.setAttribute('aria-label', 'Open mode picker, currently Neon High');
        modeBtn.textContent = 'Neon High';
        modeBtn.setAttribute('aria-expanded', 'false');
      });
    }
    menu.appendChild(item);
  }

  modeBtn.addEventListener('click', () => {
    modeBtn.setAttribute('aria-expanded', 'true');
    if (!menu.parentNode) env.document.body.appendChild(menu);
  });
  env.document.body.appendChild(modeBtn);

  const triggered = env.hookApi.ensureHighThinkingLevel();
  assert.equal(triggered, true);
  await new Promise((r) => setTimeout(r, 260));
  assert.equal(highClicks, 1, 'High option clicked once');

  // If user manually switches back to Low in the same conversation & model, should NOT fight them
  modeBtn.setAttribute('aria-label', 'Open mode picker, currently Neon');
  modeBtn.textContent = 'Neon';
  const secondTrigger = env.hookApi.ensureHighThinkingLevel();
  assert.equal(secondTrigger, false, 'respects manual override within same conversation/model');
});

test('supports React/Base-UI Island submenu Auto High (no data-mode-id, concatenated HighExtra thorough) and Chat vs Task tabs/Remy pills', async () => {
  const env = createMiniDOM({
    href: 'https://gemini.google.com/app',
  });

  // 1. React/Base-UI Conversation mode tablist (Chat vs Task)
  const tablist = env.document.createElement('div');
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute('aria-label', 'Conversation mode');

  const chatTab = env.document.createElement('button');
  chatTab.setAttribute('role', 'tab');
  chatTab.setAttribute('aria-selected', 'false');
  chatTab.setAttribute('jslog', '370079;track:impression,generic_click');
  chatTab.textContent = 'Chat';

  const taskTab = env.document.createElement('button');
  taskTab.setAttribute('role', 'tab');
  taskTab.setAttribute('aria-selected', 'true');
  taskTab.setAttribute('data-active', '');
  taskTab.setAttribute('jslog', '370080;track:impression,generic_click');
  taskTab.textContent = 'Task';

  tablist.appendChild(chatTab);
  tablist.appendChild(taskTab);
  env.document.body.appendChild(tablist);

  assert.equal(env.hookApi.getWorkspaceMode(), 'task', 'detects React/Base-UI Task tab');

  // Mode button on Helium React/Base-UI ("Carbon keyboard_arrow_down", Selected model: Carbon)
  const modeBtn = env.document.createElement('button');
  modeBtn.id = 'base-ui-_r_7n_';
  modeBtn.setAttribute('data-test-id', 'bard-mode-menu-button');
  modeBtn.setAttribute('aria-label', 'Selected model: Carbon');
  modeBtn.setAttribute('aria-expanded', 'false');
  modeBtn.textContent = 'Carbon keyboard_arrow_down';
  modeBtn._rect = { left: 1057, top: 333, right: 1156, bottom: 369, width: 99, height: 36 };
  env.document.body.appendChild(modeBtn);

  // In Task mode, Auto High must NOT trigger
  assert.equal(env.hookApi.ensureHighThinkingLevel(), false, 'skips Auto High in Task mode');

  // 2. Switch to Chat tab on /app
  taskTab.setAttribute('aria-selected', 'false');
  taskTab.removeAttribute('data-active');
  chatTab.setAttribute('aria-selected', 'true');
  chatTab.setAttribute('data-active', '');
  assert.equal(env.hookApi.getWorkspaceMode(), 'chat', 'detects React/Base-UI Chat tab');

  // Root menu has 4 model options WITHOUT data-mode-id (only data-test-id="bard-mode-option-*") + Thinking level submenu trigger
  const rootMenu = env.document.createElement('div');
  rootMenu.id = '_r_7l_';
  rootMenu.setAttribute('role', 'menu');
  rootMenu.setAttribute('aria-labelledby', 'base-ui-_r_7n_');

  for (const [id, text, checked] of [
    ['8c46e95b1a07cecc', 'Auto Adapts to your needs', 'false'],
    ['56fdd199312815e2', 'Everyday help 4 Hydrogen', 'false'],
    ['e6fa609c3fa255c0', 'Deeper analysis 4 Neon', 'false'],
    ['95a4c0abcba24364', 'check_small Code & complex work 4 Carbon', 'true'],
  ]) {
    const opt = env.document.createElement('div');
    opt.setAttribute('role', 'menuitemradio');
    opt.setAttribute('data-test-id', `bard-mode-option-${id}`);
    opt.setAttribute('aria-checked', checked);
    opt.textContent = text;
    rootMenu.appendChild(opt);
  }

  const subTrigger = env.document.createElement('div');
  subTrigger.setAttribute('role', 'menuitem');
  subTrigger.setAttribute('aria-haspopup', 'menu');
  subTrigger.setAttribute('aria-expanded', 'false');
  subTrigger.setAttribute('jslog', '323337;track:impression,generic_click');
  subTrigger.textContent = 'Thinking level Low keyboard_arrow_right';
  rootMenu.appendChild(subTrigger);

  const subMenu = env.document.createElement('div');
  subMenu.id = '_r_9h_';
  subMenu.setAttribute('role', 'menu');
  let highSubClicks = 0;
  for (const [concatText, checked, isHigh] of [
    ['check_smallLowFast and efficient', 'true', false],
    ['MediumBalanced depth', 'false', false],
    ['HighExtra thorough', 'false', true],
  ]) {
    const r = env.document.createElement('div');
    r.setAttribute('role', 'menuitemradio');
    r.setAttribute('aria-checked', checked);
    r.textContent = concatText;
    if (isHigh) {
      r.addEventListener('click', () => {
        highSubClicks += 1;
        r.setAttribute('aria-checked', 'true');
        modeBtn.setAttribute('aria-label', 'Selected model: Carbon High');
        modeBtn.textContent = 'Carbon High keyboard_arrow_down';
        modeBtn.setAttribute('aria-expanded', 'false');
      });
    }
    subMenu.appendChild(r);
  }

  subTrigger.addEventListener('click', () => {
    subTrigger.setAttribute('aria-expanded', 'true');
    if (!subMenu.parentElement) env.document.body.appendChild(subMenu);
  });

  modeBtn.addEventListener('click', () => {
    modeBtn.setAttribute('aria-expanded', 'true');
    if (!rootMenu.parentElement) env.document.body.appendChild(rootMenu);
  });

  const started = env.hookApi.ensureHighThinkingLevel();
  assert.equal(started, true, 'starts Auto High on React/Base-UI Chat');
  await new Promise((r) => setTimeout(r, 260));
  assert.equal(highSubClicks, 1, 'opens Thinking level submenu and clicks HighExtra thorough');
  assert.equal(modeBtn.getAttribute('aria-label'), 'Selected model: Carbon High');
});

test('detects existing Task conversations via Remy VM/plan controls and excludes spark-thinking-steps from Markdown export', () => {
  const env = createMiniDOM({
    href: 'https://gemini.google.com/app/c919fcece40da601',
  });

  // Initially without Remy controls -> Chat
  assert.equal(env.hookApi.getWorkspaceMode(), 'chat');

  // Add Remy VM button ("computer Computer") as seen on React/Base-UI existing Task conversations
  const vmBtn = env.document.createElement('button');
  vmBtn.setAttribute('data-test-id', 'remy-vm-command-execution-button');
  vmBtn.textContent = 'computer Computer';
  vmBtn._rect = { left: 1253, top: 20, right: 1351, bottom: 44, width: 98, height: 24 };
  env.document.body.appendChild(vmBtn);

  assert.equal(env.hookApi.getWorkspaceMode(), 'task', 'detects existing Task via remy-vm-command-execution-button');

  // Add React/Base-UI user turn + model response with spark-thinking-steps
  const uq = env.document.createElement('section');
  uq.setAttribute('data-test-id', 'user-query');
  const promptContent = env.document.createElement('div');
  promptContent.setAttribute('data-testid', 'user-prompt-content');
  promptContent.textContent = 'Check build status';
  const actions = env.document.createElement('div');
  actions.setAttribute('data-testid', 'user-turn-actions');
  actions.textContent = 'content_copy edit';
  uq.appendChild(promptContent);
  uq.appendChild(actions);
  env.scroller.appendChild(uq);

  const mr = env.document.createElement('section');
  mr.setAttribute('data-test-id', 'model-response');
  const sparkSteps = env.document.createElement('div');
  sparkSteps.setAttribute('data-testid', 'spark-thinking-steps');
  sparkSteps.textContent = 'buildExecutor Compiling your Android build outputs';
  const bodyHost = env.document.createElement('div');
  bodyHost.setAttribute('data-model-response-turn-id', 'r_123');
  const p = env.document.createElement('p');
  p.textContent = 'All builds passed cleanly.';
  bodyHost.appendChild(p);
  mr.appendChild(sparkSteps);
  mr.appendChild(bodyHost);
  env.scroller.appendChild(mr);

  const md = env.hookApi.buildConversationMarkdown();
  assert.match(md, /- Mode: Task/);
  assert.match(md, /## User\n\nCheck build status/);
  assert.match(md, /## Gemini\n\nAll builds passed cleanly\./);
  assert.doesNotMatch(md, /buildExecutor/);
  assert.doesNotMatch(md, /content_copy/);
});

test('re-applies Auto High when switching models while respecting trusted manual Low/Medium overrides', async () => {
  const env = createMiniDOM({
    href: 'https://gemini.google.com/app',
  });

  const modeBtn = env.document.createElement('button');
  modeBtn.id = 'base-ui-mode-btn';
  modeBtn.setAttribute('data-test-id', 'bard-mode-menu-button');
  modeBtn.setAttribute('aria-label', 'Selected model: Carbon');
  modeBtn.setAttribute('aria-expanded', 'false');
  modeBtn.textContent = 'Carbon keyboard_arrow_down';
  modeBtn._rect = { left: 1057, top: 333, right: 1156, bottom: 369, width: 99, height: 36 };
  env.document.body.appendChild(modeBtn);

  const rootMenu = env.document.createElement('div');
  rootMenu.setAttribute('role', 'menu');
  rootMenu.setAttribute('aria-labelledby', 'base-ui-mode-btn');

  const neonOpt = env.document.createElement('div');
  neonOpt.setAttribute('role', 'menuitemradio');
  neonOpt.setAttribute('data-test-id', 'bard-mode-option-e6fa609c3fa255c0');
  neonOpt.textContent = 'Deeper analysis 4 Neon';

  const carbonOpt = env.document.createElement('div');
  carbonOpt.setAttribute('role', 'menuitemradio');
  carbonOpt.setAttribute('data-test-id', 'bard-mode-option-95a4c0abcba24364');
  carbonOpt.textContent = 'Code & complex work 4 Carbon';

  const lowRadio = env.document.createElement('div');
  lowRadio.setAttribute('role', 'menuitemradio');
  lowRadio.textContent = 'LowFast and efficient';

  const highRadio = env.document.createElement('div');
  highRadio.setAttribute('role', 'menuitemradio');
  highRadio.textContent = 'HighExtra thorough';

  let highClicks = 0;
  let currentModel = 'Carbon';
  highRadio.addEventListener('click', () => {
    highClicks += 1;
    highRadio.setAttribute('aria-checked', 'true');
    lowRadio.setAttribute('aria-checked', 'false');
    modeBtn.setAttribute('aria-label', `Selected model: ${currentModel} High`);
    modeBtn.textContent = `${currentModel} High keyboard_arrow_down`;
    modeBtn.setAttribute('aria-expanded', 'false');
  });

  rootMenu.appendChild(neonOpt);
  rootMenu.appendChild(carbonOpt);
  rootMenu.appendChild(lowRadio);
  rootMenu.appendChild(highRadio);

  modeBtn.addEventListener('click', () => {
    modeBtn.setAttribute('aria-expanded', 'true');
    if (!rootMenu.parentElement) env.document.body.appendChild(rootMenu);
  });

  // Initial Carbon (Low) -> Carbon High
  assert.equal(env.hookApi.ensureHighThinkingLevel(), true);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(highClicks, 1);

  // User manually clicks Low (isTrusted: true) -> sets Carbon back to Low and locks override
  lowRadio.setAttribute('aria-checked', 'true');
  highRadio.setAttribute('aria-checked', 'false');
  modeBtn.setAttribute('aria-label', 'Selected model: Carbon');
  modeBtn.textContent = 'Carbon keyboard_arrow_down';
  env.document.dispatch('click', { target: lowRadio, isTrusted: true });

  await new Promise((r) => setTimeout(r, 500));
  assert.equal(env.hookApi.ensureHighThinkingLevel(), false, 'manual Low override respected');
  assert.equal(highClicks, 1);

  // User switches model to Neon (isTrusted: true), which resets thinking level to Low -> Auto High upgrades Neon to High!
  currentModel = 'Neon';
  lowRadio.setAttribute('aria-checked', 'true');
  highRadio.setAttribute('aria-checked', 'false');
  modeBtn.setAttribute('aria-label', 'Selected model: Neon');
  modeBtn.textContent = 'Neon keyboard_arrow_down';
  env.document.dispatch('click', { target: neonOpt, isTrusted: true });

  await new Promise((r) => setTimeout(r, 420));
  assert.equal(highClicks, 2, 'switching model automatically upgrades new model to High');
  assert.equal(modeBtn.getAttribute('aria-label'), 'Selected model: Neon High');
});

test('mounts Sidebar Projects above conversations on React/Base-UI, supports CRUD/move semantics, menu injection, dots, and JSON export/import', () => {
  const env = createMiniDOM({
    href: 'https://gemini.google.com/app/c919fcece40da601',
  });

  // Build React/Base-UI Island sidebar structure
  const aside = env.document.createElement('aside');
  aside.setAttribute('data-test-id', 'side-nav');
  aside._rect = { left: 0, top: 0, right: 288, bottom: 800, width: 288, height: 800 };

  const nav = env.document.createElement('nav');
  nav.setAttribute('aria-label', 'Navigation');
  const scrollBody = env.document.createElement('div');
  const allWrap = env.document.createElement('div');
  const allSection = env.document.createElement('section');

  const convRow = env.document.createElement('div');
  convRow.setAttribute('data-test-id', 'conversation');
  const convLink = env.document.createElement('a');
  convLink.setAttribute('href', '/app/c919fcece40da601');
  convLink.setAttribute('data-conversation-id', 'c_c919fcece40da601');
  convLink.textContent = 'Conduit 项目阶段四修复';
  convRow.appendChild(convLink);
  allSection.appendChild(convRow);
  allWrap.appendChild(allSection);
  scrollBody.appendChild(allWrap);
  nav.appendChild(scrollBody);
  aside.appendChild(nav);
  env.document.body.appendChild(aside);

  assert.equal(env.hookApi.mountProjectsSection(), true, 'mounts Projects section');
  const projSection = env.document.getElementById('gxu-projects-section');
  assert.ok(projSection, 'Projects section created');
  assert.equal(projSection.parentElement, scrollBody, 'inserted into sidebar scroll container');
  assert.equal(projSection.nextElementSibling, allWrap, 'positioned directly above All conversations section');

  // Create two projects and assign conversation (move semantics)
  const p1 = env.hookApi.createProject('Conduit', '#4c8df6');
  const p2 = env.hookApi.createProject('VPS', '#34a853');
  assert.ok(p1 && p2);

  env.hookApi.assignConversationToProject(p1.id, {
    convId: 'c919fcece40da601',
    title: 'Conduit 项目阶段四修复',
  });
  assert.equal(env.hookApi.findProjectByConversation('c919fcece40da601')?.id, p1.id);
  assert.equal(projSection.querySelector('.gxu-proj-chat-dot'), null, 'keeps upstream removal of project-chat dots');
  assert.equal(convLink.getAttribute('data-gxu-proj-dot'), null, 'keeps All conversation rows free of legacy dot bars');
  assert.equal(convLink.querySelector('.gxu-conv-project-dot'), null, 'never appends legacy colored dot inside conversation link');
  assert.ok(convLink.querySelector('.gxu-all-proj-icon'), 'renders project icon next to assigned conversation title in All');
  assert.ok(env.document.getElementById('gxu-proj-new-row'), 'renders native + New project pill row above folders');

  // Moving to p2 automatically removes from p1
  env.hookApi.assignConversationToProject(p2.id, {
    convId: 'c919fcece40da601',
    title: 'Conduit 项目阶段四修复',
  });
  assert.equal(env.hookApi.findProjectByConversation('c919fcece40da601')?.id, p2.id);

  // Any legacy dot attributes on native links are stripped cleanly and project icon is synced
  const replacementLink = env.document.createElement('a');
  replacementLink.setAttribute('href', '/app/c919fcece40da601');
  replacementLink.setAttribute('data-conversation-id', 'c_c919fcece40da601');
  replacementLink.setAttribute('data-gxu-proj-dot', 'true');
  convRow.removeChild(convLink);
  convRow.appendChild(replacementLink);
  env.hookApi.syncNativeConversationDots();
  assert.equal(replacementLink.getAttribute('data-gxu-proj-dot'), null);
  assert.equal(
    replacementLink.querySelector('.gxu-all-proj-icon')?.getAttribute('data-gxu-all-proj-icon'),
    p2.id,
    'syncs project icon onto replaced All conversation link',
  );

  // Inject single-line "Add to project" + "Remove from VPS" into sidebar conversation menu
  env.document.dispatch('pointerdown', { target: convRow });
  const sidebarMenu = env.document.createElement('div');
  sidebarMenu.setAttribute('role', 'menu');
  sidebarMenu._rect = { left: 252, top: 435, right: 444, bottom: 592, width: 192, height: 157 };
  for (const label of ['Share', 'Pin', 'Rename', 'Delete']) {
    const item = env.document.createElement('div');
    item.setAttribute('role', 'menuitem');
    item.textContent = label;
    item.setAttribute('aria-labelledby', 'native-label');
    sidebarMenu.appendChild(item);
  }
  env.document.body.appendChild(sidebarMenu);

  env.hookApi.syncMenuProjectItem();
  const injected = sidebarMenu.querySelector('#gxu-menu-project-item');
  const injectedRemove = sidebarMenu.querySelector('#gxu-menu-project-remove');
  assert.ok(injected, 'Add to project item injected into sidebar conversation menu');
  assert.equal(injected.querySelector('.gxu-native-menu-label').textContent, 'Add to project');
  assert.equal(injected.getAttribute('aria-label'), 'Add to project');
  assert.equal(injected.getAttribute('aria-labelledby'), null);
  assert.ok(injected.querySelector('.gxu-submenu-arrow'), 'renders right submenu arrow indicator');
  assert.ok(injectedRemove, 'Remove from project item injected when conversation is assigned');
  assert.equal(injectedRemove.getAttribute('aria-label'), 'Remove from VPS');

  // Hovering injected item opens cascading submenu directly next to the parent menu
  injected.dispatch('mouseenter');
  const picker = env.document.getElementById('gxu-project-picker');
  assert.equal(picker.getAttribute('data-open'), 'true', 'hover opens cascading project submenu');
  assert.equal(picker.getAttribute('data-submenu'), 'true', 'marked as submenu');

  // Export & re-import JSON backup after deleting projects
  const exported = env.hookApi.exportProjectsJson();
  env.hookApi.deleteProject(p1.id);
  env.hookApi.deleteProject(p2.id);
  assert.equal(env.hookApi.findProjectByConversation('c919fcece40da601'), null);
  assert.equal(env.hookApi.importProjectsJson(exported), true);
  assert.equal(env.hookApi.findProjectByConversation('c919fcece40da601')?.name, 'VPS');
});

function setExportTurns(env, numbers, repeated = false) {
  const nodes = numbers.map((number) => {
    const turn = env.document.createElement('user-query');
    turn.id = `message-${number}`;
    const line = env.document.createElement('p');
    line.className = 'query-text-line';
    line.textContent = repeated && (number === 7 || number === 8) ? 'Repeated prompt' : `Turn ${number}`;
    turn.appendChild(line);
    return turn;
  });
  env.scroller.replaceChildren(...nodes);
}

function exportedUserTexts(markdown) {
  return [...markdown.matchAll(/## User\n\n([^\n]+)/g)].map((match) => match[1]);
}

test('exports asynchronously loaded history in order and restores scroll position', async () => {
  const env = createMiniDOM();
  const scroller = env.scroller;
  scroller.clientHeight = 400;
  scroller.scrollHeight = 900;
  scroller.scrollTop = 200;
  let first = 12;
  let pending = false;
  const render = () => setExportTurns(env, Array.from({ length: 21 - first }, (_, i) => first + i));
  render();
  scroller.addEventListener('scroll', () => {
    if (scroller.scrollTop !== 0 || first === 1 || pending) return;
    pending = true;
    setTimeout(() => {
      first = first === 12 ? 6 : 1;
      scroller.scrollHeight = (21 - first) * 100;
      scroller.scrollTop = 100;
      render();
      pending = false;
    }, 3);
  });
  const result = await env.hookApi.exportConversationMarkdown({ interval: 5, idlePolls: 2, timeout: 5000 });
  assert.ok(result);
  assert.deepEqual(exportedUserTexts(result.markdown), Array.from({ length: 20 }, (_, i) => `Turn ${i + 1}`));
  assert.equal(scroller.scrollTop, 200);
});

test('exports a retained 96,584px chat with a fractional bottom and small height jitter without a sweep', async () => {
  const env = createMiniDOM();
  const scroller = env.scroller;
  scroller.clientHeight = 927;
  scroller.scrollTop = 95656.796875;
  let reads = 0;
  Object.defineProperty(scroller, 'scrollHeight', { get: () => 96584 + (reads++ % 2) });
  setExportTurns(env, [39, 40, 41]);
  const scrolls = [];
  scroller.addEventListener('scroll', () => {
    scrolls.push(scroller.scrollTop);
    if (scroller.scrollTop === 0 && scroller.children.length < 41) {
      setExportTurns(env, Array.from({ length: 41 }, (_, index) => index + 1));
      scroller.children[0].firstChild.textContent = 'Turn 1 (hydrating)';
    }
    if (scroller.scrollTop > 95000) {
      scroller.scrollTop = 95656.796875;
      scroller.children[0].firstChild.textContent = 'Turn 1';
    }
  });
  const result = await env.hookApi.exportConversationMarkdown({ interval: 3, idlePolls: 2, timeout: 3000 });
  assert.ok(result);
  assert.deepEqual(exportedUserTexts(result.markdown), Array.from({ length: 41 }, (_, index) => 'Turn ' + (index + 1)));
  assert.ok(scrolls.length < 20, 'only top probes, one bottom jump and restoration');
  assert.equal(scroller.scrollTop, 95656.796875);
});

test('renews the inactivity timer while older messages arrive and bounds layout-only churn', async () => {
  const errors = [];
  const env = createMiniDOM({ consoleImpl: { ...console, error: (...args) => errors.push(args.at(-1)?.message) } });
  const scroller = env.scroller;
  scroller.clientHeight = 400;
  scroller.scrollHeight = 900;
  scroller.scrollTop = 200;
  setExportTurns(env, [4]);
  const spinner = env.document.createElement('mat-spinner');
  const loaded = [];
  scroller.addEventListener('scroll', () => {
    if (scroller.scrollTop !== 0 || loaded.length) return;
    loaded.push(4);
    scroller.parentElement.appendChild(spinner);
    for (const [delay, first] of [[50, 3], [100, 2], [150, 1]]) {
      setTimeout(() => {
        loaded.push(first);
        setExportTurns(env, Array.from({ length: 5 - first }, (_, index) => first + index));
        if (first === 1) spinner.remove();
      }, delay);
    }
  });
  const result = await env.hookApi.exportConversationMarkdown({ interval: 3, idlePolls: 1, timeout: 125 });
  assert.ok(result, 'message arrival extends the original 125 ms deadline');
  assert.deepEqual(exportedUserTexts(result.markdown), ['Turn 1', 'Turn 2', 'Turn 3', 'Turn 4']);
  assert.equal(scroller.scrollTop, 200);

  let reads = 0;
  Object.defineProperty(scroller, 'scrollHeight', { get: () => 900 + (reads++ % 2) * 6 });
  let guard;
  try {
    const result = await Promise.race([
      env.hookApi.exportConversationMarkdown({ interval: 3, idlePolls: 1, timeout: 90 }),
      new Promise((_, reject) => { guard = setTimeout(() => reject(new Error('Layout jitter kept export alive')), 500); }),
    ]);
    assert.ok(result && result.partial === true, 'exports already-loaded turns on layout-churn timeout instead of discarding');
    assert.equal(result.reason, 'Conversation loading timed out');
    assert.equal(exportedUserTexts(result.markdown).length, 4);
    assert.equal(scroller.scrollTop, 200);
  } finally {
    clearTimeout(guard);
    Object.defineProperty(scroller, 'scrollHeight', { value: 900 });
  }
});

test('exports recycled virtual windows including repeated messages and restores bottom', async () => {
  const env = createMiniDOM();
  const scroller = env.scroller;
  scroller.clientHeight = 400;
  scroller.scrollHeight = 2000;
  scroller.scrollTop = 1600;
  const render = () => {
    const start = Math.min(16, Math.floor(scroller.scrollTop / 100) + 1);
    setExportTurns(env, Array.from({ length: 5 }, (_, i) => start + i), true);
  };
  render();
  scroller.addEventListener('scroll', () => setTimeout(render, 2));
  const result = await env.hookApi.exportConversationMarkdown({ interval: 5, idlePolls: 2, timeout: 5000 });
  assert.ok(result);
  const expected = Array.from({ length: 20 }, (_, i) => i === 6 || i === 7 ? 'Repeated prompt' : `Turn ${i + 1}`);
  assert.deepEqual(exportedUserTexts(result.markdown), expected);
  assert.equal(scroller.scrollTop, 1600);
});

test('rejects overlapping export requests and reports missing window overlap', async () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/abc?hl=zh-CN' });
  const scroller = env.scroller;
  scroller.clientHeight = 400;
  scroller.scrollHeight = 800;
  scroller.scrollTop = 200;
  setExportTurns(env, [5, 6]);
  scroller.addEventListener('scroll', () => {
    if (scroller.scrollTop === 0) setExportTurns(env, [1, 2]);
    else setExportTurns(env, [5, 6]);
  });
  const first = env.hookApi.exportConversationMarkdown({ interval: 2, idlePolls: 1, timeout: 2000 });
  assert.equal(await env.hookApi.exportConversationMarkdown({ interval: 2, idlePolls: 1 }), null);
  const result = await first;
  assert.ok(result && result.partial === true, 'falls back to exporting already-loaded turns instead of aborting');
  assert.equal(exportedUserTexts(result.markdown).length, 2);
  assert.equal(scroller.scrollTop, 200);
  assert.ok(env.document.body.children.some((element) => element.getAttribute('data-state') === 'warn'));
});

test('falls back to visible messages without a scroller and reads ancestor turn IDs', async () => {
  const env = createMiniDOM();
  env.scroller.className = '';
  env.scroller.id = '';
  const wrapper = env.document.createElement('div');
  wrapper.setAttribute('data-turn-id', 'turn-ancestor-1');
  const turn = env.document.createElement('user-query');
  const line = env.document.createElement('p');
  line.className = 'query-text-line';
  line.textContent = 'Short chat prompt';
  turn.appendChild(line);
  wrapper.appendChild(turn);
  env.scroller.replaceChildren(wrapper);

  const collected = env.hookApi.collectConversationMessages();
  assert.equal(collected.length, 1);
  assert.equal(collected[0].id, 'turn-ancestor-1');

  const result = await env.hookApi.exportConversationMarkdown({ interval: 2, idlePolls: 1 });
  assert.ok(result);
  assert.deepEqual(exportedUserTexts(result.markdown), ['Short chat prompt']);
});


test('selects the inner scrollable conversation instead of its non-scrollable wrapper', async () => {
  const env = createMiniDOM();
  const inner = env.document.createElement('infinite-scroller');
  inner.className = 'chat-history';
  inner._overflowY = 'auto';
  inner.clientHeight = 400;
  inner.scrollHeight = 900;
  inner.scrollTop = 200;
  env.scroller._overflowY = 'hidden';
  env.scroller.clientHeight = 400;
  env.scroller.scrollHeight = 400;
  env.scroller.appendChild(inner);
  // Populate the inner element directly so the outer wrapper remains intact.
  const populate = (first) => {
    const nodes = Array.from({ length: 21 - first }, (_, i) => {
      const turn = env.document.createElement('user-query');
      turn.id = 'inner-' + (first + i);
      const line = env.document.createElement('p');
      line.className = 'query-text-line';
      line.textContent = 'Turn ' + (first + i);
      turn.appendChild(line);
      return turn;
    });
    inner.replaceChildren(...nodes);
  };
  populate(12);
  let loaded = false;
  inner.addEventListener('scroll', () => {
    if (inner.scrollTop !== 0 || loaded) return;
    loaded = true;
    setTimeout(() => { populate(1); inner.scrollHeight = 2000; }, 3);
  });
  const result = await env.hookApi.exportConversationMarkdown({ interval: 5, idlePolls: 2, timeout: 5000 });
  assert.ok(result);
  assert.deepEqual(exportedUserTexts(result.markdown), Array.from({ length: 20 }, (_, i) => 'Turn ' + (i + 1)));
  assert.equal(inner.scrollTop, 200);
});

test('nudges and wheels at the top and waits for a sibling loading indicator', async () => {
  const env = createMiniDOM();
  const scroller = env.scroller;
  scroller.clientHeight = 400;
  scroller.scrollHeight = 900;
  scroller.scrollTop = 0;
  setExportTurns(env, [6, 7, 8, 9, 10]);
  const spinner = env.document.createElement('mat-spinner');
  let nudged = false;
  let triggered = false;
  let sawWheel = false;
  let spinnerRemoved = false;
  scroller.addEventListener('scroll', () => {
    if (scroller.scrollTop > 0) nudged = true;
    if (scroller.scrollTop !== 0 || !nudged || triggered) return;
    triggered = true;
    scroller.parentElement.appendChild(spinner);
    setTimeout(() => {
      setExportTurns(env, Array.from({ length: 10 }, (_, i) => i + 1));
      scroller.scrollHeight = 1200;
      spinner.remove();
      spinnerRemoved = true;
    }, 60);
  });
  scroller.addEventListener('wheel', (event) => { if (event.deltaY === -600) sawWheel = true; });
  const result = await env.hookApi.exportConversationMarkdown({ interval: 5, idlePolls: 2, timeout: 5000 });
  assert.ok(result);
  assert.ok(nudged && sawWheel && spinnerRemoved);
  assert.deepEqual(exportedUserTexts(result.markdown), Array.from({ length: 10 }, (_, i) => 'Turn ' + (i + 1)));
  assert.equal(scroller.scrollTop, 0);
});

test('exports repeated ID-less messages from a complete non-virtualized DOM', async () => {
  const env = createMiniDOM();
  const scroller = env.scroller;
  scroller.clientHeight = 400;
  scroller.scrollHeight = 1000;
  scroller.scrollTop = 100;
  setExportTurns(env, [1, 2, 3, 4, 5, 6, 7, 8], true);
  for (const turn of scroller.children) turn.id = '';
  const result = await env.hookApi.exportConversationMarkdown({ interval: 5, idlePolls: 2, timeout: 5000 });
  assert.ok(result);
  assert.deepEqual(exportedUserTexts(result.markdown), ['Turn 1', 'Turn 2', 'Turn 3', 'Turn 4', 'Turn 5', 'Turn 6', 'Repeated prompt', 'Repeated prompt']);
  assert.equal(scroller.scrollTop, 100);
});

test('sidenav-island-host renders pure 960x960 SVG icons, toggles Replace Notebooks cleanly, and never reparents on hover', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/app/d542274c7c5d40e8' });

  // Build authentic <sidenav-island-host> hierarchy with wrapped Notebooks + All sections
  const islandHost = env.document.createElement('sidenav-island-host');
  islandHost._rect = { left: 0, top: 0, right: 280, bottom: 900, width: 280, height: 900 };
  const islandRoot = env.document.createElement('div');
  islandRoot.className = 'sidenav-island-root';
  const multiCol = env.document.createElement('div');

  const nbOuter = env.document.createElement('div');
  nbOuter.className = 'xrvj5dj';
  const nbInner = env.document.createElement('div');
  nbInner.className = 'x7giv3';
  const nbSec = env.document.createElement('section');
  const nbHead = env.document.createElement('header');
  nbHead.textContent = 'Notebooks';
  nbSec.appendChild(nbHead);
  nbInner.appendChild(nbSec);
  nbOuter.appendChild(nbInner);

  const allOuter = env.document.createElement('div');
  allOuter.className = 'xrvj5dj';
  const allInner = env.document.createElement('div');
  allInner.className = 'x7giv3';
  const allSec = env.document.createElement('section');
  const allHead = env.document.createElement('header');
  allHead.textContent = 'All';
  const convLink = env.document.createElement('a');
  convLink.setAttribute('data-test-id', 'conversation');
  convLink.setAttribute('href', '/app/d542274c7c5d40e8');
  convLink.textContent = 'Current Chat';
  allSec.appendChild(allHead);
  allSec.appendChild(convLink);
  allInner.appendChild(allSec);
  allOuter.appendChild(allInner);

  multiCol.appendChild(nbOuter);
  multiCol.appendChild(allOuter);
  islandRoot.appendChild(multiCol);
  islandHost.appendChild(islandRoot);
  env.sidenav.replaceChildren(islandHost);

  // Create projects using icons that previously leaked ligatures (desktop, server, sparkle, science)
  const p1 = env.hookApi.createProject('Windows manage', '#8ab4f8', 'desktop');
  const p2 = env.hookApi.createProject('VPS', '#81c995', 'server');
  env.hookApi.createProject('Gemini & AI Agents', '#c58af9', 'sparkle');
  env.hookApi.createProject('AI API & Studio', '#fdd663', 'science');
  env.hookApi.assignConversationToProject(p1.id, { convId: 'd542274c7c5d40e8', title: 'Current Chat' });
  env.hookApi.assignConversationToProject(p2.id, { convId: 'abc123456', title: 'VPS Setup' });

  env.hookApi.mountProjectsSection();
  const projSec = env.document.getElementById('gxu-projects-section');
  assert.ok(projSec, 'mounts #gxu-projects-section inside sidenav-island-host');

  // 1. Verify ALL folder icons are pure 960x960 SVGs with zero text ligature leakage
  const folderIcons = projSec.querySelectorAll('.gxu-proj-folder-icon svg');
  assert.equal(folderIcons.length, 4, 'renders 4 inline SVG project icons');
  for (const svgEl of folderIcons) {
    assert.equal(svgEl.getAttribute('viewBox'), '0 0 960 960');
  }
  assert.doesNotMatch(projSec.textContent, /DESKTOP_WINDOWS|AUTO_AWESOME|SCIENCE|DNS/);

  // 2. Replace Notebooks = ON (default): Notebooks wrapper hidden, Projects first
  assert.equal(env.hookApi.isReplaceNotebooksEnabled(), true);
  assert.equal(nbSec.getAttribute('data-gxu-nb-hidden'), 'true');
  assert.equal(nbOuter.getAttribute('data-gxu-nb-hidden'), 'true');
  assert.deepEqual(multiCol.children, [projSec, nbOuter, allOuter]);

  // 3. Uncheck Replace Notebooks -> OFF: Notebooks wrapper restored at top, Projects moves BETWEEN Notebooks and All!
  env.hookApi.setReplaceNotebooksEnabled(false);
  assert.equal(env.hookApi.isReplaceNotebooksEnabled(), false);
  assert.equal(nbSec.getAttribute('data-gxu-nb-hidden'), null);
  assert.equal(nbOuter.getAttribute('data-gxu-nb-hidden'), null);
  assert.deepEqual(multiCol.children, [nbOuter, projSec, allOuter], 'orders Notebooks -> Projects -> All when Replace Notebooks is OFF');

  // 4. Repeated syncs (e.g. on hover) must do ZERO insertBefore calls (no hover teardown / flicker!)
  let insertBeforeCalls = 0;
  const origInsertBefore = multiCol.insertBefore.bind(multiCol);
  multiCol.insertBefore = (...args) => {
    insertBeforeCalls += 1;
    return origInsertBefore(...args);
  };
  env.hookApi.mountProjectsSection();
  env.hookApi.mountProjectsSection();
  assert.equal(insertBeforeCalls, 0, 'never calls insertBefore when Projects is already in place');

  // 5. Re-enable Replace Notebooks -> ON: Notebooks hidden again, Projects back above nbOuter
  env.hookApi.setReplaceNotebooksEnabled(true);
  assert.equal(nbOuter.getAttribute('data-gxu-nb-hidden'), 'true');
  assert.deepEqual(multiCol.children, [projSec, nbOuter, allOuter]);

  // 6. Base-UI tooltip portal mutations are ignored by hasExternalMutation
  const tooltipPortal = env.document.createElement('div');
  tooltipPortal.setAttribute('data-base-ui-portal', '');
  const tip = env.document.createElement('div');
  tip.setAttribute('role', 'tooltip');
  tooltipPortal.appendChild(tip);
  env.document.body.appendChild(tooltipPortal);
  assert.equal(
    env.hookApi.hasExternalMutation([{ type: 'childList', target: env.document.body, addedNodes: [tooltipPortal], removedNodes: [] }]),
    false,
    'ignores Base-UI hover tooltip portal mutations'
  );

  // 7. Wide sidebar (392px) horizontally centers the quota card between profile text and Settings gear
  islandRoot.appendChild(env.footerRow);
  env.gearBtn._rect = { left: 360, top: 850, right: 392, bottom: 882, width: 32, height: 32 };
  env.profileBlock._rect = { left: 16, top: 846, right: 160, bottom: 886, width: 144, height: 40 };
  env.hookApi.mountQuotaWidget();
  const badge = env.document.getElementById('gxu-avatar-quota');
  const leftGap = badge._rect.left - env.profileBlock._rect.right;
  const rightGap = env.gearBtn._rect.left - badge._rect.right;
  assert.ok(Math.abs(leftGap - rightGap) <= 2, `centers horizontally: leftGap=${leftGap}, rightGap=${rightGap}`);
});

test('v1.9.0 ships 63 deduplicated Google Lumi vector icons covering Android, Windows, Terminal, VPS, Gateway, Proxy, Serverless, Deploy, and Memory', () => {
  const env = createMiniDOM();
  const icons = env.hookApi.PROJECT_ICONS;
  assert.equal(icons.length, 63);
  const keys = new Set(icons.map((i) => i.key));
  const paths = new Set(icons.map((i) => JSON.stringify(i.paths)));
  assert.equal(keys.size, 63, 'all 63 icon keys are unique');
  assert.equal(paths.size, 63, 'all 63 SVG vector paths are distinct with zero duplicates');
  for (const reqKey of ['android', 'windows', 'terminal', 'server', 'gateway', 'proxy', 'serverless', 'deploy', 'memory', 'brain', 'lan', 'vpn_key', 'extension']) {
    assert.ok(keys.has(reqKey), `missing required workflow icon: ${reqKey}`);
  }
  assert.equal(env.hookApi.resolveProjectIconKey('cloudflare'), 'serverless');
  assert.equal(env.hookApi.resolveProjectIconKey('vercel'), 'deploy');
  assert.equal(env.hookApi.resolveProjectIconKey('newapi'), 'gateway');
});

test('v2.0.1 deleteProject records tombstones so WebDAV merge never resurrects deleted projects', () => {
  const env = createMiniDOM();
  const oldProj = env.hookApi.createProject('Windows 端通用管理', '#4c8df6', 'windows');
  const keepProj = env.hookApi.createProject('Windows', '#4c8df6', 'windows');
  const staleSnapshot = JSON.parse(JSON.stringify(env.hookApi.loadProjectState()));

  assert.equal(env.hookApi.deleteProject(oldProj.id), true);
  const afterDelete = env.hookApi.loadProjectState();
  assert.deepEqual(Array.from(afterDelete.projects, (p) => p.name), ['Windows']);
  assert.ok(afterDelete.deletedProjects[oldProj.id] > 0);
  assert.ok(afterDelete.deletedProjects['name:windows 端通用管理'] > 0);

  // Merging stale remote must NOT resurrect deleted project
  const mergedLocal = env.hookApi.mergeProjectStates(afterDelete, staleSnapshot);
  assert.deepEqual(Array.from(mergedLocal.projects, (p) => p.name), ['Windows']);

  // Merging tombstoned remote into a stale client must purge old project
  const mergedStale = env.hookApi.mergeProjectStates(staleSnapshot, mergedLocal);
  assert.deepEqual(Array.from(mergedStale.projects, (p) => p.name), ['Windows']);
  assert.equal(mergedStale.projects[0].id, keepProj.id);
});

test('v2.0.2 Replace Notebooks hides div-wrapped Notebooks section even when notebook links use /app/ hrefs', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/app/d542274c7c5d40e8' });
  const islandHost = env.document.createElement('sidenav-island-host');
  islandHost._rect = { left: 0, top: 0, right: 280, bottom: 900, width: 280, height: 900 };
  const scroller = env.document.createElement('div');

  const topNav = env.document.createElement('div');
  const newChatBtn = env.document.createElement('a');
  newChatBtn.textContent = 'New chat';
  topNav.appendChild(newChatBtn);

  const nbDiv = env.document.createElement('div');
  const nbTitle = env.document.createElement('span');
  nbTitle.textContent = 'Notebooks';
  const nbNew = env.document.createElement('button');
  nbNew.textContent = 'New notebook';
  const nbLink = env.document.createElement('a');
  nbLink.setAttribute('href', '/app/nb_test_123');
  nbLink.textContent = 'test';
  nbDiv.appendChild(nbTitle);
  nbDiv.appendChild(nbNew);
  nbDiv.appendChild(nbLink);

  const allSec = env.document.createElement('section');
  const allHead = env.document.createElement('header');
  allHead.textContent = 'All';
  const convLink = env.document.createElement('a');
  convLink.setAttribute('data-test-id', 'conversation');
  convLink.setAttribute('href', '/app/d542274c7c5d40e8');
  convLink.textContent = 'Chat 1';
  allSec.appendChild(allHead);
  allSec.appendChild(convLink);

  scroller.appendChild(topNav);
  scroller.appendChild(nbDiv);
  scroller.appendChild(allSec);
  islandHost.appendChild(scroller);
  env.sidenav.replaceChildren(islandHost);

  env.hookApi.mountProjectsSection();
  assert.equal(env.hookApi.isReplaceNotebooksEnabled(), true);
  assert.equal(nbDiv.getAttribute('data-gxu-nb-hidden'), 'true', 'hides div-wrapped Notebooks section');
  assert.equal(topNav.getAttribute('data-gxu-nb-hidden'), null, 'never hides top New chat nav');
  assert.equal(allSec.getAttribute('data-gxu-nb-hidden'), null, 'never hides All conversations section');
});

test('v2.0.4 mounts Projects inside <main> -> <side-navigation-v2> -> <bard-sidenav> -> <sidenav-island-host> while never mounting inside <article> chat pane', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/app/d542274c7c5d40e8' });
  const outerMain = env.document.createElement('main');
  const sideNavV2 = env.document.createElement('side-navigation-v2');
  const bardSidenav = env.document.createElement('bard-sidenav');

  // Main chat pane inside bard-sidenav-content -> article containing user message mentioning "new notebook"
  const bardContent = env.document.createElement('bard-sidenav-content');
  const article = env.document.createElement('article');
  const chatTurnSec = env.document.createElement('section');
  chatTurnSec.textContent = '怎么还是有 new notebook, add to notebook';
  article.appendChild(chatTurnSec);
  bardContent.appendChild(article);

  const islandHost = env.document.createElement('sidenav-island-host');
  islandHost._rect = { left: 0, top: 0, right: 288, bottom: 746, width: 288, height: 746 };
  const multiCol = env.document.createElement('div');

  const nbOuter = env.document.createElement('div');
  const nbSec = env.document.createElement('section');
  const nbHdr = env.document.createElement('header');
  nbHdr.textContent = 'Notebookskeyboard_arrow_down';
  const nbNav = env.document.createElement('nav');
  nbNav.textContent = 'add_2New notebooknotebooktestmore_vert';
  nbSec.appendChild(nbHdr);
  nbSec.appendChild(nbNav);
  nbOuter.appendChild(nbSec);

  const allOuter = env.document.createElement('div');
  const allSec = env.document.createElement('section');
  const allHdr = env.document.createElement('header');
  allHdr.textContent = 'Allkeyboard_arrow_downfilter_alt';
  const conv = env.document.createElement('a');
  conv.setAttribute('data-test-id', 'conversation');
  conv.setAttribute('href', '/app/d542274c7c5d40e8');
  conv.textContent = 'Chat 1';
  allSec.appendChild(allHdr);
  allSec.appendChild(conv);
  allOuter.appendChild(allSec);

  multiCol.appendChild(nbOuter);
  multiCol.appendChild(allOuter);
  islandHost.appendChild(multiCol);
  bardSidenav.appendChild(islandHost);
  sideNavV2.appendChild(bardSidenav);
  sideNavV2.appendChild(bardContent);
  outerMain.appendChild(sideNavV2);
  env.sidenav.replaceChildren(outerMain);

  env.hookApi.mountProjectsSection();
  const projSec = env.document.getElementById('gxu-projects-section');
  assert.ok(projSec, 'creates #gxu-projects-section');
  assert.equal(projSec.getAttribute('data-hidden'), 'false', 'Projects is visible even when outer <main> wraps the entire app');
  assert.ok(islandHost.contains(projSec), 'Projects mounts inside sidenav-island-host, NEVER inside <article>');
  assert.equal(article.contains(projSec), false);
  assert.equal(nbOuter.getAttribute('data-gxu-nb-hidden'), 'true', 'hides Notebookskeyboard_arrow_down section wrapper');
  assert.equal(chatTurnSec.getAttribute('data-gxu-nb-hidden'), null, 'never hides chat turn mentioning new notebook');
});

test('v2.0.5 folds Library/Images/Customize into More popup and injects Connectors link after Scheduled', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/app' });
  const islandHost = env.document.createElement('sidenav-island-host');
  islandHost._rect = { left: 0, top: 0, right: 288, bottom: 746, width: 288, height: 746 };
  const nav = env.document.createElement('nav');

  const mkRow = (href, icon, label) => {
    const wrap = env.document.createElement('div');
    const a = env.document.createElement('a');
    a.setAttribute('href', href);
    const sp = env.document.createElement('span');
    sp.className = 'google-symbols';
    sp.setAttribute('aria-hidden', 'true');
    sp.textContent = icon;
    a.appendChild(sp);
    a.appendChild(env.document.createTextNode(label));
    wrap.appendChild(a);
    return { wrap, a };
  };

  const newChat = mkRow('/app', 'gemini_chat', 'New chat');
  const library = mkRow('/library', 'features', 'Library');
  const images = mkRow('/images', 'image_create', 'Images');
  const scheduled = mkRow('/scheduled', 'schedule', 'Scheduled');
  const customize = mkRow('/customize', 'settings_alt', 'Customize');
  const moreWrap = env.document.createElement('div');
  const moreBtn = env.document.createElement('button');
  moreBtn.setAttribute('aria-label', 'More navigation options');
  moreBtn.textContent = 'More';
  moreWrap.appendChild(moreBtn);

  nav.appendChild(newChat.wrap);
  nav.appendChild(library.wrap);
  nav.appendChild(images.wrap);
  nav.appendChild(scheduled.wrap);
  nav.appendChild(customize.wrap);
  nav.appendChild(moreWrap);
  islandHost.appendChild(nav);
  env.sidenav.replaceChildren(islandHost);

  env.hookApi.mountProjectsSection();

  assert.equal(env.hookApi.isCompactTopNavEnabled(), true);
  assert.equal(newChat.wrap.getAttribute('data-gxu-nav-folded'), null, 'keeps New chat visible');
  assert.equal(scheduled.wrap.getAttribute('data-gxu-nav-folded'), null, 'keeps Scheduled visible');
  assert.equal(library.wrap.getAttribute('data-gxu-nav-folded'), 'true', 'folds Library row');
  assert.equal(images.wrap.getAttribute('data-gxu-nav-folded'), 'true', 'folds Images row');
  assert.equal(customize.wrap.getAttribute('data-gxu-nav-folded'), 'true', 'folds Customize row');

  const conn = env.document.getElementById('gxu-nav-connectors-item');
  assert.ok(conn, 'injects #gxu-nav-connectors-item');
  assert.equal(conn.getAttribute('href'), '/customize/connectors');
  assert.equal(scheduled.wrap.nextElementSibling, conn.parentElement, 'places Connectors row directly after Scheduled row');

  // Simulate opening native More popup containing Videos & Labs
  const portal = env.document.createElement('div');
  portal.setAttribute('data-base-ui-portal', '');
  const menu = env.document.createElement('div');
  menu.setAttribute('role', 'menu');
  const videos = mkRow('/videos', 'movie', 'Videos').a;
  const labs = mkRow('/labs', 'google_labs', 'Labs').a;
  menu.appendChild(videos);
  menu.appendChild(labs);
  portal.appendChild(menu);
  env.document.body.appendChild(portal);

  env.hookApi.syncMoreNavPopup();
  const popupHrefs = Array.from(menu.querySelectorAll('a[href]')).map((a) => a.getAttribute('href'));
  assert.deepEqual(popupHrefs, ['/library', '/images', '/customize', '/videos', '/labs']);

  // Disabling compact top nav restores native links and removes Connectors
  env.hookApi.setCompactTopNavEnabled(false);
  assert.equal(library.wrap.getAttribute('data-gxu-nav-folded'), null);
  assert.equal(env.document.getElementById('gxu-nav-connectors-item'), null);
});

test('v2.0.6 never mounts Projects above New chat during initial sidebar loading and keeps scroll layout intact', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/app' });
  const aside = env.document.createElement('aside');
  aside.setAttribute('data-test-id', 'side-nav');
  aside._rect = { left: 0, top: 0, right: 260, bottom: 900, width: 260, height: 900 };

  // During initial load: only the top-nav <section> (with New chat, Library, Daily brief, More) exists — no Notebooks or All yet.
  const topNavSection = env.document.createElement('section');
  const newChat = env.document.createElement('a');
  newChat.setAttribute('href', '/app');
  newChat.textContent = 'New chat';
  const dailyBrief = env.document.createElement('a');
  dailyBrief.setAttribute('href', '/daily-brief');
  dailyBrief.textContent = 'Daily brief';
  const moreBtn = env.document.createElement('button');
  moreBtn.setAttribute('aria-label', 'More navigation options');
  moreBtn.textContent = 'More';
  topNavSection.appendChild(newChat);
  topNavSection.appendChild(dailyBrief);
  topNavSection.appendChild(moreBtn);
  aside.appendChild(topNavSection);
  env.sidenav.replaceChildren(aside);

  const mountedEarly = env.hookApi.mountProjectsSection();
  assert.equal(mountedEarly, false, 'must NOT mount before top-nav section while conversations are still loading');
  const projEl = env.document.getElementById('gxu-projects-section');
  assert.equal(projEl, null, 'detached while no valid anchor exists');
  assert.equal(dailyBrief.getAttribute('data-gxu-nav-folded'), 'true', 'folds Daily brief into More');

  // Now Conversations ("All") loads inside a scrollable body div
  const scrollBody = env.document.createElement('div');
  const convSection = env.document.createElement('section');
  const allHeader = env.document.createElement('h2');
  allHeader.textContent = 'All';
  const convLink = env.document.createElement('a');
  convLink.setAttribute('href', '/app/1234567890abcdef');
  convLink.textContent = 'My chat';
  convSection.appendChild(allHeader);
  convSection.appendChild(convLink);
  scrollBody.appendChild(convSection);
  aside.appendChild(scrollBody);

  const mountedLater = env.hookApi.mountProjectsSection();
  assert.equal(mountedLater, true, 'mounts once real All section loads');
  const mountedProj = env.document.getElementById('gxu-projects-section');
  assert.ok(mountedProj);
  assert.equal(mountedProj.parentElement, scrollBody, 'mounts inside scrollable body, NOT direct child of aside');
  assert.equal(mountedProj.nextElementSibling, convSection, 'mounts directly before All section, below New chat');
});

test('v2.0.7 supports Angular lr26 bard-sidenav + overflow-container CSS grid + infinite-scroller without pushing avatar footer offscreen', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app' });

  // Build exact Angular lr26 sidebar DOM: bard-sidenav > side-navigation-content > div.sidenav-with-history-container.expanded > div.overflow-container
  const sideContent = env.document.createElement('side-navigation-content');
  const histWrap = env.document.createElement('div');
  histWrap.className = 'sidenav-with-history-container expanded';
  const overflowGrid = env.document.createElement('div');
  overflowGrid.className = 'overflow-container';
  overflowGrid.setAttribute('data-test-id', 'overflow-container');

  // Grid row 1: top-action-list (New chat + hidden top-action-list-pinned)
  const topActionList = env.document.createElement('div');
  topActionList.className = 'top-action-list';
  const mainNav = env.document.createElement('mat-nav-list');
  const newChatItem = env.document.createElement('gem-nav-list-item');
  newChatItem.setAttribute('data-test-id', 'new-chat-button');
  const newChatLink = env.document.createElement('a');
  newChatLink.setAttribute('href', '/app');
  newChatLink.setAttribute('aria-label', 'New chat');
  newChatLink.textContent = 'New chat';
  newChatItem.appendChild(newChatLink);
  mainNav.appendChild(newChatItem);
  topActionList.appendChild(mainNav);

  // Grid row 2: <infinite-scroller class="lr26-theme"> containing top-action-list-scrollable, Notebooks <expandable-section>, divider, All <expandable-section>
  const scroller = env.document.createElement('infinite-scroller');
  scroller.className = 'lr26-theme';
  const scrollNav = env.document.createElement('mat-nav-list');
  scrollNav.className = 'top-action-list-scrollable';
  const mkGemNav = (href, label) => {
    const item = env.document.createElement('gem-nav-list-item');
    const a = env.document.createElement('a');
    a.setAttribute('href', href);
    a.setAttribute('aria-label', label);
    const matIcon = env.document.createElement('mat-icon');
    matIcon.className = 'lumi-symbols';
    matIcon.setAttribute('aria-hidden', 'true');
    a.appendChild(matIcon);
    const sp = env.document.createElement('span');
    sp.textContent = label;
    a.appendChild(sp);
    item.appendChild(a);
    return item;
  };
  const libItem = mkGemNav('library', 'Library');
  const imgItem = mkGemNav('/images', 'Images');
  const schedItem = mkGemNav('/scheduled', 'Scheduled');
  const briefItem = mkGemNav('/daily-brief', 'Daily brief');
  const moreWrap = env.document.createElement('div');
  const moreItem = env.document.createElement('gem-nav-list-item');
  const moreBtn = env.document.createElement('button');
  moreBtn.setAttribute('aria-label', 'More');
  moreBtn.textContent = 'More';
  moreItem.appendChild(moreBtn);
  moreWrap.appendChild(moreItem);
  scrollNav.appendChild(libItem);
  scrollNav.appendChild(imgItem);
  scrollNav.appendChild(schedItem);
  scrollNav.appendChild(briefItem);
  scrollNav.appendChild(moreWrap);
  scroller.appendChild(scrollNav);

  const nbExpand = env.document.createElement('expandable-section');
  const nbContent = env.document.createElement('div');
  nbContent.id = 'sidenav-section-content-notebooks';
  nbContent.textContent = 'Notebooks';
  nbExpand.appendChild(nbContent);
  scroller.appendChild(nbExpand);

  const divider = env.document.createElement('div');
  divider.className = 'section-divider';
  scroller.appendChild(divider);

  const chatsExpand = env.document.createElement('expandable-section');
  chatsExpand.setAttribute('data-test-id', 'chats-expandable-section');
  const chatsContent = env.document.createElement('div');
  chatsContent.id = 'sidenav-section-content-chats';
  chatsContent.textContent = 'All';
  chatsExpand.appendChild(chatsContent);
  scroller.appendChild(chatsExpand);

  // Grid row 3: avatar footer
  const footerList = env.document.createElement('mat-action-list');
  const avatarFooter = env.document.createElement('sidenav-mavatar-footer');
  footerList.appendChild(avatarFooter);

  overflowGrid.appendChild(topActionList);
  overflowGrid.appendChild(scroller);
  overflowGrid.appendChild(footerList);
  histWrap.appendChild(overflowGrid);
  sideContent.appendChild(histWrap);
  env.sidenav.replaceChildren(sideContent);

  const mounted = env.hookApi.mountProjectsSection();
  assert.equal(mounted, true);

  // 1. overflow-container still has EXACTLY its 3 native grid children (Projects NEVER injected into overflow-container!)
  assert.equal(overflowGrid.children.length, 3, 'keeps 3-row CSS grid intact so avatar footer stays visible');
  assert.equal(overflowGrid.children[0], topActionList);
  assert.equal(overflowGrid.children[1], scroller);
  assert.equal(overflowGrid.children[2], footerList);

  // 2. Projects is mounted inside <infinite-scroller> right before Notebooks/All, below top-action-list-scrollable
  const proj = env.document.getElementById('gxu-projects-section');
  assert.ok(proj);
  assert.equal(proj.parentElement, scroller, 'mounts inside scrollable infinite-scroller');
  assert.equal(nbExpand.getAttribute('data-gxu-nb-hidden'), 'true', 'hides Angular lr26 Notebooks expandable-section');
  assert.equal(divider.getAttribute('data-gxu-nb-hidden'), 'true', 'hides trailing section-divider');

  // 3. Compact top nav folds relative "library", "/images", and "/daily-brief" while keeping Scheduled + Connectors + More
  assert.equal(libItem.getAttribute('data-gxu-nav-folded'), 'true', 'folds relative href="library"');
  assert.equal(imgItem.getAttribute('data-gxu-nav-folded'), 'true', 'folds /images');
  assert.equal(briefItem.getAttribute('data-gxu-nav-folded'), 'true', 'folds /daily-brief');
  assert.equal(schedItem.getAttribute('data-gxu-nav-folded'), null, 'keeps Scheduled visible');
  const conn = env.document.getElementById('gxu-nav-connectors-item');
  assert.ok(conn, 'injects Connectors inside Angular lr26 top-action-list-scrollable');
  assert.equal(conn.getAttribute('href'), '/u/1/customize/connectors');

  // 4. Angular lr26 <gem-menu role="menu"> clones full <gem-menu-item> rows into <gem-menu> (not inside Labs <a>)
  const gemMenu = env.document.createElement('gem-menu');
  gemMenu.setAttribute('role', 'menu');
  const mkGemMenuItem = (href, label, active = false) => {
    const gmi = env.document.createElement('gem-menu-item');
    if (active) gmi.className = 'overflow-menu-item active';
    gmi.setAttribute('role', 'menuitem');
    const a = env.document.createElement('a');
    a.setAttribute('href', href);
    const sp = env.document.createElement('span');
    sp.textContent = label;
    a.appendChild(sp);
    gmi.appendChild(a);
    return gmi;
  };
  gemMenu.appendChild(mkGemMenuItem('/u/1/customize', 'Customize', true));
  gemMenu.appendChild(mkGemMenuItem('/u/1/labs', 'Labs', false));
  env.document.body.appendChild(gemMenu);

  env.hookApi.syncMoreNavPopup();
  assert.equal(gemMenu.children.length, 5, 'inserts 3 folded <gem-menu-item> siblings into <gem-menu> without duplicating /u/1/customize');
  const menuPaths = Array.from(gemMenu.children).map((c) => c.querySelector('a')?.getAttribute('href'));
  assert.deepEqual(menuPaths, ['library', '/images', '/daily-brief', '/u/1/customize', '/u/1/labs']);
});

test('v2.1.0 mounts quick @ connector button, inserts native chips with dedup, and persists custom presets', async () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/app' });

  // Build real Gemini Web input-area-v2 composer structure
  const inputArea = env.document.createElement('input-area-v2');
  const leading = env.document.createElement('div');
  leading.className = 'leading-actions-wrapper has-model-picker';
  const plusMenu = env.document.createElement('simplified-input-menu');
  leading.appendChild(plusMenu);
  inputArea.appendChild(leading);

  const richTextarea = env.document.createElement('rich-textarea');
  const editor = env.document.createElement('div');
  editor.className = 'ql-editor textarea';
  editor.setAttribute('contenteditable', 'true');
  editor.setAttribute('role', 'textbox');
  const firstP = env.document.createElement('p');
  editor.appendChild(firstP);
  richTextarea.appendChild(editor);
  inputArea.appendChild(richTextarea);
  env.document.body.appendChild(inputArea);

  let panelOpenCount = 0;
  let activePanel = null;
  const openMentionPanel = () => {
    panelOpenCount++;
    if (activePanel) activePanel.remove();
    const panel = env.document.createElement('infinite-scroller');
    panel.id = 'at-mentions-v2-panel';
    panel.className = 'at-mentions-v2-panel';
    panel.setAttribute('role', 'menu');

    const connectors = [
      { key: '1:custom_mcp__exec::Executor', title: 'Executor' },
      { key: '1:custom_mcp__dev::Gemini Dev', title: 'Gemini Dev' },
    ];
    for (const c of connectors) {
      const btn = env.document.createElement('button');
      btn.className = 'at-mentions-v2-item';
      btn.setAttribute('role', 'menuitem');
      btn.setAttribute('data-item-key', c.key);
      btn.setAttribute('aria-label', c.title);
      const titleSpan = env.document.createElement('span');
      titleSpan.className = 'at-mentions-v2-item-title';
      titleSpan.textContent = c.title;
      btn.appendChild(titleSpan);
      btn.click = () => {
        // Simulate Gemini replacing '@' with a real native data-at-mention-chip pill
        const chip = env.document.createElement('span');
        chip.className = 'inline-chip';
        chip.setAttribute('data-chip-raw-text', '@' + c.title);
        const pill = env.document.createElement('span');
        pill.className = 'inline-chip-pill';
        pill.setAttribute('data-at-mention-chip', 'true');
        pill.setAttribute('data-doc-chip-title', c.title);
        const lbl = env.document.createElement('span');
        lbl.className = 'inline-chip-label';
        lbl.textContent = c.title;
        pill.appendChild(lbl);
        chip.appendChild(pill);
        firstP.appendChild(chip);
        panel.remove();
        activePanel = null;
      };
      panel.appendChild(btn);
    }
    env.document.body.appendChild(panel);
    activePanel = panel;
  };

  env.document.execCommand = (cmd, _ui, val) => {
    if (cmd === 'insertText') {
      firstP.textContent = (firstP.textContent || '') + String(val || '');
      if (val === '@') openMentionPanel();
      return true;
    }
    if (cmd === 'delete') {
      firstP.textContent = (firstP.textContent || '').slice(0, -1);
      if (activePanel) {
        activePanel.remove();
        activePanel = null;
      }
      return true;
    }
    return false;
  };

  assert.equal(env.hookApi.syncQuickMentionButton(), true);
  const btn = env.document.getElementById('gxu-quick-mention-btn');
  assert.ok(btn, 'mounts #gxu-quick-mention-btn');
  assert.equal(btn.parentElement, leading, 'mounts inside .leading-actions-wrapper beside + button');
  assert.equal(env.hookApi.hasExternalMutation([{ type: 'childList', target: leading, addedNodes: [btn], removedNodes: [] }]), false);

  // Default presets include Dual, Executor, Gemini Dev
  const presets = env.hookApi.loadQuickMentionPresets();
  assert.deepEqual(
    JSON.parse(JSON.stringify(presets.map((p) => p.tools))),
    [['Executor', 'Gemini Dev'], ['Executor'], ['Gemini Dev']]
  );

  // Open menu and verify items
  env.hookApi.openQuickMentionMenu({ left: 380, top: 180, bottom: 212 });
  const menu = env.document.getElementById('gxu-quick-mention-menu');
  assert.ok(menu);
  assert.equal(menu.getAttribute('data-open'), 'true');
  assert.equal(menu.querySelectorAll('.gxu-fm-item[data-preset-id]').length, 3, '3 connector presets');
  assert.equal(menu.querySelectorAll('.gxu-fm-item[aria-keyshortcuts]').length, 0, '0 default quick prompt presets');
  assert.equal(menu.querySelectorAll('.gxu-fm-item').length, 5, '3 connector presets + Customize presets + Customize prompts');

  // Dual preset inserts both chips cleanly
  const res1 = await env.hookApi.insertQuickMentionTools(['Executor', 'Gemini Dev']);
  assert.equal(res1.ok, true);
  assert.deepEqual(Array.from(res1.inserted), ['Executor', 'Gemini Dev']);
  assert.deepEqual(Array.from(res1.skipped), []);
  assert.equal(panelOpenCount, 2);
  assert.equal(env.document.documentElement.classList.contains('gxu-quick-mention-stealth'), false, 'clears stealth class after run');

  const attached = Array.from(env.hookApi.getAttachedMentionTitles(editor));
  assert.deepEqual(attached, ['executor', 'gemini dev']);
  assert.equal(editor.querySelectorAll('.inline-chip[data-chip-raw-text]').length, 2, 'inserted 2 outer inline-chip wrappers');

  // Second run deduplicates without reopening the mention panel
  const res2 = await env.hookApi.insertQuickMentionTools(['Executor', 'Gemini Dev']);
  assert.equal(res2.ok, true);
  assert.deepEqual(Array.from(res2.inserted), []);
  assert.deepEqual(Array.from(res2.skipped), ['Executor', 'Gemini Dev']);
  assert.equal(panelOpenCount, 2, 'does not reopen panel when all tools already attached');

  // Custom preset parser + save + disable toggle
  const parsed = env.hookApi.parseQuickMentionPresetsText('My Dual: Executor, Gemini Dev\nDrive Only: @Google Drive');
  env.hookApi.saveQuickMentionPresets(parsed);
  assert.deepEqual(
    JSON.parse(JSON.stringify(env.hookApi.loadQuickMentionPresets().map((p) => p.tools))),
    [['Executor', 'Gemini Dev'], ['Google Drive']]
  );

  env.hookApi.setQuickMentionEnabled(false);
  assert.equal(env.hookApi.isQuickMentionEnabled(), false);
  assert.equal(env.document.getElementById('gxu-quick-mention-btn'), null, 'removes button when disabled');
});

test('v2.2.0 project chat rows use native three-dot overflow menu with CDK anchoring and fallback', async () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/app' });
  const sideNav = env.document.createElement('aside');
  sideNav.setAttribute('data-test-id', 'side-nav');
  sideNav.getBoundingClientRect = () => ({ left: 0, top: 0, width: 280, height: 800, right: 280, bottom: 800 });
  const scrollWrap = env.document.createElement('div');
  const chatsSection = env.document.createElement('section');
  const h2 = env.document.createElement('h2');
  h2.textContent = 'Chats';
  chatsSection.appendChild(h2);
  const nativeItem = env.document.createElement('gem-nav-list-item');
  nativeItem.setAttribute('data-test-id', 'conversation');
  nativeItem.setAttribute('data-conversation-id', 'c_abc1234567890def');
  const nativeLink = env.document.createElement('a');
  nativeLink.setAttribute('href', '/app/abc1234567890def');
  nativeLink.textContent = 'Native Chat Alpha';
  const nativeTrigger = env.document.createElement('button');
  nativeTrigger.className = 'mat-mdc-menu-trigger';
  nativeTrigger.setAttribute('aria-haspopup', 'menu');
  let nativeClicks = 0;
  nativeTrigger.addEventListener('click', () => {
    nativeClicks++;
    const box = env.document.createElement('div');
    box.className = 'cdk-overlay-connected-position-bounding-box';
    const pane = env.document.createElement('div');
    pane.className = 'cdk-overlay-pane';
    const panel = env.document.createElement('div');
    panel.className = 'mat-mdc-menu-panel conversation-actions-menu';
    panel.setAttribute('role', 'menu');
    const pinBtn = env.document.createElement('button'); pinBtn.textContent = 'Pin';
    const delBtn = env.document.createElement('button'); delBtn.textContent = 'Delete';
    panel.appendChild(pinBtn); panel.appendChild(delBtn);
    pane.appendChild(panel); box.appendChild(pane); env.document.body.appendChild(box);
  });
  nativeItem.appendChild(nativeLink); nativeItem.appendChild(nativeTrigger);
  chatsSection.appendChild(nativeItem); scrollWrap.appendChild(chatsSection); sideNav.appendChild(scrollWrap);
  env.document.body.appendChild(sideNav);
  env.hookApi.createProject('API & Proxy', 'folder');
  const st = env.hookApi.loadProjectState();
  const pid = st.projects[0].id;
  env.hookApi.assignConversationToProject(pid, { convId: 'abc1234567890def', title: 'Native Chat Alpha' });
  env.hookApi.assignConversationToProject(pid, { convId: '9999999999999999', title: 'Older Archived Chat' });
  env.hookApi.mountProjectsSection();
  const projRows = Array.from(env.document.querySelectorAll('.gxu-proj-chat-row'));
  assert.equal(projRows.length, 2);
  assert.equal(env.document.querySelectorAll('.gxu-proj-chat-remove').length, 0, 'no legacy X remove buttons');
  const moreBtns = Array.from(env.document.querySelectorAll('.gxu-proj-chat-more'));
  assert.equal(moreBtns.length, 2, 'every project chat row has native more_vert trigger');
  const nativeRowMore = env.document.querySelector('.gxu-proj-chat-row[data-conv-id="abc1234567890def"] .gxu-proj-chat-more');
  const archivedRowMore = env.document.querySelector('.gxu-proj-chat-row[data-conv-id="9999999999999999"] .gxu-proj-chat-more');
  assert.ok(nativeRowMore && archivedRowMore, 'finds more_vert buttons by data-conv-id');
  nativeRowMore.click();
  await new Promise(r => setTimeout(r, 40));
  assert.equal(nativeClicks, 1, 'clicking more_vert on loaded chat clicks native sidebar trigger');
  assert.ok(env.document.getElementById('gxu-menu-project-item'), 'native menu receives Add to project item');
  assert.ok(env.document.getElementById('gxu-menu-project-remove'), 'native menu receives Remove from project item');
  const box = env.document.querySelector('.cdk-overlay-connected-position-bounding-box');
  assert.ok(box && box.style.inset, 'anchors native CDK overlay bounding box next to project row');
  archivedRowMore.click();
  const fallbackMenu = env.document.getElementById('gxu-project-actions-menu');
  assert.equal(fallbackMenu?.getAttribute('data-open'), 'true', 'older unloaded chat opens overflow fallback menu');
  const labels = Array.from(fallbackMenu.querySelectorAll('.gxu-fm-label')).map((el) => el.textContent).join(' | ');
  assert.doesNotMatch(labels, /Open & show native menu/);
  assert.match(labels, /Share/);
  assert.match(labels, /Pin/);
  assert.match(labels, /Rename/);
  assert.match(labels, /Delete/);
  assert.match(labels, /Add to project/);
  assert.match(labels, /Remove from API & Proxy/);
});

test('v2.2.3 supports Carbon React/Base-UI composer + Lexical @-mention chips and dedup', async () => {
  const env = createMiniDOM({ href: 'https:' + '//gemini.google.com/u/1/app' });
  const form = env.document.createElement('form');
  const grid = env.document.createElement('div');
  const flexHost = env.document.createElement('div');
  flexHost.style.display = 'flex';
  flexHost.style.flexDirection = 'row';
  const blockWrap = env.document.createElement('div');
  const contentsSpan = env.document.createElement('span');
  contentsSpan.style.display = 'contents';
  const plusBtn = env.document.createElement('button');
  plusBtn.setAttribute('aria-label', 'Open input menu to select tools and upload types');
  plusBtn.textContent = 'plus';
  contentsSpan.appendChild(plusBtn);
  blockWrap.appendChild(contentsSpan);
  flexHost.appendChild(blockWrap);
  grid.appendChild(flexHost);

  const editor = env.document.createElement('div');
  editor.setAttribute('data-test-id', 'prompt-input');
  editor.setAttribute('data-lexical-editor', 'true');
  editor.setAttribute('contenteditable', 'true');
  editor.setAttribute('role', 'textbox');
  const p = env.document.createElement('p');
  const textSpan = env.document.createElement('span');
  textSpan.setAttribute('data-lexical-text', 'true');
  textSpan.textContent = 'Hello world';
  p.appendChild(textSpan);
  editor.appendChild(p);
  grid.appendChild(editor);
  form.appendChild(grid);
  env.document.body.appendChild(form);

  let panelOpenCount = 0;
  let activePanel = null;
  const openPanel = () => {
    panelOpenCount++;
    if (activePanel) activePanel.remove();
    const panel = env.document.createElement('div');
    panel.id = 'at-mentions-v2-panel';
    for (const title of ['Executor', 'Gemini Dev']) {
      const item = env.document.createElement('button');
      item.setAttribute('role', 'menuitem');
      item.setAttribute('aria-label', title);
      item.textContent = title;
      item.click = () => {
        const chip = env.document.createElement('span');
        chip.setAttribute('data-at-mention-chip', 'true');
        chip.setAttribute('data-lexical-text', 'true');
        chip.textContent = title;
        p.insertBefore(chip, textSpan);
        const gap = env.document.createElement('span');
        gap.setAttribute('data-lexical-text', 'true');
        gap.textContent = ' ';
        p.insertBefore(gap, textSpan);
        panel.remove();
        activePanel = null;
      };
      panel.appendChild(item);
    }
    env.document.body.appendChild(panel);
    activePanel = panel;
  };
  env.document.execCommand = (cmd, _ui, val) => {
    if (cmd === 'insertText' && val === '@') { openPanel(); return true; }
    return true;
  };

  assert.equal(env.hookApi.syncQuickMentionButton(), true);
  const btn = env.document.getElementById('gxu-quick-mention-btn');
  assert.ok(btn, 'mounts #gxu-quick-mention-btn on Carbon composer');
  assert.equal(btn.parentElement, flexHost, 'mounts directly in Carbon leading flex row beside +');

  const res1 = await env.hookApi.insertQuickMentionTools(['Executor', 'Gemini Dev']);
  assert.equal(res1.ok, true);
  assert.deepEqual(Array.from(res1.inserted), ['Executor', 'Gemini Dev']);
  assert.equal(panelOpenCount, 2);
  assert.deepEqual(Array.from(env.hookApi.getAttachedMentionTitles(editor)), ['executor', 'gemini dev']);

  const res2 = await env.hookApi.insertQuickMentionTools(['Executor', 'Gemini Dev']);
  assert.equal(res2.ok, true);
  assert.deepEqual(Array.from(res2.inserted), []);
  assert.deepEqual(Array.from(res2.skipped), ['Executor', 'Gemini Dev']);
  assert.equal(panelOpenCount, 2, 'deduplicates Lexical chips without reopening panel');
});

test('v2.2.3 treats React removal of quick mention button as external mutation and supports Chinese/structural Carbon hosts', () => {
  const env = createMiniDOM({ href: 'https:' + '//gemini.google.com/u/1/app' });
  const form = env.document.createElement('form');
  const flexHost = env.document.createElement('div');
  flexHost.style.display = 'flex';
  const plusBtn = env.document.createElement('button');
  plusBtn.setAttribute('type', 'button');
  plusBtn.setAttribute('aria-label', '打开输入菜单');
  flexHost.appendChild(plusBtn);
  form.appendChild(flexHost);
  const editor = env.document.createElement('div');
  editor.setAttribute('data-test-id', 'prompt-input');
  editor.setAttribute('contenteditable', 'true');
  form.appendChild(editor);
  env.document.body.appendChild(form);

  assert.equal(env.hookApi.syncQuickMentionButton(), true);
  const btn = env.document.getElementById('gxu-quick-mention-btn');
  assert.ok(btn, 'mounts beside Chinese Carbon input menu button');
  assert.equal(btn.parentElement, flexHost);

  // Simulate React stripping our button during composer reconciliation
  btn.remove();
  assert.equal(
    env.hookApi.hasExternalMutation([{ type: 'childList', target: flexHost, addedNodes: [], removedNodes: [btn] }]),
    true,
    'must treat external removal of mounted quick mention button as external mutation'
  );
  assert.equal(env.hookApi.syncQuickMentionButton(), true);
  assert.equal(btn.parentElement, flexHost, 're-mounts cleanly after React removal');
});

test('v2.2.3 appends quick @ mentions to end of existing text with separating space', async () => {
  const env = createMiniDOM({ href: 'https:' + '//gemini.google.com/u/1/app' });
  const editor = env.document.createElement('div');
  editor.setAttribute('data-test-id', 'prompt-input');
  editor.setAttribute('data-lexical-editor', 'true');
  editor.setAttribute('contenteditable', 'true');
  editor.setAttribute('role', 'textbox');
  const p = env.document.createElement('p');
  const textSpan = env.document.createElement('span');
  textSpan.setAttribute('data-lexical-text', 'true');
  textSpan.textContent = 'Check server logs';
  p.appendChild(textSpan);
  editor.appendChild(p);
  env.document.body.appendChild(editor);

  const insertedLog = [];
  env.document.execCommand = (cmd, unused, val) => {
    if (cmd === 'insertText') {
      insertedLog.push(val);
      if (val === '@') {
        const panel = env.document.createElement('div');
        panel.id = 'at-mentions-v2-panel';
        const item = env.document.createElement('button');
        item.setAttribute('role', 'menuitem');
        item.setAttribute('aria-label', 'Executor');
        item.textContent = 'Executor';
        item.click = () => {
          const chip = env.document.createElement('span');
          chip.setAttribute('data-at-mention-chip', 'true');
          chip.textContent = 'Executor';
          p.appendChild(chip);
          panel.remove();
        };
        panel.appendChild(item);
        env.document.body.appendChild(panel);
      }
      return true;
    }
    return true;
  };

  const res = await env.hookApi.insertQuickMentionTools(['Executor']);
  assert.equal(res.ok, true);
  assert.equal(insertedLog[0], ' ', 'inserts separating space before @ when text has no trailing space');
  assert.equal(insertedLog[1], '@');
  assert.equal(p.childNodes[0], textSpan, 'existing text stays at the start');
  assert.equal(p.childNodes[p.childNodes.length - 1].textContent, 'Executor', 'mention chip appends at end');
});

test('v2.2.3 New chat in project captures brand-new chat via history transition and avoids unquoted /app/ selectors', async () => {
  assert.equal(scriptSource.includes('a[href*=/app/]'), false, 'must quote /app/ in CSS attribute selectors');
  const env = createMiniDOM({ href: 'https:' + '//gemini.google.com/app/old1111111111111' });
  const aside = env.document.createElement('aside');
  aside.setAttribute('data-test-id', 'side-nav');
  const newChatLink = env.document.createElement('a');
  newChatLink.setAttribute('href', '/app');
  newChatLink.textContent = 'New chat';
  let clickedNew = false;
  newChatLink.addEventListener('click', () => {
    clickedNew = true;
    env.location.href = 'https:' + '//gemini.google.com/app';
    env.location.pathname = '/app';
  });
  const oldLink = env.document.createElement('a');
  oldLink.setAttribute('href', '/app/old2222222222222');
  oldLink.textContent = 'Old Chat Two';
  const chatsSec = env.document.createElement('section');
  chatsSec.appendChild(oldLink);
  aside.appendChild(newChatLink);
  aside.appendChild(chatsSec);
  env.document.body.appendChild(aside);
  env.hookApi.mountProjectsSection();
  const proj = env.hookApi.createProject('Work', '#1a73e8', 'work');
  env.hookApi.startNewChatInProject(proj.id);
  assert.equal(clickedNew, true, 'clicks native New chat');
  assert.ok(env.hookApi.loadPendingNewChatProject(), 'pending project is armed');
  env.location.href = 'https:' + '//gemini.google.com/app/old2222222222222';
  env.location.pathname = '/app/old2222222222222';
  env.hookApi.handleUrlTransitionIfNeeded();
  assert.equal(env.hookApi.findProjectByConversation('old2222222222222'), null, 'does not hijack existing sidebar chat');
  env.location.href = 'https:' + '//gemini.google.com/app/new9999999999999';
  env.location.pathname = '/app/new9999999999999';
  env.hookApi.handleUrlTransitionIfNeeded();
  const assigned = env.hookApi.findProjectByConversation('new9999999999999');
  assert.ok(assigned && assigned.id === proj.id, 'captures brand-new chat into target project');
  assert.equal(env.hookApi.loadPendingNewChatProject(), null, 'clears pending state after capture');
});

test('v2.2.4 extracts UsagePageSurface bundle URLs and sends includeUsageLimits with latest UsagePageQuery signature', () => {
  const env = createMiniDOM();
  assert.equal(
    env.hookApi.extractBundleUrlFromHtml('https://www.gstatic.com/bg3/boq-bard-web/islands/assets/UsagePageSurface-Bg86MbOP.js'),
    'https://www.gstatic.com/bg3/boq-bard-web/islands/assets/UsagePageSurface-Bg86MbOP.js'
  );
  assert.equal(
    env.hookApi.extractBundleUrlFromHtml('"@messages/assets/UsagePageSurface-AbC123.js"'),
    'https://www.gstatic.com/bg3/boq-bard-web/islands/assets/UsagePageSurface-AbC123.js'
  );
  assert.match(scriptSource, /2\/5lDNmBrHIZkSoin7wYb4bP\/STTnKMgWgTsrorauoKeg=/);
  assert.match(scriptSource, /includeUsageLimits:\s*true/);
});

test('v2.2.4 resolves native 3-dot button from sibling inside .conversation-items-container and styles fallback natively', async () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/app/other000000000000' });
  const aside = env.document.createElement('aside');
  aside.setAttribute('data-test-id', 'side-nav');
  const rowContainer = env.document.createElement('div');
  rowContainer.className = 'conversation-items-container';
  const convLink = env.document.createElement('a');
  convLink.setAttribute('data-test-id', 'conversation');
  convLink.setAttribute('href', '/app/abc1234567890def');
  convLink.textContent = 'Target Chat';
  const nativeDotsBtn = env.document.createElement('button');
  nativeDotsBtn.setAttribute('aria-haspopup', 'menu');
  nativeDotsBtn.setAttribute('aria-label', 'More options');
  let nativeClicked = false;
  nativeDotsBtn.addEventListener('click', () => { nativeClicked = true; });
  rowContainer.appendChild(convLink);
  rowContainer.appendChild(nativeDotsBtn);
  const scrollWrap = env.document.createElement('div');
  const chatsSec = env.document.createElement('section');
  chatsSec.appendChild(rowContainer);
  scrollWrap.appendChild(chatsSec);
  aside.appendChild(scrollWrap);
  env.document.body.appendChild(aside);

  const proj = env.hookApi.createProject('Dev', 'folder');
  env.hookApi.assignConversationToProject(proj.id, { convId: 'abc1234567890def', title: 'Target Chat' });
  env.hookApi.assignConversationToProject(proj.id, { convId: 'old9876543210fed', title: 'Archived Chat' });
  env.hookApi.mountProjectsSection();

  const moreBtn = env.document.querySelector('.gxu-proj-chat-row[data-conv-id="abc1234567890def"] .gxu-proj-chat-more');
  assert.ok(moreBtn, 'project chat row renders more button');
  moreBtn.click();
  assert.equal(nativeClicked, true, 'clicks native sibling 3-dot menu button instead of opening custom fallback');

  // Verify older chat absent from sidebar falls back to native-styled compact menu
  const oldMoreBtn = env.document.querySelector('.gxu-proj-chat-row[data-conv-id="old9876543210fed"] .gxu-proj-chat-more');
  assert.ok(oldMoreBtn, 'older chat row renders more button');
  oldMoreBtn.click();
  const fallbackMenu = env.document.getElementById('gxu-project-actions-menu');
  assert.equal(fallbackMenu.getAttribute('data-open'), 'true');
  assert.equal(fallbackMenu.getAttribute('data-native-chat-menu'), 'true', 'fallback menu uses native chat menu styling');
  assert.equal(fallbackMenu.querySelector('[data-danger="true"]'), null, 'fallback Delete matches native monochrome styling');

  // Regression (v2.2.37): active chat absent from left sidebar Recents must NEVER click top-right React header/Export/Progress buttons
  const header = env.document.createElement('header');
  const topExportBtn = env.document.createElement('button');
  topExportBtn.setAttribute('aria-label', 'Open menu for conversation actions.');
  topExportBtn.setAttribute('aria-haspopup', 'menu');
  let topBarClicked = false;
  topExportBtn.click = () => { topBarClicked = true; };
  header.appendChild(topExportBtn);
  env.document.body.appendChild(header);

  env.location.href = 'https://gemini.google.com/u/1/app/old9876543210fed';
  env.location.pathname = '/u/1/app/old9876543210fed';
  oldMoreBtn.click();
  assert.equal(topBarClicked, false, 'does not click React top-right export/progress button for active unpaginated project chat');
  assert.equal(fallbackMenu.getAttribute('data-open'), 'true', 'opens full project fallback menu with Delete');
  const labels = Array.from(fallbackMenu.querySelectorAll('.gxu-fm-label')).map((el) => el.textContent);
  assert.ok(labels.includes('Delete'), 'fallback menu includes Delete');
  assert.ok(labels.includes('AI Rename'), 'fallback menu includes AI Rename');

  // Regression (v2.2.38): clicking Delete in fallback menu scrolls sidebar to paginate & trigger native Delete WITHOUT navigating to the chat
  let navigated = false;
  env.location.assign = () => { navigated = true; };
  scrollWrap.scrollHeight = 1600;
  scrollWrap.clientHeight = 600;
  scrollWrap.scrollTop = 120;
  let lazyNativeMenuClicked = false;
  scrollWrap.addEventListener('scroll', () => {
    if (!chatsSec.querySelector('a[href*="/app/old9876543210fed"]')) {
      const lazyRow = env.document.createElement('div');
      lazyRow.className = 'conversation-items-container';
      const lazyLink = env.document.createElement('a');
      lazyLink.setAttribute('href', '/u/1/app/old9876543210fed');
      lazyLink.textContent = 'Archived Chat';
      const lazyMore = env.document.createElement('button');
      lazyMore.setAttribute('aria-haspopup', 'menu');
      lazyMore.click = () => { lazyNativeMenuClicked = true; };
      lazyRow.appendChild(lazyLink);
      lazyRow.appendChild(lazyMore);
      chatsSec.appendChild(lazyRow);
      scrollWrap.scrollHeight = 2000;
    }
  });
  const deleteItemBtn = Array.from(fallbackMenu.querySelectorAll('.gxu-fm-item')).find(
    (b) => b.querySelector('.gxu-fm-label')?.textContent === 'Delete'
  );
  assert.ok(deleteItemBtn, 'finds Delete button in fallback menu');
  deleteItemBtn.click();
  await new Promise((r) => setTimeout(r, 220));
  assert.equal(navigated, false, 'clicking Delete does NOT navigate to the conversation');
  assert.equal(lazyNativeMenuClicked, true, 'auto-scrolls sidebar, locates lazy row, and clicks its native 3-dot menu');
});

test('v2.2.5 parses multi-chunk @defer GraphQL quota streams, highlights Google Blue oval pill without blue font, sorts running chats to top, and places All project icon inside conversation-title', () => {
  assert.match(scriptSource, /--gxu-blue-pill-bg:\s*#a8c7fa/);
  assert.match(scriptSource, /--gxu-blue-pill-text:\s*#062e6f/);
  const env = createMiniDOM({ href: 'https://gemini.google.com/app/idle2222222222222' });

  // 1. Multi-chunk @defer GraphQL stream + graphqlJson wrapper parsing
  const deferStream = `)]}'\n[{"data":{"viewer":{"rpcs":{"getUsageInfo":{"subscriptionTier":"ULTRA","pools":[{"poolType":"GXU_FIVE_HOURLY","percentageUsed":0.15,"gxu":{"windowRefreshesAt":"2026-12-10T02:00:00Z"}},{"poolType":"GXU_WEEKLY","percentageUsed":0.04,"gxu":{"windowRefreshesAt":"2026-12-16T00:00:00Z"}}]}}}}}]\n[{"data":{"banner":null},"path":["viewer"]}]`;
  const parsedDefer = env.hookApi.parseGraphqlUsageResponse(deferStream);
  assert.equal(parsedDefer.ok, true, 'parses multi-chunk @defer GraphQL response');
  assert.equal(parsedDefer.fiveHour.usedPct, 15);
  assert.equal(parsedDefer.weekly.usedPct, 4);

  const wrappedStream = `)]}'\n{"graphqlJson":${JSON.stringify(JSON.stringify({ data: { viewer: { rpcs: { getUsageInfo: { subscriptionTier: 'PRO', pools: [{ poolType: 'GXU_FIVE_HOURLY', percentageUsed: 0.42 }] } } } } }))}}`;
  const parsedWrapped = env.hookApi.parseGraphqlUsageResponse(wrappedStream);
  assert.equal(parsedWrapped.ok, true, 'unwraps graphqlJson payload');
  assert.equal(parsedWrapped.fiveHour.usedPct, 42);

  // 2. Sidebar running detection: visible progressbar ONLY; static SVG / hidden spinner must NOT false-positive
  const aside = env.document.createElement('aside');
  aside.setAttribute('data-test-id', 'side-nav');
  const scrollWrap = env.document.createElement('div');
  const chatsSec = env.document.createElement('section');

  const idleRow = env.document.createElement('div');
  idleRow.className = 'conversation-items-container';
  const idleLink = env.document.createElement('a');
  idleLink.setAttribute('href', '/app/idle2222222222222');
  const idleTitle = env.document.createElement('span');
  idleTitle.setAttribute('data-test-id', 'conversation-title');
  idleTitle.textContent = 'Idle Chat';
  idleLink.appendChild(idleTitle);
  const staticSvg = env.document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const staticCircle = env.document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  staticCircle.setAttribute('stroke-dasharray', '10 5');
  staticSvg.appendChild(staticCircle);
  idleRow.appendChild(idleLink);
  idleRow.appendChild(staticSvg);
  chatsSec.appendChild(idleRow);

  const runRow = env.document.createElement('div');
  runRow.className = 'conversation-items-container';
  const runLink = env.document.createElement('a');
  runLink.setAttribute('href', '/app/run1111111111111');
  const runTitle = env.document.createElement('span');
  runTitle.setAttribute('data-test-id', 'conversation-title');
  runTitle.textContent = 'Running Task';
  runLink.appendChild(runTitle);
  const nativeSpinner = env.document.createElement('div');
  nativeSpinner.setAttribute('role', 'progressbar');
  runRow.appendChild(runLink);
  runRow.appendChild(nativeSpinner);
  chatsSec.appendChild(runRow);

  scrollWrap.appendChild(chatsSec);
  aside.appendChild(scrollWrap);
  env.document.body.appendChild(aside);

  const proj = env.hookApi.createProject('Gemini & Agents', 'folder');
  // Assign running chat FIRST, then idle chat SECOND (so idle would normally be at top!)
  env.hookApi.assignConversationToProject(proj.id, { convId: 'run1111111111111', title: 'Running Task' });
  env.hookApi.assignConversationToProject(proj.id, { convId: 'idle2222222222222', title: 'Idle Chat' });
  env.hookApi.mountProjectsSection();

  const chatRows = Array.from(env.document.querySelectorAll('.gxu-proj-chat-row'));
  assert.equal(chatRows.length, 2);
  assert.equal(chatRows[0].getAttribute('data-conv-id'), 'run1111111111111', 'sorts running chat to top of project');
  assert.equal(chatRows[0].getAttribute('data-running'), 'true', 'marks running chat running');
  assert.ok(chatRows[0].querySelector('.gxu-proj-chat-spinner svg'), 'shows spinner on running chat');
  assert.equal(chatRows[1].getAttribute('data-conv-id'), 'idle2222222222222');
  assert.equal(chatRows[1].getAttribute('data-running'), 'false', 'static SVG does NOT false-positive as running');
  assert.equal(chatRows[1].querySelector('.gxu-proj-chat-spinner'), null, 'no spinner on idle chat');

  // 3. Project icon in All is placed inside [data-test-id="conversation-title"] (not stacked outside title)
  const titleIcon = runTitle.querySelector('.gxu-all-proj-icon');
  assert.ok(titleIcon, 'injects project icon inline inside data-test-id="conversation-title"');
  assert.equal(titleIcon.getAttribute('data-gxu-all-proj-icon'), proj.id);
});

test('v2.2.6 extracts aliased if_can_see_usage_limits.rpcs.getUsageInfo across multi-branch GraphQL payloads, syncs /usage DOM, and skips hover class mutations', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/usage' });

  // 1. Real UsagePageSurface structure: first branch has AI credits WITHOUT percentageUsed, second branch under if_can_see_usage_limits has 95% / 12%
  const aliasedPayload = `)]}'\n` + JSON.stringify([
    {
      data: {
        viewer: {
          if_can_see_usage_limits: {
            if_extra_usage_enabled: {
              rpcs: {
                getUsageInfo: {
                  useOverageAiCredits: false,
                  pools: [{ poolType: 'AI_CREDITS', remainingCredits: 0 }],
                },
              },
            },
            rpcs: {
              getUsageInfo: {
                subscriptionTier: 'ULTRA',
                pools: [
                  {
                    poolType: 'GXU_FIVE_HOURLY',
                    percentageUsed: 0.95,
                    remainingCredits: 0,
                    gxu: { windowRefreshesAt: '2026-12-10T04:30:00Z' },
                  },
                  {
                    poolType: 'GXU_WEEKLY',
                    percentageUsed: 0.12,
                    remainingCredits: 0,
                    gxu: { windowRefreshesAt: '2026-12-15T03:30:00Z' },
                  },
                ],
              },
            },
          },
        },
      },
    },
  ]);
  const parsed = env.hookApi.parseGraphqlUsageResponse(aliasedPayload);
  assert.equal(parsed.ok, true, 'parses aliased if_can_see_usage_limits.rpcs.getUsageInfo even after AI_CREDITS branch');
  assert.equal(parsed.tier, 'ULTRA');
  assert.equal(parsed.fiveHour.usedPct, 95);
  assert.equal(parsed.weekly.usedPct, 12);

  // 2. Live /usage DOM fallback sync
  const mainEl = env.document.createElement('main');
  mainEl.textContent = 'Usage limits ULTRA Updated just now Current usage 95% used Resets at 12:30 AM Weekly limit 12% used Resets Dec 15 at 11:30 AM';
  env.document.body.appendChild(mainEl);
  const domSynced = env.hookApi.trySyncQuotaFromUsagePageDom();
  assert.equal(domSynced?.ok, true);
  assert.equal(domSynced?.fiveHour?.usedPct, 95);
  assert.equal(domSynced?.weekly?.usedPct, 12);
  assert.equal(env.document.getElementById('gxu-mini-5h-val')?.textContent, '95%');
  assert.equal(env.document.getElementById('gxu-mini-wk-val')?.textContent, '12%');

  // 3. Hover class mutation on child row is ignored by MutationObserver filter (prevents scroll/hover jank)
  const rowDiv = env.document.createElement('div');
  rowDiv.className = 'conversation-items-container hovered';
  env.document.body.appendChild(rowDiv);
  assert.equal(
    env.hookApi.hasExternalMutation([{ type: 'attributes', attributeName: 'class', target: rowDiv }]),
    false,
    'ignores row hover class mutations'
  );
  assert.equal(
    env.hookApi.hasExternalMutation([{ type: 'attributes', attributeName: 'class', target: env.document.body }]),
    true,
    'still reacts to theme class mutations on body'
  );
});

test('v2.2.10 ignores off-screen actions-menu-button whose aria-label contains "settings" and anchors quota badge to visible footer gear', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/abc123' });
  const fakeChatAction = env.document.createElement('button');
  fakeChatAction.setAttribute('data-test-id', 'actions-menu-button');
  fakeChatAction.setAttribute('aria-label', 'More options for Do not modify BIOS settings on Windows PC');
  fakeChatAction._rect = { left: 252, top: 927, right: 276, bottom: 951, width: 24, height: 24 };
  env.sidenav.appendChild(fakeChatAction);

  env.hookApi.mountQuotaWidget();
  const badge = env.document.getElementById('gxu-avatar-quota');
  assert.ok(badge, 'quota badge exists');
  assert.equal(badge.getAttribute('data-hidden'), null, 'quota badge remains visible');
  const topPx = badge._rect.top;
  assert.equal(badge.style.top, 'auto', 'quota badge uses bottom anchoring');
  assert.ok(topPx < 880, `quota badge anchored to footer gear (${topPx}px), not off-screen chat action (922px)`);
});

test('v2.2.11 fixes false-positive Stop control on sidebar chat menu, strips stray project icons inside #gxu-projects-section, and deduplicates @ mention button', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/12201ac0b48547b8' });

  // 1. Sidebar "More options for ... STOP ..." button must NOT trigger findStopControl / false running spinner
  const sidebarStopPromptBtn = env.document.createElement('button');
  sidebarStopPromptBtn.setAttribute('aria-label', 'More options for Diagnose Windows PC.\nSTOP and wait for my approval.');
  sidebarStopPromptBtn._rect = { left: 252, top: 3427, right: 276, bottom: 3451, width: 24, height: 24 };
  env.sidenav.appendChild(sidebarStopPromptBtn);
  assert.equal(env.hookApi.findStopControl(), null, 'sidebar actions button mentioning STOP is not a stop control');
  assert.equal(
    env.hookApi.isConversationRunningInSidebar('12201ac0b48547b8', '12201ac0b48547b8'),
    false,
    'completed active chat is not flagged running'
  );

  // Real composer stop button outside sidebar IS detected
  const realStopBtn = env.document.createElement('button');
  realStopBtn.setAttribute('aria-label', 'Stop response');
  realStopBtn._rect = { left: 600, top: 680, right: 636, bottom: 716, width: 36, height: 36 };
  env.document.body.appendChild(realStopBtn);
  assert.equal(env.hookApi.findStopControl(), realStopBtn, 'real Stop response button is detected');
  realStopBtn.remove();

  // 2. Project child links inside #gxu-projects-section must NEVER receive .gxu-all-proj-icon
  env.sidenav.remove();
  const aside = env.document.createElement('aside');
  aside.setAttribute('data-test-id', 'side-nav');
  aside._rect = { left: 0, top: 0, right: 280, bottom: 900, width: 280, height: 900 };
  const scrollWrap = env.document.createElement('div');
  const newChatLink = env.document.createElement('a');
  newChatLink.setAttribute('href', '/app');
  newChatLink.textContent = 'New chat';
  const chatsSec = env.document.createElement('section');
  const nativeChatLink = env.document.createElement('a');
  nativeChatLink.setAttribute('href', '/u/1/app/12201ac0b48547b8');
  nativeChatLink.textContent = 'Conduit 同步故障排查与优化';
  chatsSec.appendChild(nativeChatLink);
  scrollWrap.appendChild(newChatLink);
  scrollWrap.appendChild(chatsSec);
  aside.appendChild(scrollWrap);
  env.document.body.appendChild(aside);

  const proj = env.hookApi.createProject('Windows', '#1a73e8', 'windows');
  env.hookApi.assignConversationToProject(proj.id, { convId: '12201ac0b48547b8', title: 'Conduit 同步故障排查与优化' });
  env.hookApi.mountProjectsSection();
  const projSection = env.document.getElementById('gxu-projects-section');
  assert.ok(projSection, 'projects section mounted');
  const strayIcon = env.document.createElement('span');
  strayIcon.className = 'gxu-all-proj-icon';
  const projLink = projSection.querySelector('.gxu-proj-chat-link');
  assert.ok(projLink, 'project chat link exists');
  projLink.appendChild(strayIcon);
  env.hookApi.syncNativeConversationDots();
  assert.equal(
    projSection.querySelectorAll('.gxu-all-proj-icon').length,
    0,
    'purges and never injects .gxu-all-proj-icon inside #gxu-projects-section'
  );
  assert.equal(
    nativeChatLink.querySelectorAll('.gxu-all-proj-icon').length,
    1,
    'keeps .gxu-all-proj-icon on native All conversation link'
  );

  // 3. Deduplicates duplicate #gxu-quick-mention-btn in composer
  const form = env.document.createElement('form');
  const flexHost = env.document.createElement('div');
  flexHost.style.display = 'flex';
  const plusBtn = env.document.createElement('button');
  plusBtn.setAttribute('aria-label', 'Open input menu');
  const dupBtn = env.document.createElement('button');
  dupBtn.id = 'gxu-quick-mention-btn';
  dupBtn.className = 'gxu-quick-mention-btn';
  flexHost.appendChild(plusBtn);
  flexHost.appendChild(dupBtn);
  form.appendChild(flexHost);
  const editor = env.document.createElement('div');
  editor.setAttribute('data-test-id', 'prompt-input');
  editor.setAttribute('contenteditable', 'true');
  form.appendChild(editor);
  env.document.body.appendChild(form);

  assert.equal(env.hookApi.syncQuickMentionButton(), true);
  assert.equal(
    env.document.querySelectorAll('#gxu-quick-mention-btn, .gxu-quick-mention-btn').length,
    1,
    'strictly keeps only 1 quick @ mention button'
  );
});

test('renderProjectsSection sorts chats by Gemini All recency order with addedAt fallback', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/conv_unindexed_older' });
  env.sidenav.remove();
  const aside = env.document.createElement('aside');
  aside.setAttribute('data-test-id', 'side-nav');
  aside._rect = { left: 0, top: 0, right: 280, bottom: 900, width: 280, height: 900 };
  const scrollWrap = env.document.createElement('div');
  const newChatLink = env.document.createElement('a');
  newChatLink.setAttribute('href', '/app');
  newChatLink.textContent = 'New chat';
  const chatsSec = env.document.createElement('section');

  // Native All order (newest active first): conv_active_now -> conv_middle
  const linkNew = env.document.createElement('a');
  linkNew.setAttribute('href', '/u/1/app/conv_active_now');
  linkNew.textContent = 'Most Recently Active';
  const linkMid = env.document.createElement('a');
  linkMid.setAttribute('href', '/u/1/app/conv_middle');
  linkMid.textContent = 'Second Recently Active';
  chatsSec.appendChild(linkNew);
  chatsSec.appendChild(linkMid);
  scrollWrap.appendChild(newChatLink);
  scrollWrap.appendChild(chatsSec);
  aside.appendChild(scrollWrap);
  env.document.body.appendChild(aside);

  // Stored project items in non-chronological added order (includes two unindexed older chats)
  const proj = env.hookApi.createProject('Work', '#1a73e8', 'folder');
  env.hookApi.assignConversationToProject(proj.id, { convId: 'conv_unindexed_older', title: 'Unindexed Older', addedAt: 1000 });
  env.hookApi.assignConversationToProject(proj.id, { convId: 'conv_active_now', title: 'Most Recently Active', addedAt: 2000 });
  env.hookApi.assignConversationToProject(proj.id, { convId: 'conv_unindexed_newer', title: 'Unindexed Newer', addedAt: 3000 });
  env.hookApi.assignConversationToProject(proj.id, { convId: 'conv_middle', title: 'Second Recently Active', addedAt: 4000 });

  env.hookApi.mountProjectsSection();
  const rows = env.document.querySelectorAll('#gxu-projects-section .gxu-proj-chat-row');
  const renderedIds = rows.map((r) => r.getAttribute('data-conv-id'));
  assert.deepEqual(renderedIds, [
    'conv_active_now',
    'conv_middle',
    'conv_unindexed_newer',
    'conv_unindexed_older',
  ]);
});

test('v2.2.13 builds per-email WebDAV URLs matching Android v0.10.21 and isolates storage by email', () => {
  const storage = new Map();
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/0/app', storage });
  assert.equal(
    env.hookApi.buildWebDavFileUrl({ url: 'https://webdav.example.com/dav/', path: 'gemini-projects.json' }, 'Alice@Gmail.com'),
    'https://webdav.example.com/dav/gemini-projects.alice_gmail.com.json'
  );
  assert.equal(
    env.hookApi.buildWebDavFileUrl({ url: 'https://webdav.example.com/dav', path: 'gemini-projects.json' }, 'bob+alt@gmail.com'),
    'https://webdav.example.com/dav/gemini-projects.bob_alt_gmail.com.json'
  );
  assert.equal(env.hookApi.getProjectAccountKey('Alice@Gmail.com'), 'acct_alice@gmail.com');
  assert.notEqual(env.hookApi.getProjectAccountKey('alice@gmail.com'), env.hookApi.getProjectAccountKey('bob@gmail.com'));
});

test('v2.2.13 mergeProjectStates and importProjectsJson deduplicate chats across folders and respect removedChats tombstones', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/0/app' });
  const localState = {
    version: 1,
    updatedAt: 2000,
    deletedProjects: {},
    removedChats: {},
    projects: [
      { id: 'p_alpha', name: 'Alpha', color: '#1a73e8', icon: 'folder', updatedAt: 1000, items: [{ convId: 'c1', title: 'Chat 1', addedAt: 1000 }] },
      { id: 'p_beta', name: 'Beta', color: '#1a73e8', icon: 'folder', updatedAt: 1000, items: [] },
    ],
  };
  const remoteState = {
    version: 1,
    updatedAt: 3000,
    deletedProjects: {},
    removedChats: {},
    projects: [
      { id: 'p_alpha', name: 'Alpha', color: '#1a73e8', icon: 'folder', updatedAt: 1000, items: [] },
      { id: 'p_beta', name: 'Beta', color: '#1a73e8', icon: 'folder', updatedAt: 3000, items: [{ convId: 'c1', title: 'Chat 1', addedAt: 3000 }] },
    ],
  };
  const merged = env.hookApi.mergeProjectStates(localState, remoteState);
  const alphaIds = Array.from(merged.projects.find((p) => p.name === 'Alpha').items, (i) => i.convId);
  const betaIds = Array.from(merged.projects.find((p) => p.name === 'Beta').items, (i) => i.convId);
  assert.deepEqual(alphaIds, []);
  assert.deepEqual(betaIds, ['c1']);

  const pA = env.hookApi.createProject('Alpha');
  const pB = env.hookApi.createProject('Beta');
  env.hookApi.assignConversationToProject(pA.id, { convId: 'chat_imp', title: 'Imported' });
  const backup = env.hookApi.exportProjectsJson();
  env.hookApi.removeConversationFromProjects('chat_imp');
  assert.equal(env.hookApi.importProjectsJson(backup), true);
  assert.equal(env.hookApi.findProjectByConversation('chat_imp'), null);

  env.hookApi.assignConversationToProject(pB.id, { convId: 'chat_imp', title: 'Moved to Beta' });
  assert.equal(env.hookApi.importProjectsJson(backup), true);
  const stAfter = env.hookApi.loadProjectState();
  const totalOccurrences = stAfter.projects.reduce((acc, p) => acc + p.items.filter((i) => i.convId === 'chat_imp').length, 0);
  assert.equal(totalOccurrences, 1);
});

test('v2.2.14 extracts recency order from data-conversation-id & jslog sidebar rows and retains order across virtualized slices', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/0/app/herdr1234567890' });
  const aside = env.document.createElement('aside');
  aside.setAttribute('data-test-id', 'side-nav');
  const scrollWrap = env.document.createElement('div');
  const newChatLink = env.document.createElement('a');
  newChatLink.setAttribute('href', '/app');
  newChatLink.textContent = 'New chat';
  const chatsSec = env.document.createElement('section');

  // Row 1: React/Carbon button with data-conversation-id (no <a href>)
  const row1 = env.document.createElement('div');
  row1.setAttribute('data-conversation-id', 'c_herdr1234567890');
  row1.textContent = 'Herdr-app 界面个性化定制';
  // Row 2: Angular conversation div with jslog only
  const row2 = env.document.createElement('div');
  row2.setAttribute('data-test-id', 'conversation');
  row2.setAttribute('jslog', '186014;track:generic_click;BardVeMetadataKey:[["c_aabbccddeeff0011"]]');
  row2.textContent = 'Tern 与 Tagents 界面优化';
  chatsSec.appendChild(row1);
  chatsSec.appendChild(row2);
  scrollWrap.appendChild(newChatLink);
  scrollWrap.appendChild(chatsSec);
  aside.appendChild(scrollWrap);
  env.document.body.appendChild(aside);

  const proj = env.hookApi.createProject('Terminal & CLI', '#1a73e8', 'terminal');
  // Assign older chat AFTER newer chat so addedAt alone would invert order
  env.hookApi.assignConversationToProject(proj.id, { convId: 'herdr1234567890', title: 'Herdr-app 界面个性化定制', addedAt: 1000 });
  env.hookApi.assignConversationToProject(proj.id, { convId: 'aabbccddeeff0011', title: 'Tern 与 Tagents 界面优化', addedAt: 5000 });

  env.hookApi.mountProjectsSection();
  const rows = env.document.querySelectorAll('#gxu-projects-section .gxu-proj-chat-row');
  assert.deepEqual(
    rows.map((r) => r.getAttribute('data-conv-id')),
    ['herdr1234567890', 'aabbccddeeff0011']
  );

  // Even if row1 scrolls out of a virtualized All DOM, cached recency keeps it above unindexed items
  row1.remove();
  env.hookApi.assignConversationToProject(proj.id, { convId: 'never_seen_chat', title: 'Never Seen', addedAt: 9999 });
  env.hookApi.mountProjectsSection();
  const rowsAfter = env.document.querySelectorAll('#gxu-projects-section .gxu-proj-chat-row');
  assert.deepEqual(
    rowsAfter.map((r) => r.getAttribute('data-conv-id')),
    ['aabbccddeeff0011', 'herdr1234567890', 'never_seen_chat']
  );
});

test('v2.2.15 injects .gxu-all-proj-icon inside inner <a href> rather than outer [data-test-id="conversation"] wrapper', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/0/app' });
  const aside = env.document.createElement('aside');
  aside.setAttribute('data-test-id', 'side-nav');
  const outerRow = env.document.createElement('div');
  outerRow.setAttribute('data-test-id', 'conversation');
  outerRow.setAttribute('data-conversation-id', 'c_wrap1234567890');
  const innerLink = env.document.createElement('a');
  innerLink.setAttribute('href', '/u/0/app/wrap1234567890');
  innerLink.textContent = 'D盘文件夹图标个性化配置';
  outerRow.appendChild(innerLink);
  aside.appendChild(outerRow);
  env.document.body.appendChild(aside);

  const proj = env.hookApi.createProject('Windows', '#1a73e8', 'windows');
  env.hookApi.assignConversationToProject(proj.id, { convId: 'wrap1234567890', title: 'D盘文件夹图标个性化配置' });
  env.hookApi.syncNativeConversationDots(true);

  const iconsOnOuter = outerRow.children.filter((c) => c.className === 'gxu-all-proj-icon');
  const iconsInLink = innerLink.children.filter((c) => c.className === 'gxu-all-proj-icon');
  assert.equal(iconsOnOuter.length, 0, 'icon must not be injected as sibling before <a> on outer row wrapper');
  assert.equal(iconsInLink.length, 1, 'icon must be injected inside the inner <a> link');
});
test('supports Chinese Angular gem-mode-menu Auto High with pre-mounted hidden shell, inline submenu radios, and compact Neon高 label', async () => {
  const env = createMiniDOM({
    href: 'https://gemini.google.com/u/1/app',
  });

  const modeBtn = env.document.createElement('button');
  modeBtn.setAttribute('aria-label', '打开模式选择器，当前模式为“Gemini Neon”');
  modeBtn.textContent = 'Neon';
  modeBtn._rect = { left: 1670, top: 756, right: 1740, bottom: 792, width: 70, height: 36 };
  env.document.body.appendChild(modeBtn);

  const gemMenu = env.document.createElement('div');
  gemMenu.setAttribute('data-test-id', 'gem-mode-menu');
  gemMenu.setAttribute('role', 'menu');
  gemMenu._rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  env.document.body.appendChild(gemMenu);

  let highClicks = 0;
  modeBtn.addEventListener('click', () => {
    setTimeout(() => {
      gemMenu._rect = { left: 1580, top: 820, right: 1820, bottom: 1160, width: 240, height: 340 };
      gemMenu.children = [];
      const neonOpt = env.document.createElement('gem-menu-item');
      neonOpt.setAttribute('role', 'menuitemradio');
      neonOpt.setAttribute('jslog', '242569;track:click');
      neonOpt.setAttribute('aria-checked', 'true');
      neonOpt.textContent = '更深入的分析 4 Neon';
      gemMenu.appendChild(neonOpt);

      const subTrigger = env.document.createElement('gem-menu-item');
      subTrigger.setAttribute('role', 'menuitem');
      subTrigger.setAttribute('jslog', '323337;track:click');
      subTrigger.textContent = '思考等级';
      subTrigger.addEventListener('click', () => {
        for (const [label, desc, checked, isHigh] of [
          ['低', '快速、高效', 'true', false],
          ['中', '深度适中', 'false', false],
          ['高', '超级详尽', 'false', true],
        ]) {
          const radio = env.document.createElement('gem-menu-item');
          radio.setAttribute('role', 'menuitemradio');
          radio.setAttribute('jslog', '323336;track:click');
          radio.setAttribute('aria-checked', checked);
          radio.textContent = `${label} ${desc}`;
          radio._rect = { left: 1830, top: 1050, right: 2010, bottom: 1100, width: 180, height: 50 };
          if (isHigh) {
            radio.addEventListener('click', () => {
              highClicks += 1;
              radio.setAttribute('aria-checked', 'true');
              modeBtn.setAttribute('aria-label', '打开模式选择器，当前模式为“Neon 高”');
              modeBtn.textContent = 'Neon高';
              setTimeout(() => {
                gemMenu._rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
              }, 40);
            });
          }
          gemMenu.appendChild(radio);
        }
      });
      gemMenu.appendChild(subTrigger);
    }, 50);
  });

  assert.equal(env.hookApi.ensureHighThinkingLevel(), true, 'starts Auto High on Chinese mode button');
  await new Promise((r) => setTimeout(r, 550));
  assert.equal(highClicks, 1, 'clicks inline High radio inside gem-mode-menu');
  assert.equal(modeBtn.textContent, 'Neon高');
  assert.equal(gemMenu._rect.width, 0, 'leaves gem-mode-menu closed without re-opening');
  assert.equal(env.hookApi.ensureHighThinkingLevel(), false, 'recognizes compact Neon高 label as already high');
});

test('v2.2.18 renders M3 custom language pill menu and bottom-anchors quota badge & popover across Chrome debug infobar viewport shrinks', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/abc?hl=en' });
  env.document.documentElement.setAttribute('lang', 'en');

  // 1. Custom M3 language pill button + floating menu replaces native <select>
  const langBtn = env.document.getElementById('gxu-language-select');
  const langMenu = env.document.getElementById('gxu-language-menu');
  assert.equal(langBtn.tagName, 'BUTTON', 'language trigger is a custom M3 button, not native <select>');
  assert.equal(langBtn.getAttribute('data-open'), 'false');
  assert.equal(langMenu.getAttribute('data-open'), 'false');

  // Open menu and click 中文 option
  langBtn.dispatch('click', { target: langBtn });
  assert.equal(langBtn.getAttribute('data-open'), 'true');
  assert.equal(langMenu.getAttribute('data-open'), 'true');
  const zhOpt = Array.from(langMenu.querySelectorAll('.gxu-lang-option')).find((el) => el.getAttribute('data-value') === 'zh');
  assert.ok(zhOpt, 'zh menu option exists');
  zhOpt.dispatch('click', { target: zhOpt });
  assert.equal(langBtn.value, 'zh');
  assert.equal(langMenu.getAttribute('data-open'), 'false', 'selecting option closes menu');
  assert.equal(zhOpt.getAttribute('data-selected'), 'true');
  assert.equal(env.document.querySelector('.gxu-pop-title').textContent, '用量上限');

  // 2. Bottom-anchored badge and popover stay pinned to footer when top Chrome debug infobar shrinks viewport
  const badge = env.document.getElementById('gxu-avatar-quota');
  const popover = env.document.getElementById('gxu-quota-popover');
  badge.dispatch('click', { target: badge });
  assert.equal(popover.getAttribute('data-open'), 'true');
  assert.equal(badge.style.top, 'auto');
  assert.equal(popover.style.top, 'auto');
  const initialBadgeBottom = parseInt(badge.style.bottom, 10);
  const initialPopBottom = parseInt(popover.style.bottom, 10);
  assert.ok(initialBadgeBottom >= 10 && initialBadgeBottom <= 30, `initial badge bottom=${initialBadgeBottom}`);
  assert.ok(initialPopBottom > initialBadgeBottom + 30, `popover sits above badge (${initialPopBottom} > ${initialBadgeBottom})`);

  // Simulate Chrome top debug infobar appearing: viewport shrinks by 40px and bottom-pinned gear shifts up 40px
  env.window.innerHeight = 860;
  env.gearBtn._rect = { left: 224, top: 810, right: 256, bottom: 842, width: 32, height: 32 };
  env.window.dispatch('resize');
  assert.equal(parseInt(badge.style.bottom, 10), initialBadgeBottom, 'badge bottom stays invariant when top debug infobar appears');
  assert.equal(parseInt(popover.style.bottom, 10), initialPopBottom, 'popover bottom stays invariant when top debug infobar appears');
  assert.equal(popover.style.top, 'auto');
});

test('v2.2.19 merges safe native Chinese UI translation and quick prompt presets while keeping custom M3 language pill UI', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app' });

  // Keeps our M3 language pill button (.gxu-lang-btn) + floating listbox menu
  const langBtn = env.document.getElementById('gxu-language-select');
  const langMenu = env.document.getElementById('gxu-language-menu');
  assert.ok(langBtn && langBtn.className.includes('gxu-lang-btn'), 'keeps our custom M3 .gxu-lang-btn pill');
  assert.equal(langMenu?.getAttribute('role'), 'listbox', 'language menu uses listbox role');

  // Native Chinese UI translation + user-content protection
  const navBtn = env.document.createElement('button');
  navBtn.setAttribute('aria-label', 'New chat');
  const navText = { nodeType: 3, nodeValue: 'New chat', parentElement: navBtn, isConnected: true };
  navBtn.appendChild(navText);
  const userTurn = env.document.createElement('user-query');
  userTurn.setAttribute('aria-label', 'New chat');
  const userText = { nodeType: 3, nodeValue: 'New chat', parentElement: userTurn, isConnected: true };
  userTurn.appendChild(userText);
  env.document.body.appendChild(navBtn);
  env.document.body.appendChild(userTurn);

  env.hookApi.setLanguagePreference('zh');
  env.hookApi.translateNativeRoot(env.document.body);
  assert.equal(navText.nodeValue, '新建对话', 'translates native UI text nodes to Chinese');
  assert.equal(navBtn.getAttribute('aria-label'), '新建对话', 'translates native UI aria-label to Chinese');
  assert.equal(userText.nodeValue, 'New chat', 'never translates protected user messages');
  assert.equal(userTurn.getAttribute('aria-label'), 'New chat', 'never translates protected user aria-label');

  env.hookApi.setLanguagePreference('en');
  env.hookApi.translateNativeRoot(env.document.body);
  assert.equal(navText.nodeValue, 'New chat', 'restores original native UI text when switching back to English');
  assert.equal(navBtn.getAttribute('aria-label'), 'New chat', 'restores original native UI aria-label');

  // Quick prompt presets parsing + persistence
  const defaults = env.hookApi.loadQuickPromptPresets();
  assert.equal(defaults.length, 0, 'ships no pre-populated default quick prompt presets');
  const parsed = env.hookApi.parseQuickPromptPresetsText('Strict | Verify every step.\nShort standalone prompt');
  env.storage.set('gxu_ut_quick_prompt_presets_v1', JSON.stringify(parsed));
  const saved = env.hookApi.loadQuickPromptPresets();
  assert.equal(saved.length, 2);
  assert.equal(saved[0].label, 'Strict');
  assert.equal(saved[0].text, 'Verify every step.');
  assert.equal(saved[1].text, 'Short standalone prompt');
});

test('v2.2.20 detects email from inline WIZ_global_data script without unsafeWindow, blocks un-scoped WebDAV URL, and never migrates legacy URL-index state across accounts', async () => {
  const storage = new Map();
  // Seed legacy index-keyed state from Account A (Adam) at /u/0
  storage.set('gxu_ut_projects_v1_0', JSON.stringify({
    version: 1,
    collapsed: false,
    projects: [{ id: 'p_adam', name: 'Android', icon: 'android', chats: [{ id: 'c_adam', title: 'Adam Chat' }] }],
  }));
  storage.set('gxu_ut_webdav_cfg_v1', JSON.stringify({
    enabled: true,
    url: 'https://webdav.example.com/dav/',
    path: 'gemini-projects.json',
    autoSync: true,
  }));

  const env = createMiniDOM({ href: 'https://gemini.google.com/u/0/app', storage });

  // Without any email detected, WebDAV MUST NOT fall back to shared gemini-projects.json
  assert.equal(env.hookApi.buildWebDavFileUrl({ url: 'https://webdav.example.com/dav/', path: 'gemini-projects.json' }, ''), '');
  const skipped = await env.hookApi.syncProjectsWithWebDav({ silent: true });
  assert.equal(skipped.ok, false, 'skips WebDAV sync when account email is unknown');

  // Inject inline <script> containing WIZ_global_data.oPEP7c for Account B (Joel) — works even without unsafeWindow
  const inlineScript = env.document.createElement('script');
  inlineScript.textContent = 'window.WIZ_global_data = {"oPEP7c":"Joel@Gmail.com","foo":"bar"};';
  env.document.body.appendChild(inlineScript);

  assert.equal(env.hookApi.getAccountEmail(), 'joel@gmail.com', 'extracts email from inline WIZ_global_data script');
  assert.equal(env.hookApi.getProjectAccountKey(), 'acct_joel@gmail.com');

  // Loading Joel's project state MUST NOT inherit Adam's legacy gxu_ut_projects_v1_0 data
  const joelState = env.hookApi.loadProjectState();
  assert.equal(joelState.projects.length, 0, 'new email account starts clean without inheriting legacy /u/0 projects');
  assert.equal(
    env.hookApi.buildWebDavFileUrl({ url: 'https://webdav.example.com/dav/', path: 'gemini-projects.json' }),
    'https://webdav.example.com/dav/gemini-projects.joel_gmail.com.json',
    'scopes WebDAV file strictly to detected email'
  );
});

test('AI Auto-Rename defaults to gemini-flash-lite-latest, detects first-prompt titles, and resolves Gemini/OpenAI endpoints', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/0/app/conv123' });
  const api = env.hookApi;

  assert.equal(api.DEFAULT_AUTO_RENAME_MODEL, 'gemini-flash-lite-latest');
  const defCfg = api.loadAutoRenameConfig();
  assert.equal(defCfg.enabled, false);
  assert.equal(defCfg.model, 'gemini-flash-lite-latest');
  assert.equal(api.hasValidAutoRenameConfig(defCfg), false);

  const saved = api.saveAutoRenameConfig({ enabled: true, apiUrl: '', apiKey: 'AIza-test-key', model: '' });
  assert.equal(saved.model, 'gemini-flash-lite-latest');
  assert.equal(api.hasValidAutoRenameConfig(saved), true);

  // Endpoint resolution: empty URL -> native Gemini REST
  const epGemini = api.resolveAutoRenameEndpoint({ apiUrl: '', apiKey: 'AIza-key', model: 'gemini-flash-lite-latest' });
  assert.equal(epGemini.mode, 'gemini');
  assert.equal(
    epGemini.url,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=AIza-key'
  );

  // Endpoint resolution: custom proxy -> OpenAI-compatible chat completions
  const epOpenAi = api.resolveAutoRenameEndpoint({ apiUrl: 'https://api.example.com/v1', apiKey: 'sk-123', model: 'gemini-flash-lite-latest' });
  assert.equal(epOpenAi.mode, 'openai');
  assert.equal(epOpenAi.url, 'https://api.example.com/v1/chat/completions');

  // Detection: first prompt copied verbatim or truncated -> true
  assert.equal(
    api.shouldAutoRenameTitle(
      '会话压缩摘要（ColorOSNative）1. 仓...',
      '会话压缩摘要（ColorOSNative）1. 仓库路径与当前提交状态'
    ),
    true
  );
  assert.equal(
    api.shouldAutoRenameTitle(
      '帮我排查 OnePlus 12 连接超时',
      '@Executor @Gemini Dev 帮我排查 OnePlus 12 连接超时的问题'
    ),
    true
  );
  assert.equal(api.shouldAutoRenameTitle('New chat', '帮我写一个脚本'), true);
  assert.equal(api.shouldAutoRenameTitle('@Executor 检查一下日志', '检查一下日志'), true);

  // Detection: real AI-summarized title -> false
  assert.equal(
    api.shouldAutoRenameTitle(
      'Gemini Companion 自动重命名方案',
      '对，我遇到的全是首 prompt 作为标题，那我就选 ai 方案吧，默认模型 id 使用 gemini-flash-lite-latest'
    ),
    false
  );

  // Sanitization strips quotes, prefixes, think tags, and trailing punctuation
  assert.equal(api.sanitizeGeneratedTitle('<think>ok</think>\n标题：「OnePlus 12 无线 ADB 排查。」'), 'OnePlus 12 无线 ADB 排查');

  // Icon key for AI Auto-Rename must be valid 'sparkle' (never fallback to 'folder')
  assert.equal(api.resolveProjectIconKey('sparkle'), 'sparkle');
  assert.doesNotMatch(scriptSource, /makeProjectIconSvg\(\s*['"]spark['"]/);
});

test('v2.2.26 injects AI Rename right after native Rename on non-active sidebar menus and renames non-active chats natively', async () => {
  const env = createMiniDOM({
    href: 'https://gemini.google.com/app/active1111111111',
    fetchImpl: async () => ({
      status: 200,
      text: async () => JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'OnePlus Marble 热点排查' }] } }],
      }),
    }),
  });
  const sideNav = env.document.createElement('aside');
  sideNav.setAttribute('data-test-id', 'side-nav');

  const row = env.document.createElement('div');
  row.setAttribute('data-test-id', 'conversation');
  const link = env.document.createElement('a');
  link.setAttribute('href', '/app/other22222222222');
  link.textContent = 'OnePlus连接Marble热点网络排查';
  const moreBtn = env.document.createElement('button');
  moreBtn.setAttribute('aria-label', 'More options');
  moreBtn.setAttribute('aria-haspopup', 'menu');
  row.appendChild(link);
  row.appendChild(moreBtn);
  sideNav.appendChild(row);
  env.document.body.appendChild(sideNav);

  // Assign to a project so we also verify local project title update
  env.hookApi.createProject('Android', 'android');
  const pid = env.hookApi.loadProjectState().projects[0].id;
  env.hookApi.assignConversationToProject(pid, {
    convId: 'other22222222222',
    title: 'OnePlus连接Marble热点网络排查',
  });

  let submittedTitle = '';
  moreBtn.addEventListener('click', () => {
    const existing = env.document.querySelector('[role="menu"]');
    if (existing) existing.remove();
    const menu = env.document.createElement('div');
    menu.setAttribute('role', 'menu');
    const makeItem = (label) => {
      const btn = env.document.createElement('button');
      btn.setAttribute('role', 'menuitem');
      btn.setAttribute('aria-label', label);
      const icon = env.document.createElement('svg');
      const span = env.document.createElement('span');
      span.textContent = label;
      btn.appendChild(icon);
      btn.appendChild(span);
      return btn;
    };
    const shareBtn = makeItem('Share');
    const pinBtn = makeItem('Pin');
    const renameBtn = makeItem('Rename');
    const unreadBtn = makeItem('Mark as unread');
    const delBtn = makeItem('Delete');

    renameBtn.addEventListener('click', () => {
      menu.remove();
      const dialog = env.document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      const input = env.document.createElement('input');
      input.setAttribute('type', 'text');
      input.value = link.textContent;
      const confirmBtn = env.document.createElement('button');
      confirmBtn.textContent = 'Rename';
      confirmBtn.addEventListener('click', () => {
        submittedTitle = input.value;
        link.textContent = input.value;
        dialog.remove();
      });
      dialog.appendChild(input);
      dialog.appendChild(confirmBtn);
      env.document.body.appendChild(dialog);
    });

    menu.appendChild(shareBtn);
    menu.appendChild(pinBtn);
    menu.appendChild(renameBtn);
    menu.appendChild(unreadBtn);
    menu.appendChild(delBtn);
    env.document.body.appendChild(menu);
  });

  // 1. Open menu on NON-ACTIVE chat BEFORE configuring API key
  env.document.dispatch('pointerdown', { target: moreBtn });
  moreBtn.click();
  env.hookApi.syncMenuProjectItem();

  const menu = env.document.querySelector('[role="menu"]');
  const labels = Array.from(menu.children).map((el) => (el.getAttribute('aria-label') || el.textContent || '').trim());
  const renameIdx = labels.indexOf('Rename');
  const aiRenameIdx = labels.indexOf('AI Rename');
  assert.ok(aiRenameIdx >= 0, `AI Rename must appear on non-active sidebar chat even before API key is configured (got: ${labels.join(' | ')})`);
  assert.equal(aiRenameIdx, renameIdx + 1, `AI Rename must sit immediately after Rename (got: ${labels.join(' | ')})`);
  const aiItem = env.document.getElementById('gxu-menu-ai-rename');
  assert.ok(aiItem.querySelector('svg'), 'AI Rename row renders sparkle SVG icon');

  // 2. Clicking AI Rename without API key opens settings modal
  aiItem.click();
  assert.equal(env.document.getElementById('gxu-project-modal')?.getAttribute('data-open'), 'true');

  // 3. Configure API key, then force-rename the NON-ACTIVE chat
  env.hookApi.saveAutoRenameConfig({ enabled: false, apiUrl: '', apiKey: 'AIza-test', model: 'gemini-flash-lite-latest' });
  const res = await env.hookApi.runAiRenameForConversation('other22222222222', {
    force: true,
    fallbackTitle: 'OnePlus连接Marble热点网络排查',
  });
  assert.equal(res.ok, true, `expected non-active AI rename to succeed, got: ${JSON.stringify(res)}`);
  assert.equal(res.title, 'OnePlus Marble 热点排查');
  assert.equal(submittedTitle, 'OnePlus Marble 热点排查', 'submits generated title into native Rename dialog');
  assert.equal(
    env.hookApi.loadProjectState().projects[0].items[0].title,
    'OnePlus Marble 热点排查',
    'updates local project item title'
  );
});

test('v2.2.27 quick @ never matches a Skill whose description mentions @Executor/@Gemini Dev and filters to exact connector', async () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app' });
  const editor = env.document.createElement('div');
  editor.setAttribute('data-test-id', 'prompt-input');
  editor.setAttribute('data-lexical-editor', 'true');
  editor.setAttribute('contenteditable', 'true');
  editor.setAttribute('role', 'textbox');
  const p = env.document.createElement('p');
  editor.appendChild(p);
  env.document.body.appendChild(editor);

  let activePanel = null;
  const renderPanel = (items) => {
    if (activePanel) activePanel.remove();
    const panel = env.document.createElement('div');
    panel.id = 'at-mentions-v2-panel';
    for (const { title, desc } of items) {
      const btn = env.document.createElement('button');
      btn.setAttribute('role', 'menuitem');
      // Mimic Gemini Web skill/connector row where textContent includes BOTH title and description
      btn.textContent = `${title}\n${desc}`;
      const titleSpan = env.document.createElement('span');
      titleSpan.textContent = title;
      const descSpan = env.document.createElement('span');
      descSpan.textContent = desc;
      btn.appendChild(titleSpan);
      btn.appendChild(descSpan);
      btn.addEventListener('click', () => {
        const chip = env.document.createElement('span');
        chip.setAttribute('data-at-mention-chip', 'true');
        chip.textContent = title;
        p.appendChild(chip);
        panel.remove();
        activePanel = null;
      });
      panel.appendChild(btn);
    }
    env.document.body.appendChild(panel);
    activePanel = panel;
  };

  env.document.execCommand = (cmd, _ui, val) => {
    if (cmd === 'insertText') {
      if (val === '@') {
        // Initial unfiltered panel lists Skills first (description mentions @Gemini Dev and @Executor!)
        renderPanel([
          {
            title: 'ops-memory-rules',
            desc: 'Use whenever calling @Gemini Dev or @Executor tools, working on local files...',
          },
          {
            title: 'generate-fresh-ideas',
            desc: 'Use when the user wants fresh content ideas...',
          },
        ]);
      } else if (/executor/i.test(val)) {
        renderPanel([
          {
            title: 'ops-memory-rules',
            desc: 'Use whenever calling @Gemini Dev or @Executor tools...',
          },
          {
            title: 'Executor',
            desc: 'Run Executor tools',
          },
        ]);
      } else if (/gemini dev/i.test(val)) {
        renderPanel([
          {
            title: 'ops-memory-rules',
            desc: 'Use whenever calling @Gemini Dev or @Executor tools...',
          },
          {
            title: 'Gemini Dev',
            desc: 'Local workspace tools',
          },
        ]);
      }
      return true;
    }
    return true;
  };

  const res = await env.hookApi.insertQuickMentionTools(['Executor', 'Gemini Dev']);
  assert.equal(res.ok, true);
  assert.deepEqual(Array.from(res.inserted), ['Executor', 'Gemini Dev']);
  const attached = Array.from(env.hookApi.getAttachedMentionTitles(editor));
  assert.deepEqual(attached, ['executor', 'gemini dev'], 'must attach exact connectors, NEVER ops-memory-rules skill');
});

test('v2.2.28 remembers per-conversation model (Neon vs Carbon) and restores it stealthily on chat switch', async () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/convCarbon999999' });
  let currentModel = 'Neon';
  const pickerBtn = env.document.createElement('button');
  pickerBtn.setAttribute('data-test-id', 'bard-mode-menu-button');
  pickerBtn.textContent = currentModel;
  pickerBtn.setAttribute('aria-label', `Selected model: ${currentModel}`);

  let activeMenu = null;
  pickerBtn.addEventListener('click', () => {
    if (activeMenu) activeMenu.remove();
    const menu = env.document.createElement('div');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('data-test-id', 'gem-mode-menu');
    for (const name of ['Neon', 'Carbon']) {
      const item = env.document.createElement('button');
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('data-mode-id', name.toLowerCase());
      item.setAttribute('aria-checked', currentModel === name ? 'true' : 'false');
      item.textContent = name;
      item.addEventListener('click', () => {
        currentModel = name;
        pickerBtn.textContent = name;
        pickerBtn.setAttribute('aria-label', `Selected model: ${name}`);
        menu.remove();
        activeMenu = null;
      });
      menu.appendChild(item);
    }
    env.document.body.appendChild(menu);
    activeMenu = menu;
  });
  env.document.body.appendChild(pickerBtn);

  // Record Carbon for convCarbon999999 and Neon for convNeon111111
  assert.equal(env.hookApi.saveConvModelForConv('convCarbon999999', 'Carbon High'), true);
  assert.equal(env.hookApi.saveConvModelForConv('convNeon111111', 'Neon'), true);
  assert.equal(env.hookApi.getSavedModelForConv('convCarbon999999')?.norm, 'carbon');
  assert.equal(env.hookApi.getSavedModelForConv('convNeon111111')?.norm, 'neon');

  // While picker is currently on Neon, restoring convCarbon999999 switches it to Carbon
  const switched = await env.hookApi.restoreSavedModelForCurrentConv({ force: true });
  assert.equal(switched, true);
  assert.equal(currentModel, 'Carbon', 'stealthily switches picker to saved model Carbon');
  assert.equal(env.document.documentElement.classList.contains('gxu-auto-thinking-stealth'), false);
  const toast = env.document.getElementById('gxu-toast');
  assert.ok(toast && toast.className.includes('gxu-m3-toast'), 'uses unified M3 pill toast');
});

test('v2.2.28 export uses adaptive step-back on tight virtual windows, tolerates repeated short prompts, and renders M3 pill toast', async () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/longchat123456' });
  const scroller = env.scroller;
  scroller.clientHeight = 500;
  scroller.scrollHeight = 2000;
  scroller.scrollTop = 1500;
  const totalTurns = 20;
  // Tight 3-turn virtual window: 0.65 * 500 = 325px skips >3 turns and misses overlap,
  // while adaptive step-back (0.32 -> 160px) lands cleanly with overlap!
  let scrollEvents = 0;
  const render = () => {
    scrollEvents++;
    const startIdx = Math.min(totalTurns - 3, Math.max(0, Math.floor((scroller.scrollTop / 1500) * (totalTurns - 3))));
    const nodes = [];
    for (let i = startIdx; i < startIdx + 3; i++) {
      const turn = env.document.createElement('user-query');
      const line = env.document.createElement('p');
      line.className = 'query-text-line';
      line.textContent = i === 5 || i === 6 || i === 12 ? '继续' : `Turn ${i + 1}`;
      turn.appendChild(line);
      nodes.push(turn);
      const reply = env.document.createElement('model-response');
      const md = env.document.createElement('div');
      md.className = 'markdown';
      md.textContent = `Reply ${i + 1}`;
      reply.appendChild(md);
      nodes.push(reply);
    }
    scroller.replaceChildren(...nodes);
  };
  render();
  scroller.addEventListener('scroll', render);

  const result = await env.hookApi.exportConversationMarkdown({ interval: 3, idlePolls: 1, timeout: 5000 });
  assert.ok(result, 'adaptive step-back succeeds on tight virtual window with repeated short prompts');
  const gotUsers = exportedUserTexts(result.markdown);
  assert.equal(gotUsers.length, totalTurns, `expected ${totalTurns} turns, got ${gotUsers.length} (scrollEvents=${scrollEvents}, top=${scroller.scrollTop}): ${gotUsers.join(', ')}`);
  const exportToast = env.document.getElementById('gxu-export-toast');
  assert.ok(exportToast && exportToast.className.includes('gxu-m3-toast'), 'export uses M3 pill toast');
  assert.equal(exportToast.getAttribute('data-state'), 'done');
});

test('v2.2.29 Auto Thinking pill opens M3 dropdown menu to pick both default model and thinking level (High/Medium/Low/Off)', async () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app' });
  const btn = env.document.getElementById('gxu-auto-high-btn');
  const menu = env.document.getElementById('gxu-auto-high-menu');
  const label = env.document.getElementById('gxu-auto-high-label');
  assert.ok(btn && menu && label, 'mounts #gxu-auto-high-btn, #gxu-auto-high-menu, and #gxu-auto-high-label');
  assert.equal(menu.getAttribute('data-open'), 'false');

  // Clicking opens dropdown instead of cycling
  btn.click();
  assert.equal(menu.getAttribute('data-open'), 'true');
  const modelOpts = Array.from(menu.querySelectorAll('[data-section="model"]'));
  const thinkingOpts = Array.from(menu.querySelectorAll('[data-section="thinking"]'));
  assert.ok(modelOpts.some((el) => el.getAttribute('data-value') === 'Neon'), 'lists Neon in Default model section');
  assert.ok(modelOpts.some((el) => el.getAttribute('data-value') === 'Carbon'), 'lists Carbon in Default model section');
  assert.deepEqual(
    thinkingOpts.map((el) => el.getAttribute('data-value')),
    ['high', 'medium', 'low', 'off'],
    'lists High, Medium, Low, Off in Thinking level section'
  );

  // Select Carbon + Low
  const carbonOpt = modelOpts.find((el) => el.getAttribute('data-value') === 'Carbon');
  carbonOpt.click();
  assert.equal(env.hookApi.getDefaultModelPreference(), 'Carbon');
  assert.equal(label.textContent, 'Carbon · High');

  const lowOpt = Array.from(menu.querySelectorAll('[data-section="thinking"]')).find((el) => el.getAttribute('data-value') === 'low');
  lowOpt.click();
  assert.equal(label.textContent, 'Carbon · Low');

  const offOpt = Array.from(menu.querySelectorAll('[data-section="thinking"]')).find((el) => el.getAttribute('data-value') === 'off');
  offOpt.click();
  assert.equal(label.textContent, 'Carbon');

  const keepOpt = Array.from(menu.querySelectorAll('[data-section="model"]')).find((el) => el.getAttribute('data-value') === '');
  keepOpt.click();
  assert.equal(env.hookApi.getDefaultModelPreference(), '');
  assert.equal(label.textContent, 'Auto: OFF');

  // Verify SVG icons in #gxu-auto-high-btn and #gxu-auto-high-menu use explicit width/height + class attr (never SVGAnimatedString className!)
  const caretSvg = btn.querySelector('svg');
  assert.equal(caretSvg.getAttribute('class'), 'gxu-auto-caret');
  assert.equal(caretSvg.getAttribute('width'), '12');
  assert.equal(caretSvg.getAttribute('height'), '12');
  const checkSvg = menu.querySelector('svg');
  assert.equal(checkSvg.getAttribute('class'), 'gxu-lang-check');
  assert.equal(checkSvg.getAttribute('width'), '14');
  assert.equal(checkSvg.getAttribute('height'), '14');
});

test('v2.2.31 Quick @ preset modal offers visual chip editor + 1-click batch tool rename across all presets', () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app' });
  env.hookApi.openQuickMentionPresetsModal();
  const pool = env.document.getElementById('gxu-qm-tool-pool');
  assert.ok(pool, 'mounts visual tool pool');

  // Click Gemini Dev tool chip to batch-rename it to Log Dev across ALL presets in 1 step
  const geminiChip = pool.querySelector('[data-pool-tool="Gemini Dev"]');
  assert.ok(geminiChip, 'shows Gemini Dev chip in tool pool');
  geminiChip.click();

  const renameInput = env.document.getElementById('gxu-qm-rename-input');
  const applyBtn = env.document.getElementById('gxu-qm-rename-apply');
  assert.ok(renameInput && applyBtn, 'shows inline batch rename input');
  renameInput.value = 'Log Dev';
  applyBtn.click();

  env.document.getElementById('gxu-qm-save-btn').click();
  const saved = env.hookApi.loadQuickMentionPresets();
  assert.deepEqual(
    JSON.parse(JSON.stringify(saved.map((p) => ({ label: p.label, tools: p.tools })))),
    [
      { label: 'Executor + Log Dev', tools: ['Executor', 'Log Dev'] },
      { label: 'Executor', tools: ['Executor'] },
      { label: 'Log Dev', tools: ['Log Dev'] },
    ],
    '1-click batch rename updates all labels and tools across every preset'
  );
});

test('v2.2.32 export handles Windows DPI-clamped scrollTop (maxScroll - 4px) cleanly as full export without false failure', async () => {
  const env = createMiniDOM({ href: 'https://gemini.google.com/u/1/app/dpichat999999' });
  const scroller = env.scroller;
  scroller.clientHeight = 800;
  scroller.scrollHeight = 4000;
  let rawTop = 3196;
  Object.defineProperty(scroller, 'scrollTop', {
    get() { return rawTop; },
    // Simulate Windows 125%/150% DPI clamping 4px short of integer maxScroll (3200)
    set(v) { rawTop = Math.min(3196, Math.max(0, v)); },
  });
  setExportTurns(env, [1, 2, 3, 4, 5, 6]);

  const result = await env.hookApi.exportConversationMarkdown({ interval: 3, idlePolls: 1, timeout: 2000 });
  assert.ok(result && !result.partial, 'DPI-clamped scroller completes full export cleanly');
  assert.equal(exportedUserTexts(result.markdown).length, 6);
  const toast = env.document.getElementById('gxu-export-toast');
  assert.equal(toast.getAttribute('data-state'), 'done');
});

test('v2.2.33 mergeProjectStates prunes superseded removedChats tombstones and fresh-browser WebDAV pull skips redundant PUT', async () => {
  const methods = [];
  const remotePayload = {
    version: 1,
    sectionCollapsed: false,
    updatedAt: 2000,
    deletedProjects: {},
    removedChats: {},
    projects: [
      {
        id: 'proj_android',
        name: 'Android',
        color: '#4c8df6',
        icon: 'android',
        iconId: 12,
        updatedAt: 2000,
        items: [{ convId: 'abc1234567890123', title: 'ColorOS Native', addedAt: 2000 }],
      },
    ],
  };
  const env = createMiniDOM({
    href: 'https://gemini.google.com/u/1/app',
    wizEmail: 'dogefotp@gmail.com',
    fetchImpl: async (url, opts) => {
      if (String(url).includes('webdav.example.com')) {
        methods.push(opts?.method || 'GET');
        return { status: 200, text: async () => JSON.stringify(remotePayload) };
      }
      return { status: 404, text: async () => '' };
    },
  });

  // 1. Superseded removedChats tombstone (1000 < addedAt 2000) is pruned after merge
  const merged = env.hookApi.mergeProjectStates(
    { version: 1, removedChats: { abc1234567890123: 1000 }, projects: [] },
    remotePayload
  );
  assert.equal(merged.projects[0].items.length, 1);
  assert.equal(merged.removedChats.abc1234567890123, undefined, 'prunes superseded removedChats tombstone');

  // 2. Fresh browser sync pulls remote without issuing an unnecessary PUT
  env.window.WIZ_global_data = { oPEP7c: 'dogefotp@gmail.com' };
  env.storage.set('gxu_ut_webdav_cfg_v1', JSON.stringify({ enabled: true, url: 'https://webdav.example.com/dav', path: 'gemini-projects.json', autoSync: true }));
  const res = await env.hookApi.syncProjectsWithWebDav({ silent: true });
  assert.equal(res.ok, true);
  assert.deepEqual(methods, ['GET'], 'fresh browser pull skips redundant PUT when state matches remote');
});
