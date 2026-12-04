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
  fetchImpl = async () => ({ ok: false, status: 500, text: async () => '' }),
} = {}) {
  const storage = new Map();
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
        width: '',
        _props: new Map(),
        setProperty(k, v) { self.style._props.set(k, String(v)); },
        removeProperty(k) {
          self.style._props.delete(k);
          if (k === 'left') self.style.left = '';
          if (k === 'top') self.style.top = '';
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

    click() {
      this.dispatch('click');
    }

    getBoundingClientRect() {
      return this._rect;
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
      const tokens = sel.trim().split(/\s+/).filter(Boolean);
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

  const windowObj = {
    innerWidth: 1440,
    innerHeight: 900,
    addEventListener() {},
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
      overflowY: el?.id === 'chat-history' ? 'auto' : 'visible',
      backgroundColor: theme === 'dark-theme' ? 'rgb(19, 19, 20)' : 'rgb(255, 255, 255)',
    }),
    MutationObserver: FakeMutationObserver,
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
  return { hookApi, document, footerRow, profileBlock, gearBtn, scroller, storage, sidenav };
}

test('v1.6.0 uses Gemini Companion identity, blue icon, English UI labels, matches metadata, and avoids innerHTML', () => {
  assert.match(scriptSource, /@name\s+Gemini Companion/);
  assert.match(metaSource, /@name\s+Gemini Companion/);
  assert.match(scriptSource, /@icon\s+data:image\/svg\+xml/);
  assert.match(scriptSource, /@version\s+1\.6\.0/);
  assert.match(metaSource, /@version\s+1\.6\.0/);
  assert.doesNotMatch(scriptSource, /\.innerHTML\s*=/);
  assert.doesNotMatch(scriptSource, /Gemini 用量限额|5 小时限额|周限额|后重置/, 'UI labels must be English');
  assert.match(scriptSource, /\.gxu-avatar-quota\s+\*\s*\{[\s\S]*?pointer-events:\s*none;/);
  assert.match(scriptSource, /Usage limits/);
  assert.match(scriptSource, /5-hour limit/);
  assert.match(scriptSource, /Weekly limit/);
  assert.match(scriptSource, /PROJECT_ICONS/);
  assert.match(scriptSource, /\.gxu-proj-row\[data-active="true"\]/);
  assert.match(scriptSource, /Auto: Medium/);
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
  const topPx = parseInt(badge.style.top, 10);
  assert.equal(badge.hasAttribute('data-hidden'), false);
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
  assert.equal(convLink.getAttribute('data-gxu-proj-dot'), 'true', 'sets CSS-only project dot attribute on native sidebar link without mutating React children');
  assert.equal(convLink.querySelector('.gxu-conv-project-dot'), null, 'never appends child DOM nodes inside React conversation link');

  // Moving to p2 automatically removes from p1
  env.hookApi.assignConversationToProject(p2.id, {
    convId: 'c919fcece40da601',
    title: 'Conduit 项目阶段四修复',
  });
  assert.equal(env.hookApi.findProjectByConversation('c919fcece40da601')?.id, p2.id);

  // Inject "Project: VPS" into sidebar conversation menu
  env.document.dispatch('pointerdown', { target: convRow });
  const sidebarMenu = env.document.createElement('div');
  sidebarMenu.setAttribute('role', 'menu');
  sidebarMenu._rect = { left: 252, top: 435, right: 444, bottom: 592, width: 192, height: 157 };
  for (const label of ['Share', 'Pin', 'Rename', 'Delete']) {
    const item = env.document.createElement('div');
    item.setAttribute('role', 'menuitem');
    item.textContent = label;
    sidebarMenu.appendChild(item);
  }
  env.document.body.appendChild(sidebarMenu);

  env.hookApi.syncMenuProjectItem();
  const injected = sidebarMenu.querySelector('#gxu-menu-project-item');
  assert.ok(injected, 'Move to Project item injected into sidebar conversation menu');
  assert.match(injected.textContent, /Project: VPS/);
  assert.ok(injected.querySelector('.gxu-submenu-arrow'), 'renders right submenu arrow indicator');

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
