// ==UserScript==
// @name         Gemini Companion
// @namespace    https://github.com/nonlog/my_scripts
// @version      2.2.38
// @description  Gemini Web companion: native Google Gemini M3 design language, 5h/weekly usage quotas, compact top sidebar nav with Connectors shortcut & folded More menu, sidebar Projects (63 deduplicated Google Lumi monochrome SVG icons, sidenav-island-host support, new-chat-in-project, active project pill, Replace Notebooks & WebDAV sync), AI Auto-Rename (default gemini-flash-lite-latest), quick @ connector preset button (Executor / Gemini Dev / Dual), full-history Markdown export, Auto Medium/High thinking level, Chinese/English UI, and right-side turn timeline.
// @icon         data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 108 108'%3E%3Crect width='108' height='108' rx='26' fill='%231A73E8'/%3E%3Cpath d='M54 24C57 41 67 51 84 54C67 57 57 67 54 84C51 67 41 57 24 54C41 51 51 41 54 24Z' fill='%23FFFFFF'/%3E%3C/svg%3E
// @homepage     https://github.com/nonlog/my_scripts
// @supportURL   https://github.com/nonlog/my_scripts/issues
// @updateURL    https://raw.githubusercontent.com/nonlog/my_scripts/master/gemini-companion.meta.js
// @downloadURL  https://raw.githubusercontent.com/nonlog/my_scripts/master/gemini-companion.user.js
// @match        https://gemini.google.com/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      *
// ==/UserScript==

(() => {
  'use strict';

  if (window.top !== window.self) return;

  const INSTANCE_ID = 'gxu_' + Math.random().toString(36).slice(2) + '_' + Date.now();

  // Clean up any older instance + DOM nodes if hot-reloaded or duplicated across script managers/sandboxes
  try {
    if (typeof CustomEvent === 'function' && typeof document?.dispatchEvent === 'function') {
      document.dispatchEvent(new CustomEvent('gxu-companion-cleanup', { detail: { instanceId: INSTANCE_ID } }));
    }
  } catch {
    // Ignore
  }
  try {
    window.__GXU_COMPANION_CLEANUP__?.();
  } catch {
    // Ignore
  }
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
    'gxu-nav-connectors-item',
    'gxu-quick-mention-btn',
    'gxu-quick-mention-menu',
  ]) {
    const matches = document.querySelectorAll?.(`#${staleId}`) || [];
    if (matches.length > 0) {
      for (const node of Array.from(matches)) node.remove?.();
    } else {
      document.getElementById?.(staleId)?.remove?.();
    }
  }
  for (const staleEl of Array.from(
    document.querySelectorAll?.('[data-gxu-connectors-row="true"], [data-gxu-more-folded="true"], .gxu-all-proj-icon, .gxu-quick-mention-btn, #gxu-menu-project-item, #gxu-menu-project-remove') || []
  )) {
    staleEl.remove?.();
  }

  const ORIGIN = 'https://gemini.google.com';
  const GRAPHQL_PATH = '/_/BardChatUi/graphql/schemas/GEMINI_WEB_GRAPHQL/executeQuery';
  const ASSET_BASE = 'https://www.gstatic.com/bg3/boq-bard-web/islands/assets/';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const DEFAULT_SIGNATURES = [
    '2/5lDNmBrHIZkSoin7wYb4bP/STTnKMgWgTsrorauoKeg=',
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
      includeUsageLimits: true,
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
      includeUsageLimits: true,
      workspaceRequest: { recommendationsForSurfaceRequests: [] },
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
    autoHigh: 'gxu_ut_auto_high_thinking_v1', // 'high' | 'medium' | 'low' | 'off'
    defaultModel: 'gxu_ut_default_model_v1', // '' | 'Neon' | 'Carbon' | ...
    replaceNotebooks: 'gxu_ut_replace_notebooks_v1', // '1' | '0'
    compactTopNav: 'gxu_ut_compact_top_nav_v1', // '1' | '0'
    quickMentionEnabled: 'gxu_ut_quick_mention_enabled_v1', // '1' | '0'
    quickMentionPresets: 'gxu_ut_quick_mention_presets_v1',
    quickPromptPresets: 'gxu_ut_quick_prompt_presets_v1',
    webdav: 'gxu_ut_webdav_cfg_v1',
    autoRename: 'gxu_ut_auto_rename_cfg_v1',
    autoRenamedIds: 'gxu_ut_auto_renamed_ids_v1',
    cachePrefix: 'gxu_ut_quota_cache_v1_',
    bookmarksPrefix: 'gxu_ut_bookmarks_v1_',
    projectsPrefix: 'gxu_ut_projects_v1_',
    convModelsPrefix: 'gxu_ut_conv_models_v1_',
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
    queueNativeTranslation(document.body);
    flushNativeTranslations();
    if (uiRefs.autoHighBtn) uiRefs.autoHighBtn.textContent = isAutoHighEnabled()
      ? uiText('Auto High: ON', '自动高思考：开') : uiText('Auto High: OFF', '自动高思考：关');
    renderQuotaUI();
    syncWorkspaceModeUI();
    syncTimeline();
    renderProjectsSection(true);
    syncNativeConversationDots();
    for (const item of document.querySelectorAll('#gxu-menu-export-md, #gxu-menu-project-item, #gxu-menu-project-remove')) item.remove();
    syncMenuExportItem();
    syncMenuProjectItem();
    syncQuickMentionButton();
  }

  // Native labels retain their exact source values, including whitespace. Script UI
  // continues to use localizedNodes above and is excluded from this observer.
  const NATIVE_UI_ZH = new Map(Object.entries({
    'New chat': '新建对话', 'Images': '图片', 'Scheduled': '定时任务',
    'Connectors': '连接器', 'More': '更多', 'Notebooks': '笔记本',
    'New notebook': '新建笔记本', 'Projects': '项目', 'New project': '新建项目',
    'All': '全部', 'Recent': '最近', 'Pinned': '已置顶', 'Show more': '展开更多',
    'Show less': '收起', 'Search': '搜索', 'Temporary chat': '临时对话',
    'Activity': '活动记录', 'Settings': '设置', 'Help': '帮助', 'Gems': 'Gems 智能体',
    'Account': '账号', 'Usage limits': '用量限制', 'Manage subscription': '管理订阅',
    'Preferences': '偏好设置', 'Personal Intelligence': '个人智能', 'Avatar': '头像',
    'Theme': '主题', 'Dark': '深色', 'Light': '浅色', 'System': '跟随系统',
    'Task settings': '任务设置', 'Browser': '浏览器', 'Channels': '频道',
    'Cart and orders': '购物车与订单', 'Media watermark': '媒体水印',
    'Developer Mode': '开发者模式', 'Keyboard shortcuts': '键盘快捷键',
    'Data & privacy': '数据与隐私', 'Gemini Apps Activity': 'Gemini 应用活动记录',
    'Connected apps': '已关联的应用', 'Extensions': '扩展程序', 'Public links': '公开链接',
    'Sign out': '退出登录', 'Send feedback': '发送反馈', 'Privacy': '隐私',
    'Terms': '条款', 'Manage your Google Account': '管理你的 Google 账号',
    'From your IP address': '根据你的 IP 地址',
    'Based on your places (Home)': '根据你的地点（家）', 'Update location': '更新位置',
    'Location': '位置', 'Get app': '获取应用', 'Where should we start?': '我们从哪里开始？',
    'Ask Gemini': '向 Gemini 提问', 'Enter a prompt here': '在此输入提示词',
    'Chat': '对话', 'Task': '任务', 'Tools': '工具', 'Fast': '快速', 'Thinking': '思考',
    'Pro': '专业', 'High': '高', 'Medium': '中', 'Low': '低',
    'Deep Research': '深度研究', 'Canvas': '画布', 'Create image': '生成图片',
    'Add files': '添加文件', 'Upload files': '上传文件', 'Add from Drive': '从云端硬盘添加',
    'Send': '发送', 'Stop': '停止', 'Copy': '复制', 'Edit': '编辑',
    'Share & export': '分享与导出', 'Good response': '回答不错', 'Bad response': '回答欠佳',
    'Regenerate': '重新生成', 'Listen': '朗读',
    'Settings & help': '设置与帮助', 'Help & feedback': '帮助与反馈',
    'Search chats': '搜索对话', 'Search for chats': '搜索对话', 'Your chats': '你的对话',
    'Chats': '对话', 'New Gem': '新建 Gem', 'Explore Gems': '探索 Gems',
    'Saved info': '已保存的信息', 'Personal context': '个人背景信息',
    'Appearance': '外观', 'Use system theme': '使用系统主题',
    'Select theme': '选择主题', 'Open menu': '打开菜单', 'Close menu': '关闭菜单',
    'Expand menu': '展开菜单', 'Collapse menu': '收起菜单', 'Main menu': '主菜单',
    'Google Account': 'Google 账号', 'Upgrade': '升级', 'Try Gemini Advanced': '试用 Gemini Advanced',
    'Manage apps': '管理应用', 'Notifications': '通知', 'Language': '语言',
    'General': '常规', 'Cancel': '取消', 'Save': '保存', 'Done': '完成',
    'Close': '关闭', 'Back': '返回', 'Next': '下一步', 'Learn more': '了解更多',
    'Copy response': '复制回答', 'Edit prompt': '编辑提示词', 'Retry': '重试',
    'Stop response': '停止回答', 'Stop generating': '停止生成',
    'Read aloud': '朗读', 'Show thinking': '显示思考过程', 'Hide thinking': '隐藏思考过程',
    'View other drafts': '查看其他草稿', 'Export to Docs': '导出到文档',
    'Draft in Gmail': '在 Gmail 中创建草稿', 'Create public link': '创建公开链接',
    'Upload from computer': '从电脑上传', 'Take a photo': '拍照',
    'Use microphone': '使用麦克风', 'Start voice input': '开始语音输入',
    'Create images': '生成图片', 'Create videos': '生成视频', 'Guided Learning': '引导式学习',
    'Add photos & files': '添加照片和文件', 'Sources': '来源', 'Show drafts': '显示草稿',
    'More uploads': '更多上传方式', 'Adapts to your needs': '根据需求自动调整',
    'Everyday help': '日常辅助', 'Deeper analysis': '深度分析',
    'Code & complex work': '编程与复杂任务', 'Thinking level': '思考强度',
    'Library': '媒体库', 'Turn on temporary chat': '开启临时对话',
    'Turn off temporary chat': '关闭临时对话', 'Daily brief': '每日简报',
    'Close sidebar': '收起侧边栏', 'Open sidebar': '展开侧边栏',
    'In progress': '进行中', 'Share conversation': '分享对话',
    'Pin': '置顶', 'Unpin': '取消置顶', 'Rename': '重命名',
    'Mark as unread': '标为未读', 'Mark as read': '标为已读', 'Delete': '删除',
    'Dictate': '语音输入', 'Switch model': '切换模型', 'More options': '更多选项',
    'New conversation': '新建对话', 'Chat history': '对话历史',
    'Model': '模型', 'Default': '默认', 'Auto': '自动',
  }));
  const nativeUiLookup = new Map(Array.from(NATIVE_UI_ZH, ([en, zh]) => [en.toLowerCase(), zh]));
  const NATIVE_SAFE_ATTRIBUTES = ['placeholder', 'aria-label', 'title'];
  const NATIVE_PROTECTED_SELECTOR = [
    'script', 'style', 'noscript', 'template', 'svg', 'mat-icon', '.material-icons',
    '.google-symbols', '[contenteditable]', 'textarea', 'input', 'pre', 'code',
    'user-query', '.user-query-container', '[data-test-id="user-query"]',
    '[data-message-author-role="user"]', 'message-content', '.message-content',
    '.markdown', '.markdown-main-panel', '[data-test-id="model-response-text"]',
    '[data-inline-copy-host]', '[data-message-content]',
    '[data-test-id="conversation-title"]', '[data-testid="conversation-title"]',
    '.conversation-title', '.conversation-items-container', '[data-conversation-id]',
    '[data-test-id="conversation"]', '[data-testid="conversation"]',
    '[data-notebook-id]', '[data-project-id]', '.notebook-title', '.notebook-name',
    '.project-title', '.project-name', '[data-test-id*="notebook-title"]',
    '[data-test-id*="notebook-name"]', '[data-test-id*="project-title"]',
    '[data-test-id*="project-name"]', '[data-testid*="notebook-title"]',
    '[data-testid*="project-title"]', '[data-test-id="user-content"]',
  ].join(',');
  const NATIVE_RESPONSE_SELECTOR = 'model-response, response-container, .model-response, [data-message-author-role="model"], [data-model-response-turn-id]';
  const NATIVE_CONTROL_SELECTOR = 'button, [role="button"], [role="toolbar"], [role="menuitem"]';
  const nativeOriginals = new WeakMap();
  const nativeTranslatedNodes = new Set();
  const nativePendingRoots = new Set();
  let nativeLanguageObserver = null;
  let nativeLanguageTimer = null;
  let nativeLanguageApplying = false;

  function translateNativeLabel(value) {
    if (typeof value !== 'string') return value;
    const parts = value.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const label = parts[2].replace(/\s+/g, ' ');
    let translated = nativeUiLookup.get(label.toLowerCase());
    // Only closed, anchored UI phrases are templates. Never interpolate user names.
    if (!translated) {
      const location = label.match(/^Based on your places \((Home|Work)\)$/i);
      const shortcut = label.match(/^(New chat|Search chats|Search|Settings|Dictate|Switch model)\s*\(((?:Ctrl|Alt|Shift|Meta|Cmd|⌘|⌥|\^|⇧)+(?:\s*\+\s*(?:[A-Z0-9]|Ctrl|Alt|Shift|Meta|Cmd))+|(?:⌘|⌥|\^|⇧)+[A-Z0-9])\)$/i);
      if (location) translated = '根据你的地点（' + (location[1].toLowerCase() === 'home' ? '家' : '工作地点') + '）';
      else if (shortcut) translated = nativeUiLookup.get(shortcut[1].toLowerCase()) + ' (' + shortcut[2] + ')';
    }
    return translated ? parts[1] + translated + parts[3] : value;
  }

  function isNativeProtected(element) {
    if (!element || element.nodeType !== 1) return true;
    if (element.closest(NATIVE_PROTECTED_SELECTOR) || isOwnNode(element)) return true;
    const gxuAncestor = element.closest('[id^="gxu-"], [class^="gxu-"]');
    if (gxuAncestor && gxuAncestor !== document.documentElement && gxuAncestor !== document.body) return true;
    // Sidebar resource links carry arbitrary user names in both text and attributes.
    const resource = element.closest('a[href]');
    if (resource && /\/(?:app|chat|notebooks?|projects?)\/[^/?#]+/i.test(resource.getAttribute('href') || '')) return true;
    if (element.closest(NATIVE_RESPONSE_SELECTOR) && !element.closest(NATIVE_CONTROL_SELECTOR)) return true;
    return false;
  }

  function nativeChineseEnabled() {
    // Auto restores the site's own language. Explicit Chinese enables the overlay.
    return getLanguagePreference() === 'zh';
  }

  function updateNativeValue(node, property, enabled) {
    const read = () => property === 'nodeValue' ? node.nodeValue : node.getAttribute(property);
    const write = value => {
      if (property === 'nodeValue') node.nodeValue = value;
      else node.setAttribute(property, value);
    };
    const value = read();
    let records = nativeOriginals.get(node);
    let record = records?.get(property);
    if (record && value !== record.translated) {
      // Angular may reuse a node for a new label while Chinese is active.
      records.delete(property);
      record = null;
    }
    if (!enabled) {
      if (record) {
        write(record.original);
        records.delete(property);
      }
    } else if (!record && value !== null) {
      const translated = translateNativeLabel(value);
      if (translated !== value) {
        if (!records) nativeOriginals.set(node, records = new Map());
        records.set(property, { original: value, translated });
        nativeTranslatedNodes.add(node);
        write(translated);
      }
    }
    if (!records?.size) nativeTranslatedNodes.delete(node);
  }

  function restoreNativeNode(node) {
    for (const property of Array.from(nativeOriginals.get(node)?.keys() || [])) updateNativeValue(node, property, false);
  }

  function translateNativeRoot(root) {
    const enabled = nativeChineseEnabled();
    const pending = [root];
    while (pending.length) {
      const node = pending.pop();
      if (!node) continue;
      const element = node.nodeType === 1 ? node : node.parentElement;
      if (isNativeProtected(element)) {
        restoreNativeNode(node);
        if (node.nodeType === 1 && element.closest(NATIVE_RESPONSE_SELECTOR) && !element.closest(NATIVE_PROTECTED_SELECTOR) && !isOwnNode(element)) {
          for (const child of node.childNodes) pending.push(child);
        }
        continue;
      }
      // Hidden branches are visited when shown by a class/style/aria-hidden mutation.
      if (element.closest('[hidden], [aria-hidden="true"]')) continue;
      if (node.nodeType === 3) {
        if (!element.getClientRects || element.getClientRects().length) updateNativeValue(node, 'nodeValue', enabled);
      } else if (node.nodeType === 1) {
        if (!element.getClientRects || element.getClientRects().length) {
          for (const property of NATIVE_SAFE_ATTRIBUTES) {
            // A container's accessible name may include a user title or message.
            if (!element.querySelector(NATIVE_PROTECTED_SELECTOR)) updateNativeValue(element, property, enabled);
          }
        }
        // Response shells can contain both prose and native action toolbars.
        for (const child of node.childNodes) pending.push(child);
      }
    }
  }

  function flushNativeTranslations() {
    if (nativeLanguageApplying) return;
    if (nativeLanguageTimer !== null) clearTimeout(nativeLanguageTimer);
    nativeLanguageTimer = null;
    nativeLanguageApplying = true;
    try {
      for (const node of nativeTranslatedNodes) {
        const element = node.nodeType === 1 ? node : node.parentElement;
        if (!nativeChineseEnabled() || !node.isConnected || isNativeProtected(element)) restoreNativeNode(node);
      }
      const roots = Array.from(nativePendingRoots);
      nativePendingRoots.clear();
      for (const root of roots) if (root.isConnected) translateNativeRoot(root);
    } finally {
      nativeLanguageApplying = false;
    }
  }

  function queueNativeTranslation(root) {
    if (!root) return;
    const element = root.nodeType === 1 ? root : root.parentElement;
    // Do not skip a response shell here, since its action buttons are eligible.
    if (!element || element.closest(NATIVE_PROTECTED_SELECTOR) || isOwnNode(element)) return;
    for (const queued of nativePendingRoots) {
      if (queued === root || queued.contains?.(root)) return;
      if (root.contains?.(queued)) nativePendingRoots.delete(queued);
    }
    nativePendingRoots.add(root);
    if (nativeLanguageTimer === null) nativeLanguageTimer = setTimeout(flushNativeTranslations, 60);
  }

  function handleNativeMutations(mutations) {
    for (const mutation of mutations) {
      if (mutation.type === 'characterData') {
        const record = nativeOriginals.get(mutation.target)?.get('nodeValue');
        if (!record || mutation.target.nodeValue !== record.translated) queueNativeTranslation(mutation.target);
      } else if (mutation.type === 'attributes') {
        const record = nativeOriginals.get(mutation.target)?.get(mutation.attributeName);
        if (!record || mutation.target.getAttribute(mutation.attributeName) !== record.translated) queueNativeTranslation(mutation.target);
      } else {
        for (const node of mutation.addedNodes) queueNativeTranslation(node);
        if (mutation.removedNodes.length) queueNativeTranslation(mutation.target);
      }
    }
  }

  function startNativeTranslations() {
    if (nativeLanguageObserver || !document.body) return;
    nativeLanguageObserver = new MutationObserver(handleNativeMutations);
    nativeLanguageObserver.observe(document.body, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: [...NATIVE_SAFE_ATTRIBUTES, 'class', 'style', 'hidden', 'aria-hidden', 'href', 'contenteditable'],
    });
    queueNativeTranslation(document.body);
  }

  function stopNativeTranslations() {
    nativeLanguageObserver?.disconnect();
    nativeLanguageObserver = null;
    if (nativeLanguageTimer !== null) clearTimeout(nativeLanguageTimer);
    nativeLanguageTimer = null;
    nativePendingRoots.clear();
    for (const node of nativeTranslatedNodes) restoreNativeNode(node);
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

  let cachedScriptAccountEmail = null;

  function getAccountEmail() {
    try {
      const wiz = (typeof unsafeWindow !== 'undefined' && unsafeWindow?.WIZ_global_data) || window.WIZ_global_data;
      const wizEmail = typeof wiz?.oPEP7c === 'string' ? wiz.oPEP7c.trim().toLowerCase() : '';
      if (wizEmail && wizEmail.includes('@')) return wizEmail;
    } catch {
      // Ignore WIZ inspection errors
    }
    if (cachedScriptAccountEmail) return cachedScriptAccountEmail;
    try {
      const scripts = Array.from(document.scripts || document.querySelectorAll?.('script') || []);
      for (const sc of scripts) {
        const text = sc?.textContent || '';
        if (!text || !text.includes('oPEP7c')) continue;
        const m = text.match(/["']oPEP7c["']\s*:\s*["']([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})["']/);
        if (m?.[1]) {
          cachedScriptAccountEmail = m[1].trim().toLowerCase();
          return cachedScriptAccountEmail;
        }
      }
    } catch {
      // Ignore script tag inspection errors
    }
    try {
      const acctEl = document.querySelector?.(
        'a[aria-label*="Google Account"], button[aria-label*="Google Account"], a[aria-label*="Google 账号"], button[aria-label*="Google 账号"], a[aria-label*="Google 帳戶"], button[aria-label*="Google 帳戶"], a[aria-label*="@"], button[aria-label*="@"]'
      );
      const label = acctEl?.getAttribute?.('aria-label') || '';
      const match = label.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
      if (match) return match[0].trim().toLowerCase();
    } catch {
      // Ignore DOM inspection errors
    }
    return '';
  }

  function sanitizeEmailSlug(accountKey) {
    const clean = String(accountKey || '').trim().toLowerCase();
    if (!clean) return '';
    return clean.replace(/[^a-z0-9._-]/g, '_');
  }

  function getProjectAccountKey(accountOverride) {
    if (accountOverride !== undefined && accountOverride !== null && String(accountOverride).trim()) {
      const raw = String(accountOverride).trim();
      if (raw.startsWith('acct_')) return raw.toLowerCase();
      if (raw.includes('@')) return `acct_${raw.toLowerCase()}`;
      return raw;
    }
    const email = getAccountEmail();
    if (email) return `acct_${email}`;
    return getAccountIndex();
  }

  function resolveWizRpcPrefix(accountIndex) {
    try {
      const wiz = (typeof unsafeWindow !== 'undefined' && unsafeWindow?.WIZ_global_data) || window.WIZ_global_data;
      if (wiz && typeof wiz === 'object') {
        const expectedPrefix = getAccountPrefix(accountIndex);
        for (const val of Object.values(wiz)) {
          if (typeof val === 'string' && val.startsWith('/') && val.includes('/_/BardChatUi/')) {
            const candidate = val.slice(0, val.indexOf('/_/BardChatUi/'));
            if (!expectedPrefix || candidate === expectedPrefix) {
              return candidate;
            }
          }
        }
      }
    } catch {
      // Ignore WIZ inspection errors
    }
    return getAccountPrefix(accountIndex);
  }

  function buildExecuteQueryUrl(accountIndex, signature, variablesObj) {
    const prefix = resolveWizRpcPrefix(accountIndex);
    const url = new URL(`${prefix}${GRAPHQL_PATH}`, ORIGIN);
    try {
      const pageParams = new URLSearchParams(location.search || '');
      for (const flagKey of ['e', 'expflags', 'exprollouts', 'mendeldebug']) {
        const val = pageParams.get(flagKey);
        if (val) url.searchParams.set(flagKey, val);
      }
    } catch {
      // Ignore URL search parsing errors
    }
    url.searchParams.set('query_signature', signature);
    url.searchParams.set('variables', JSON.stringify(variablesObj));
    return url.toString();
  }

  function extractJsonPayloadsFromStream(rawText) {
    if (typeof rawText !== 'string') return [];
    const trimmed = rawText.trimStart().replace(/^\)\]\}'\s*/, '').trimStart();
    if (!trimmed || trimmed.startsWith('<')) return [];

    const out = [];
    const pushItem = (item) => {
      if (!item || typeof item !== 'object') return;
      if (Array.isArray(item)) {
        for (const sub of item) pushItem(sub);
        return;
      }
      if (typeof item.graphqlJson === 'string') {
        try {
          pushItem(JSON.parse(item.graphqlJson));
        } catch {
          // Ignore malformed nested graphqlJson
        }
      }
      out.push(item);
    };

    try {
      pushItem(JSON.parse(trimmed));
      return out;
    } catch {
      // Fall through to multi-chunk / @defer stream parser
    }

    let i = 0;
    const len = trimmed.length;
    while (i < len) {
      while (i < len && trimmed[i] !== '{' && trimmed[i] !== '[') i++;
      if (i >= len) break;
      const openCh = trimmed[i];
      const closeCh = openCh === '{' ? '}' : ']';
      let depth = 0;
      let inStr = false;
      let esc = false;
      let end = -1;
      for (let j = i; j < len; j++) {
        const ch = trimmed[j];
        if (inStr) {
          if (esc) {
            esc = false;
          } else if (ch === '\\') {
            esc = true;
          } else if (ch === '"') {
            inStr = false;
          }
          continue;
        }
        if (ch === '"') {
          inStr = true;
        } else if (ch === openCh) {
          depth++;
        } else if (ch === closeCh) {
          depth--;
          if (depth === 0) {
            end = j;
            break;
          }
        }
      }
      if (end < 0) break;
      try {
        pushItem(JSON.parse(trimmed.slice(i, end + 1)));
      } catch {
        // Ignore unparseable fragment
      }
      i = end + 1;
    }
    return out;
  }

  function collectUsageInfoNodes(node, depth = 0, seen = new Set(), out = []) {
    if (!node || typeof node !== 'object' || depth > 24 || seen.has(node)) return out;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) collectUsageInfoNodes(item, depth + 1, seen, out);
      return out;
    }
    if (Array.isArray(node.pools)) {
      out.push(node);
    }
    if (node.getUsageInfo && typeof node.getUsageInfo === 'object') {
      collectUsageInfoNodes(node.getUsageInfo, depth + 1, seen, out);
    }
    for (const [k, v] of Object.entries(node)) {
      if (k === 'errors' || k === 'extensions' || !v || typeof v !== 'object') continue;
      collectUsageInfoNodes(v, depth + 1, seen, out);
    }
    return out;
  }

  function parsePoolMetric(pool) {
    if (!pool || typeof pool.percentageUsed !== 'number' || !Number.isFinite(pool.percentageUsed) || pool.percentageUsed < 0) {
      return null;
    }
    const usedPct = Math.min(100, Math.max(0, Math.round(pool.percentageUsed * 100)));
    const resetRaw = pool.gxu?.windowRefreshesAt || pool.windowRefreshesAt || null;
    const resetMs = typeof resetRaw === 'string' ? Date.parse(resetRaw) : NaN;
    return {
      usedPct,
      remainingPct: Math.max(0, 100 - usedPct),
      resetAt: Number.isFinite(resetMs) ? resetMs : null,
      resetIso: typeof resetRaw === 'string' ? resetRaw : null,
    };
  }

  function parseGraphqlUsageResponse(rawText) {
    if (typeof rawText !== 'string') return { ok: false, reason: 'empty' };
    const trimmed = rawText.trimStart().replace(/^\)\]\}'\s*/, '').trimStart();
    if (!trimmed) return { ok: false, reason: 'empty' };
    if (trimmed.startsWith('<')) return { ok: false, reason: 'auth_html' };

    const payloads = extractJsonPayloadsFromStream(trimmed);
    if (payloads.length === 0) {
      return { ok: false, reason: 'invalid_json' };
    }

    const usageInfos = [];
    const seenNodes = new Set();
    let sawExplicitSignedOut = false;
    for (const item of payloads) {
      if (item && item.data && Object.prototype.hasOwnProperty.call(item.data, 'viewer') && item.data.viewer === null && !item.path) {
        sawExplicitSignedOut = true;
      }
      if (item?.data) {
        collectUsageInfoNodes(item.data, 0, seenNodes, usageInfos);
      } else {
        collectUsageInfoNodes(item, 0, seenNodes, usageInfos);
      }
    }

    if (usageInfos.length > 0) {
      let tier = '';
      let fiveHour = null;
      let weekly = null;
      for (const info of usageInfos) {
        if (!tier && typeof info.subscriptionTier === 'string' && info.subscriptionTier) {
          tier = info.subscriptionTier;
        }
        if (Array.isArray(info.pools)) {
          for (const pool of info.pools) {
            if (!pool) continue;
            if (!fiveHour && pool.poolType === 'GXU_FIVE_HOURLY') {
              fiveHour = parsePoolMetric(pool);
            } else if (!weekly && pool.poolType === 'GXU_WEEKLY') {
              weekly = parsePoolMetric(pool);
            }
          }
        }
      }
      if (fiveHour || weekly) {
        return {
          ok: true,
          tier,
          fiveHour,
          weekly,
          fetchedAt: Date.now(),
        };
      }
      if (!sawExplicitSignedOut) {
        return { ok: false, reason: 'no_pools' };
      }
    }

    if (sawExplicitSignedOut) {
      return { ok: false, reason: 'signed_out' };
    }

    const gqlError = payloads.find((p) => Array.isArray(p?.errors) && p.errors.length > 0)?.errors?.[0]?.message || '';
    return { ok: false, reason: 'graphql_error', message: gqlError };
  }

  function extractBundleUrlFromHtml(html) {
    if (typeof html !== 'string' || !html) return '';
    const fullMatch = html.match(/https:\/\/www\.gstatic\.com\/[^\s"'`<>]*UsagePage(?:Surface|Loading|[\w-]*)?-[\w-]+\.js/);
    if (fullMatch) return fullMatch[0];
    const relMatch = html.match(/@messages\/assets\/(UsagePage(?:Surface|Loading|[\w-]*)?-[\w-]+\.js)/) ||
      html.match(/(UsagePage(?:Surface|Loading|[\w-]*)?-[\w-]+\.js)/);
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
        --gxu-font: 'Google Sans Flex', 'Google Sans Text', 'Google Sans', Roboto, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        --gxu-text-primary: #1f1f1f;
        --gxu-text-secondary: #444746;
        --gxu-text-muted: #747775;
        --gxu-surface: #ffffff;
        --gxu-dialog-bg: #f8fafd;
        --gxu-surface-container: #f0f4f9;
        --gxu-surface-hover: rgba(31, 31, 31, 0.08);
        --gxu-pill-active: #d3e3fd;
        --gxu-pill-active-text: #041e49;
        --gxu-blue-pill-bg: #d3e3fd;
        --gxu-blue-pill-hover: #c2d7fb;
        --gxu-blue-pill-text: #041e49;
        --gxu-tonal-bg: #d3e3fd;
        --gxu-tonal-text: #041e49;
        --gxu-border: rgba(68, 71, 70, 0.16);
        --gxu-shadow: 0 8px 24px rgba(0, 0, 0, 0.14), 0 2px 6px rgba(0, 0, 0, 0.06);
        --gxu-track: rgba(68, 71, 70, 0.14);
        --gxu-accent-5h: #0b57d0;
        --gxu-accent-wk: #1a73e8;
        --gxu-accent-warn: #d97706;
        --gxu-accent-high: #b3261e;
        --gxu-tick-idle: rgba(68, 71, 70, 0.28);
        --gxu-tick-hover: rgba(31, 31, 31, 0.62);
        --gxu-tick-active: #1f1f1f;
        --gxu-highlight-ring: rgba(11, 87, 208, 0.18);
      }

      html[data-gxu-theme="dark"] {
        --gxu-text-primary: #e3e3e3;
        --gxu-text-secondary: #c4c7c5;
        --gxu-text-muted: #8e918f;
        --gxu-surface: #1f1f1f;
        --gxu-dialog-bg: #1e1f20;
        --gxu-surface-container: #282a2c;
        --gxu-surface-hover: rgba(255, 255, 255, 0.08);
        --gxu-pill-active: #282a2c;
        --gxu-pill-active-text: #e3e3e3;
        --gxu-blue-pill-bg: #a8c7fa;
        --gxu-blue-pill-hover: #bdd5fc;
        --gxu-blue-pill-text: #062e6f;
        --gxu-tonal-bg: #004a77;
        --gxu-tonal-text: #c2e7ff;
        --gxu-border: rgba(255, 255, 255, 0.12);
        --gxu-shadow: 0 8px 28px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(0, 0, 0, 0.30);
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
        z-index: 1100;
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
        width: 284px;
        padding: 16px 18px;
        border-radius: 24px;
        background: var(--gxu-surface);
        border: none;
        box-shadow: var(--gxu-shadow);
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
        position: relative;
        flex-wrap: nowrap;
        gap: 6px;
        margin-top: 11px;
        padding-top: 8px;
        border-top: 1px solid var(--gxu-border);
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        color: var(--gxu-text-muted);
      }

      #gxu-pop-updated {
        min-width: 0;
        margin-right: auto;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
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
        width: 296px;
        max-width: calc(100vw - 80px);
        padding: 14px 16px;
        border-radius: 20px;
        background: var(--gxu-surface);
        border: none;
        box-shadow: var(--gxu-shadow);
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
      html.gxu-auto-thinking-stealth [data-base-ui-portal],
      html.gxu-quick-mention-stealth .cdk-overlay-pane.at-mentions-menu-redesign-panel,
      html.gxu-quick-mention-stealth #at-mentions-v2-panel,
      html.gxu-quick-mention-stealth [data-base-ui-portal]:has(#at-mentions-v2-panel) {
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

      .gxu-lang-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
      }

      .gxu-lang-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        border: 1px solid var(--gxu-border);
        border-radius: 999px;
        background: transparent;
        color: var(--gxu-text-secondary);
        font-family: var(--gxu-font);
        font-size: 11px;
        font-weight: 500;
        line-height: 1.2;
        padding: 2px 8px 2px 9px;
        cursor: pointer;
        transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
      }

      .gxu-lang-btn:hover,
      .gxu-lang-btn[data-open="true"] {
        background: var(--gxu-surface-hover);
        color: var(--gxu-text-primary);
      }

      .gxu-lang-btn[data-open="true"] {
        border-color: var(--gxu-accent-5h);
        color: var(--gxu-accent-5h);
      }

      .gxu-lang-chevron {
        flex: 0 0 auto;
        opacity: 0.8;
        transition: transform 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .gxu-lang-btn[data-open="true"] .gxu-lang-chevron {
        transform: rotate(180deg);
      }

      .gxu-lang-menu {
        position: absolute;
        bottom: calc(100% + 6px);
        left: 50%;
        min-width: 96px;
        padding: 4px;
        border-radius: 14px;
        background: var(--gxu-surface);
        border: 1px solid var(--gxu-border);
        box-shadow: var(--gxu-shadow);
        z-index: 2210;
        display: flex;
        flex-direction: column;
        gap: 2px;
        opacity: 0;
        transform: translateX(-50%) translateY(4px) scale(0.97);
        pointer-events: none;
        transition: opacity 130ms ease, transform 140ms cubic-bezier(0.2, 0, 0, 1);
      }

      .gxu-lang-menu[data-open="true"] {
        opacity: 1;
        transform: translateX(-50%) translateY(0) scale(1);
        pointer-events: auto;
      }

      .gxu-auto-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
      }

      .gxu-auto-menu {
        position: absolute;
        bottom: calc(100% + 6px);
        right: 0;
        min-width: 196px;
        max-height: 360px;
        overflow-y: auto;
        padding: 6px;
        border-radius: 14px;
        background: var(--gxu-surface);
        border: 1px solid var(--gxu-border);
        box-shadow: var(--gxu-shadow);
        z-index: 2220;
        display: flex;
        flex-direction: column;
        gap: 2px;
        opacity: 0;
        transform: translateY(4px) scale(0.97);
        pointer-events: none;
        transition: opacity 130ms ease, transform 140ms cubic-bezier(0.2, 0, 0, 1);
      }

      .gxu-auto-menu[data-open="true"] {
        opacity: 1;
        transform: translateY(0) scale(1);
        pointer-events: auto;
      }

      .gxu-auto-menu-header {
        padding: 4px 8px 3px;
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.02em;
        color: var(--gxu-text-muted);
        user-select: none;
      }

      .gxu-auto-menu-divider {
        height: 1px;
        margin: 5px 6px;
        background: var(--gxu-border);
      }

      .gxu-auto-seg-row {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 3px;
        padding: 2px 4px 2px;
      }

      .gxu-auto-seg-btn {
        border: 1px solid var(--gxu-border);
        border-radius: 999px;
        background: transparent;
        color: var(--gxu-text-secondary);
        font-family: var(--gxu-font);
        font-size: 11px;
        font-weight: 500;
        line-height: 1.2;
        padding: 5px 4px;
        cursor: pointer;
        text-align: center;
        white-space: nowrap;
        transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
      }

      .gxu-auto-seg-btn:hover {
        background: var(--gxu-surface-hover);
        color: var(--gxu-text-primary);
      }

      .gxu-auto-seg-btn[data-selected="true"] {
        background: var(--gxu-tonal-bg);
        color: var(--gxu-tonal-text);
        border-color: var(--gxu-accent);
        font-weight: 600;
      }

      #gxu-auto-high-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        white-space: nowrap;
        flex-shrink: 0;
      }

      #gxu-auto-high-btn .gxu-auto-caret {
        width: 12px;
        height: 12px;
        flex: 0 0 12px;
        opacity: 0.85;
        transition: transform 140ms ease;
      }

      #gxu-auto-high-btn[data-open="true"] .gxu-auto-caret {
        transform: rotate(180deg);
      }

      .gxu-lang-option {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        border: none;
        border-radius: 10px;
        background: transparent;
        color: var(--gxu-text-primary);
        font-family: var(--gxu-font);
        font-size: 12px;
        font-weight: 500;
        line-height: 1.3;
        padding: 6px 10px;
        cursor: pointer;
        text-align: left;
        white-space: nowrap;
        box-sizing: border-box;
        transition: background-color 120ms ease, color 120ms ease;
      }

      .gxu-lang-option:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-lang-option[data-selected="true"] {
        background: var(--gxu-tonal-bg);
        color: var(--gxu-tonal-text);
      }

      .gxu-lang-check {
        width: 14px;
        height: 14px;
        flex: 0 0 14px;
        opacity: 0;
      }

      .gxu-lang-option[data-selected="true"] .gxu-lang-check {
        opacity: 1;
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
      /* Sidebar Projects Section & Native M3 Menus / Dialogs                */
      /* ------------------------------------------------------------------- */
      .gxu-projects-section {
        display: flex;
        flex-direction: column;
        flex: 0 0 auto;
        width: 100%;
        margin: 12px 0 4px;
        padding: 0;
        box-sizing: border-box;
        font-family: var(--gxu-font);
        color: var(--gxu-text-primary);
      }

      .gxu-projects-section[data-hidden="true"] {
        display: none !important;
      }

      .gxu-proj-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        height: 32px;
        padding: 0 10px 0 16px;
        margin-bottom: 2px;
        user-select: none;
      }

      .gxu-proj-title-btn {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--gxu-text-secondary);
        font-family: inherit;
        font-size: 14px;
        font-weight: 500;
        line-height: 20px;
        padding: 4px 6px 4px 0;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        border-radius: 9999px;
        transition: color 120ms ease;
      }

      .gxu-proj-title-btn:hover {
        color: var(--gxu-text-primary);
      }

      .gxu-proj-chevron {
        transition: transform 150ms ease;
        flex: 0 0 auto;
        opacity: 0.85;
      }

      .gxu-proj-chevron[data-collapsed="true"] {
        transform: rotate(-90deg);
      }

      .gxu-proj-header-actions {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        opacity: 0.72;
        transition: opacity 120ms ease;
      }

      .gxu-proj-header:hover .gxu-proj-header-actions,
      .gxu-proj-header:focus-within .gxu-proj-header-actions {
        opacity: 1;
      }

      .gxu-proj-icon-btn {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--gxu-text-secondary);
        width: 28px;
        height: 28px;
        padding: 0;
        border-radius: 9999px;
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
        gap: 2px;
      }

      .gxu-proj-list[data-hidden="true"] {
        display: none !important;
      }

      .gxu-proj-new-row {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--gxu-text-primary);
        font-family: var(--gxu-font);
        font-size: 14px;
        font-weight: 400;
        line-height: 20px;
        height: 36px;
        width: calc(100% - 16px);
        margin: 0 8px;
        padding: 0 12px;
        border-radius: 9999px;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 12px;
        text-align: left;
        box-sizing: border-box;
        transition: background-color 120ms ease;
      }

      .gxu-proj-new-row svg {
        color: var(--gxu-text-secondary);
        flex: 0 0 auto;
      }

      .gxu-proj-new-row:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-proj-new-row:hover svg {
        color: var(--gxu-text-primary);
      }

      .gxu-proj-folder {
        display: flex;
        flex-direction: column;
      }

      .gxu-proj-row {
        display: flex;
        align-items: center;
        height: 36px;
        margin: 0 8px;
        padding: 0 6px 0 12px;
        border-radius: 9999px;
        cursor: pointer;
        gap: 6px;
        box-sizing: border-box;
        transition: background-color 120ms ease;
      }

      .gxu-proj-row:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-proj-row[data-active="true"],
      .gxu-proj-row[data-running="true"] {
        background: var(--gxu-blue-pill-bg);
      }

      .gxu-proj-row[data-active="true"]:hover,
      .gxu-proj-row[data-running="true"]:hover {
        background: var(--gxu-blue-pill-hover);
      }

      .gxu-proj-row[data-active="true"] .gxu-proj-name,
      .gxu-proj-row[data-active="true"] .gxu-proj-folder-icon,
      .gxu-proj-row[data-running="true"] .gxu-proj-name,
      .gxu-proj-row[data-running="true"] .gxu-proj-folder-icon {
        font-weight: 500;
        color: var(--gxu-blue-pill-text);
      }

      .gxu-proj-row[data-active="true"] .gxu-proj-count,
      .gxu-proj-row[data-running="true"] .gxu-proj-count {
        color: var(--gxu-blue-pill-text);
        opacity: 0.82;
      }

      .gxu-proj-row[data-active="true"] .gxu-proj-icon-btn,
      .gxu-proj-row[data-running="true"] .gxu-proj-icon-btn,
      .gxu-proj-chat-row[data-active="true"] .gxu-proj-chat-more,
      .gxu-proj-chat-row[data-running="true"] .gxu-proj-chat-more {
        color: var(--gxu-blue-pill-text);
      }

      .gxu-proj-row-main {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 12px;
        height: 100%;
      }

      .gxu-proj-folder-icon {
        flex: 0 0 20px;
        width: 20px;
        height: 20px;
        color: var(--gxu-text-secondary);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: color 120ms ease;
      }

      .gxu-proj-row:hover .gxu-proj-folder-icon {
        color: var(--gxu-text-primary);
      }

      .gxu-proj-title-group {
        flex: 1 1 auto;
        min-width: 0;
        display: inline-flex;
        align-items: baseline;
        gap: 5px;
      }

      .gxu-proj-name {
        flex: 0 1 auto;
        min-width: 0;
        font-size: 14px;
        line-height: 20px;
        font-weight: 400;
        color: var(--gxu-text-primary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .gxu-proj-count {
        flex: 0 0 auto;
        font-size: 13px;
        line-height: 20px;
        font-variant-numeric: tabular-nums;
        color: var(--gxu-text-muted);
      }

      .gxu-proj-row-actions {
        display: none;
        align-items: center;
        gap: 2px;
        flex: 0 0 auto;
        margin-left: auto;
      }

      .gxu-proj-row:hover .gxu-proj-row-actions,
      .gxu-proj-row:focus-within .gxu-proj-row-actions {
        display: inline-flex;
      }

      .gxu-proj-new-chat,
      .gxu-proj-more {
        flex: 0 0 auto;
        width: 26px;
        height: 26px;
      }

      .gxu-proj-items {
        display: flex;
        flex-direction: column;
        gap: 1px;
        margin: 1px 8px 4px;
        padding-left: 20px;
      }

      .gxu-proj-items[data-hidden="true"] {
        display: none !important;
      }

      .gxu-proj-empty {
        font-size: 12.5px;
        color: var(--gxu-text-muted);
        padding: 6px 12px 8px;
        user-select: none;
      }

      .gxu-proj-chat-row {
        display: flex;
        align-items: center;
        height: 32px;
        padding: 0 6px 0 12px;
        border-radius: 9999px;
        gap: 4px;
        box-sizing: border-box;
        transition: background-color 120ms ease;
      }

      .gxu-proj-chat-row:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-proj-chat-row[data-active="true"],
      .gxu-proj-chat-row[data-running="true"] {
        background: var(--gxu-blue-pill-bg);
      }

      .gxu-proj-chat-row[data-active="true"]:hover,
      .gxu-proj-chat-row[data-running="true"]:hover {
        background: var(--gxu-blue-pill-hover);
      }

      .gxu-proj-chat-link,
      .gxu-proj-chat-link:visited,
      .gxu-proj-chat-link:hover,
      .gxu-proj-chat-link:active {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        height: 100%;
        text-decoration: none !important;
        color: var(--gxu-text-primary) !important;
        font-size: 13.5px;
        line-height: 20px;
        font-weight: 400;
      }

      .gxu-proj-chat-row[data-active="true"] .gxu-proj-chat-link,
      .gxu-proj-chat-row[data-active="true"] .gxu-proj-chat-link:visited,
      .gxu-proj-chat-row[data-running="true"] .gxu-proj-chat-link,
      .gxu-proj-chat-row[data-running="true"] .gxu-proj-chat-link:visited {
        font-weight: 500;
        color: var(--gxu-blue-pill-text) !important;
      }

      .gxu-proj-chat-title {
        flex: 1 1 auto;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      @keyframes gxu-spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }

      .gxu-proj-chat-spinner {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 26px;
        width: 26px;
        height: 26px;
        color: var(--gxu-blue-pill-text);
        pointer-events: none;
      }

      .gxu-proj-chat-spinner svg {
        width: 15px;
        height: 15px;
        animation: gxu-spin 900ms linear infinite;
      }

      .gxu-proj-chat-row[data-running="true"] .gxu-proj-chat-more {
        display: none;
      }

      .gxu-proj-chat-row[data-running="true"]:hover .gxu-proj-chat-spinner,
      .gxu-proj-chat-row[data-running="true"]:focus-within .gxu-proj-chat-spinner,
      .gxu-proj-chat-row[data-running="true"][data-menu-open="true"] .gxu-proj-chat-spinner {
        display: none;
      }

      .gxu-proj-chat-row[data-running="true"]:hover .gxu-proj-chat-more,
      .gxu-proj-chat-row[data-running="true"]:focus-within .gxu-proj-chat-more,
      .gxu-proj-chat-row[data-running="true"][data-menu-open="true"] .gxu-proj-chat-more {
        display: inline-flex;
        opacity: 1;
      }

      .gxu-all-proj-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 14px;
        width: 14px;
        height: 14px;
        margin-right: 6px;
        color: var(--gxu-text-muted);
        opacity: 0.85;
        vertical-align: -2px;
        pointer-events: none;
      }

      .gxu-all-proj-icon svg {
        width: 14px;
        height: 14px;
        display: block;
      }

      :is(a, div, span, button):has(> .gxu-all-proj-icon) {
        display: flex !important;
        flex-direction: row !important;
        flex-wrap: nowrap !important;
        align-items: center !important;
        white-space: nowrap !important;
      }

      :is(a, div, span, button):has(> .gxu-all-proj-icon) > span:not(.gxu-all-proj-icon),
      :is(a, div, span, button):has(> .gxu-all-proj-icon) > div:not(.gxu-all-proj-icon) {
        min-width: 0 !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        white-space: nowrap !important;
      }

      [aria-current="page"] .gxu-all-proj-icon,
      .selected .gxu-all-proj-icon {
        color: var(--gxu-blue-pill-text);
        opacity: 1;
      }

      .gxu-proj-chat-more {
        opacity: 0;
        flex: 0 0 auto;
        width: 26px;
        height: 26px;
      }

      .gxu-proj-chat-row:hover .gxu-proj-chat-more,
      .gxu-proj-chat-row:focus-within .gxu-proj-chat-more,
      .gxu-proj-chat-row[data-menu-open="true"] .gxu-proj-chat-more {
        opacity: 1;
      }
      .gxu-native-menu-anchor-box {
        inset: var(--gxu-menu-top, auto) auto auto var(--gxu-menu-left, auto) !important;
        width: auto !important;
        height: auto !important;
        align-items: flex-start !important;
        justify-content: flex-start !important;
      }

      [data-gxu-nb-hidden="true"],
      [data-gxu-nav-folded="true"] {
        display: none !important;
      }

      #gxu-nav-connectors-item {
        cursor: pointer;
      }

      .gxu-webdav-field {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-bottom: 12px;
      }

      .gxu-webdav-label {
        font-size: 12px;
        font-weight: 500;
        color: var(--gxu-text-secondary);
      }

      .gxu-webdav-check {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 13.5px;
        color: var(--gxu-text-primary);
        margin: 4px 0 8px;
        cursor: pointer;
      }

      .gxu-webdav-status {
        font-size: 12.5px;
        color: var(--gxu-text-secondary);
        min-height: 18px;
        margin-bottom: 6px;
        word-break: break-word;
      }

      .gxu-webdav-status[data-error="true"] {
        color: var(--gxu-accent-high);
      }

      /* Stealth hide native menu/dialog overlays during automated AI rename */
      html.gxu-autorename-stealth .cdk-overlay-container,
      html.gxu-autorename-stealth [data-base-ui-portal],
      html.gxu-autorename-stealth [role="dialog"],
      html.gxu-autorename-stealth [role="menu"],
      html.gxu-autorename-stealth .mat-mdc-menu-panel,
      html.gxu-autorename-stealth .mat-mdc-dialog-container {
        opacity: 0 !important;
        pointer-events: none !important;
      }

      @keyframes gxu-toast-spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }

      .gxu-m3-toast {
        position: fixed;
        right: 24px;
        bottom: 24px;
        z-index: 2147483647;
        display: inline-flex;
        align-items: center;
        gap: 10px;
        min-height: 36px;
        max-width: min(420px, calc(100vw - 32px));
        padding: 8px 16px;
        border-radius: 999px;
        background: var(--gem-sys-color--surface-container-high, #f0f4f9);
        color: var(--gem-sys-color--on-surface, #1f1f1f);
        border: 1px solid var(--gem-sys-color--outline-variant, rgba(31, 31, 31, 0.12));
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08), 0 1px 3px rgba(0, 0, 0, 0.05);
        font-family: 'Google Sans', 'Google Sans Text', Roboto, system-ui, -apple-system, sans-serif;
        font-size: 13px;
        font-weight: 500;
        line-height: 1.35;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        transition: opacity 160ms ease, transform 160ms ease;
      }
      .gxu-m3-toast[data-clickable="true"] {
        cursor: pointer;
      }
      .gxu-m3-toast[data-clickable="true"]:hover {
        filter: brightness(0.97);
      }
      .gxu-m3-toast[data-state="loading"]::before {
        content: '';
        flex: 0 0 14px;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        border: 2px solid rgba(26, 115, 232, 0.24);
        border-top-color: var(--gem-sys-color--primary, #1a73e8);
        animation: gxu-toast-spin 0.75s linear infinite;
      }
      .gxu-m3-toast[data-state="done"]::before {
        content: '';
        flex: 0 0 8px;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #188038;
      }
      .gxu-m3-toast[data-state="warn"] {
        background: #fef7e0;
        color: #7c4a03;
        border-color: rgba(234, 134, 0, 0.28);
      }
      .gxu-m3-toast[data-state="warn"]::before {
        content: '';
        flex: 0 0 8px;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #e37400;
      }
      .gxu-m3-toast[data-state="error"] {
        background: var(--gem-sys-color--error-container, #fce8e6);
        color: var(--gem-sys-color--on-error-container, #8c1d18);
        border-color: rgba(179, 38, 30, 0.22);
      }
      .gxu-m3-toast[data-state="error"]::before {
        content: '';
        flex: 0 0 8px;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--gem-sys-color--error, #b3261e);
      }
      body.dark-theme .gxu-m3-toast,
      html.dark-theme .gxu-m3-toast {
        background: var(--gem-sys-color--surface-container-high, #282a2c);
        color: var(--gem-sys-color--on-surface, #e3e3e3);
        border-color: rgba(255, 255, 255, 0.12);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.36);
      }
      body.dark-theme .gxu-m3-toast[data-state="loading"]::before,
      html.dark-theme .gxu-m3-toast[data-state="loading"]::before {
        border-color: rgba(138, 180, 248, 0.25);
        border-top-color: #8ab4f8;
      }
      body.dark-theme .gxu-m3-toast[data-state="done"]::before,
      html.dark-theme .gxu-m3-toast[data-state="done"]::before {
        background: #81c995;
      }
      body.dark-theme .gxu-m3-toast[data-state="warn"],
      html.dark-theme .gxu-m3-toast[data-state="warn"] {
        background: #412d00;
        color: #fde293;
        border-color: rgba(253, 226, 147, 0.28);
      }
      body.dark-theme .gxu-m3-toast[data-state="warn"]::before,
      html.dark-theme .gxu-m3-toast[data-state="warn"]::before {
        background: #fdd663;
      }
      body.dark-theme .gxu-m3-toast[data-state="error"],
      html.dark-theme .gxu-m3-toast[data-state="error"] {
        background: #601410;
        color: #f9dedc;
        border-color: rgba(242, 184, 181, 0.28);
      }
      body.dark-theme .gxu-m3-toast[data-state="error"]::before,
      html.dark-theme .gxu-m3-toast[data-state="error"]::before {
        background: #f2b8b5;
      }

      /* Injected Native 3-Dot Conversation Menu Items:
         - Cloned rows (.gxu-cloned-menu-item) inherit 100% of native className/typography/icon/padding/hover.
         - Fallback rows (.gxu-menu-project-fallback) provide clean M3 styling only if no native template exists. */
      #gxu-menu-project-item.gxu-cloned-menu-item,
      #gxu-menu-project-remove.gxu-cloned-menu-item {
        cursor: pointer;
        user-select: none;
      }

      #gxu-menu-project-item.gxu-menu-project-fallback,
      #gxu-menu-project-remove.gxu-menu-project-fallback {
        display: flex !important;
        flex-direction: row !important;
        align-items: center !important;
        flex-wrap: nowrap !important;
        white-space: nowrap !important;
        gap: 10px;
        width: 100% !important;
        min-height: 36px;
        padding: 8px 12px;
        border-radius: 12px;
        border: none;
        background: transparent;
        color: var(--gxu-text-primary);
        font-family: var(--gxu-font);
        font-size: 13.5px;
        font-weight: 400;
        line-height: 20px;
        cursor: pointer;
        box-sizing: border-box !important;
        text-align: left;
        user-select: none;
        transition: background-color 120ms ease;
      }

      #gxu-menu-project-item.gxu-menu-project-fallback:hover,
      #gxu-menu-project-remove.gxu-menu-project-fallback:hover {
        background: var(--gxu-surface-hover);
      }

      #gxu-menu-project-item.gxu-menu-project-fallback > svg,
      #gxu-menu-project-remove.gxu-menu-project-fallback > svg {
        width: 16px;
        height: 16px;
        flex: 0 0 16px;
        color: currentColor;
      }

      .gxu-native-menu-label {
        flex: 1 1 auto !important;
        min-width: 0 !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        white-space: nowrap !important;
      }

      .gxu-submenu-arrow {
        margin-left: auto !important;
        padding-left: 8px;
        display: inline-flex !important;
        align-items: center !important;
        color: currentColor;
        opacity: 0.65;
        flex: 0 0 auto !important;
        pointer-events: none;
      }

      /* Native Gemini Web Popover Menus (24px–28px pill surface, #1f1f1f dark / #fff light) */
      .gxu-floating-menu {
        position: fixed;
        z-index: 2350;
        min-width: 224px;
        max-width: 288px;
        padding: 8px;
        border-radius: 24px;
        background: var(--gxu-surface);
        border: none;
        box-shadow: var(--gxu-shadow);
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

      /* Native Gemini conversation 3-dot menu parity (for older chats not in sidebar DOM) */
      .gxu-floating-menu[data-native-chat-menu="true"] {
        min-width: 192px;
        max-width: 248px;
        padding: 6px 0;
        border-radius: 12px;
        gap: 0;
      }

      .gxu-floating-menu[data-native-chat-menu="true"] .gxu-fm-item {
        min-height: 36px;
        padding: 8px 16px;
        border-radius: 0;
        gap: 12px;
        font-size: 14px;
        line-height: 20px;
      }

      .gxu-floating-menu[data-native-chat-menu="true"] .gxu-fm-item svg {
        width: 18px;
        height: 18px;
        flex: 0 0 18px;
      }

      .gxu-fm-head {
        font-size: 12px;
        font-weight: 500;
        color: var(--gxu-text-muted);
        padding: 6px 12px 4px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .gxu-fm-sep {
        height: 1px;
        background: var(--gxu-border);
        margin: 4px 8px;
      }

      .gxu-fm-item {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--gxu-text-primary);
        font-family: var(--gxu-font);
        font-size: 14px;
        line-height: 20px;
        font-weight: 400;
        min-height: 36px;
        width: 100%;
        padding: 8px 12px;
        border-radius: 12px;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 10px;
        text-align: left;
        box-sizing: border-box;
        transition: background-color 120ms ease;
      }

      .gxu-fm-item svg {
        width: 18px;
        height: 18px;
        flex: 0 0 18px;
        color: currentColor;
      }

      .gxu-fm-item:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-fm-item:hover svg {
        color: var(--gxu-text-primary);
      }

      .gxu-fm-item[data-selected="true"] {
        background: var(--gxu-pill-active);
        color: var(--gxu-pill-active-text);
        font-weight: 500;
      }

      .gxu-fm-item[data-selected="true"] svg {
        color: var(--gxu-pill-active-text);
      }

      .gxu-fm-item[data-danger="true"],
      .gxu-fm-item[data-danger="true"] svg {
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
        font-size: 13px;
        color: var(--gxu-accent-5h);
        font-weight: 600;
        display: inline-flex;
        align-items: center;
      }

      /* Native Material 3 Dialogs (28px radius, #1e1f20 dark / #f8fafd light) */
      .gxu-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 2450;
        background: rgba(0, 0, 0, 0.52);
        display: none;
        align-items: center;
        justify-content: center;
        font-family: var(--gxu-font);
      }

      .gxu-modal-backdrop[data-open="true"] {
        display: flex;
      }

      .gxu-modal-card {
        width: 384px;
        max-width: calc(100vw - 32px);
        padding: 24px;
        border-radius: 28px;
        background: var(--gxu-dialog-bg);
        border: none;
        box-shadow: var(--gxu-shadow);
        color: var(--gxu-text-primary);
        display: flex;
        flex-direction: column;
        gap: 14px;
        box-sizing: border-box;
      }

      .gxu-modal-title {
        font-size: 22px;
        line-height: 28px;
        font-weight: 400;
        color: var(--gxu-text-primary);
      }

      .gxu-modal-input {
        width: 100%;
        height: 44px;
        padding: 0 14px;
        border-radius: 12px;
        border: 1px solid var(--gxu-border);
        background: transparent;
        color: var(--gxu-text-primary);
        font-family: var(--gxu-font);
        font-size: 14.5px;
        box-sizing: border-box;
        outline: none;
        transition: border-color 120ms ease, box-shadow 120ms ease;
      }

      .gxu-modal-input:focus {
        border-color: var(--gxu-accent-5h);
        box-shadow: 0 0 0 1px var(--gxu-accent-5h);
      }

      .gxu-modal-input-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .gxu-modal-input-row .gxu-modal-input {
        flex: 1;
        min-width: 0;
      }

      .gxu-modal-icon-trigger {
        width: 44px;
        height: 44px;
        flex: 0 0 44px;
        border-radius: 12px;
        border: 1px solid var(--gxu-border);
        background: var(--gxu-hover);
        color: var(--gxu-text-primary);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: border-color 120ms ease, background 120ms ease, color 120ms ease;
      }

      .gxu-modal-icon-trigger:hover {
        border-color: var(--gxu-accent-5h);
      }

      .gxu-modal-icon-trigger[data-open="true"] {
        border-color: var(--gxu-accent-5h);
        background: var(--gxu-active-bg);
        color: var(--gxu-accent-5h);
      }

      .gxu-modal-icon-drawer {
        display: none;
        flex-direction: column;
        gap: 8px;
      }

      .gxu-modal-icon-drawer[data-open="true"] {
        display: flex;
      }

      .gxu-modal-icon-caption {
        font-size: 13px;
        font-weight: 400;
        color: var(--gxu-text-secondary);
        margin: -2px 0 -4px;
      }

      .gxu-modal-icons {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 6px;
        max-height: 280px;
        overflow-y: auto;
        padding-right: 2px;
      }

      .gxu-icon-swatch {
        appearance: none;
        width: 100%;
        height: 40px;
        border-radius: 12px;
        border: 1px solid var(--gxu-border);
        background: transparent;
        color: var(--gxu-text-secondary);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        cursor: pointer;
        transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
      }

      .gxu-icon-swatch:hover {
        background: var(--gxu-surface-hover);
        color: var(--gxu-text-primary);
      }

      .gxu-icon-swatch[data-selected="true"] {
        background: var(--gxu-tonal-bg);
        color: var(--gxu-tonal-text);
        border: 1.5px solid var(--gxu-accent-5h);
      }

      .gxu-modal-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 4px;
      }

      .gxu-modal-btn {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--gxu-accent-5h);
        font-family: var(--gxu-font);
        font-size: 14px;
        font-weight: 500;
        height: 40px;
        padding: 0 20px;
        border-radius: 9999px;
        cursor: pointer;
        transition: background-color 120ms ease, opacity 120ms ease;
      }

      .gxu-modal-btn:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-modal-btn[data-primary="true"] {
        background: var(--gxu-accent-5h);
        color: #ffffff;
      }

      .gxu-modal-btn[data-primary="true"]:hover {
        opacity: 0.92;
      }

      html[data-gxu-theme="dark"] .gxu-modal-btn[data-primary="true"] {
        color: #062e6f;
      }

      .leading-actions-wrapper:has(#gxu-quick-mention-btn) {
        display: inline-flex !important;
        align-items: center !important;
        gap: 2px;
        width: auto !important;
      }

      .gxu-quick-mention-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        padding: 0;
        border: none;
        border-radius: 9999px;
        background: transparent;
        color: var(--gxu-text-secondary);
        cursor: pointer;
        flex-shrink: 0;
        transition: background-color 140ms ease, color 140ms ease, transform 120ms ease;
        font-family: var(--gxu-font);
      }

      .gxu-quick-mention-btn:hover {
        background: var(--gxu-surface-hover);
        color: var(--gxu-text-primary);
      }

      .gxu-quick-mention-btn[data-open="true"] {
        background: var(--gxu-surface-hover);
        color: var(--gxu-accent-5h);
      }

      .gxu-quick-mention-btn[data-active="true"] {
        color: var(--gxu-accent-5h);
      }

      .gxu-quick-mention-btn[data-busy="true"] {
        opacity: 0.65;
        pointer-events: none;
      }

      .gxu-quick-mention-btn[data-done="true"] {
        color: #188038;
        background: rgba(24, 128, 56, 0.12);
      }

      html[data-gxu-theme="dark"] .gxu-quick-mention-btn[data-done="true"] {
        color: #81c995;
        background: rgba(129, 201, 149, 0.16);
      }

      .gxu-quick-mention-btn svg {
        display: block;
        width: 18px;
        height: 18px;
        pointer-events: none;
      }

      .gxu-quick-mention-menu {
        min-width: 0;
        width: 310px;
        max-width: calc(100vw - 24px);
        max-height: calc(100vh - 24px);
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      .gxu-quick-mention-menu > * {
        flex-shrink: 0;
      }

      .gxu-qm-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 14px 4px;
        font-size: 11px;
        font-weight: 500;
        color: var(--gxu-text-secondary);
        letter-spacing: 0.2px;
      }

      .gxu-qm-item-body {
        display: flex;
        flex-direction: column;
        gap: 1px;
        min-width: 0;
        flex: 1;
      }

      .gxu-qm-sub {
        font-size: 11px;
        color: var(--gxu-text-secondary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .gxu-qm-kbd {
        font-size: 10px;
        font-weight: 500;
        color: var(--gxu-text-secondary);
        border: 1px solid var(--gxu-border);
        border-radius: 6px;
        padding: 1px 5px;
        flex-shrink: 0;
      }

      .gxu-qm-textarea {
        width: 100%;
        min-height: 108px;
        padding: 10px 12px;
        border: 1px solid var(--gxu-border);
        border-radius: 12px;
        background: transparent;
        color: var(--gxu-text-primary);
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 12.5px;
        line-height: 1.5;
        resize: vertical;
        box-sizing: border-box;
        outline: none;
      }

      .gxu-qm-textarea:focus {
        border-color: var(--gxu-accent-5h);
      }

      .gxu-qm-hint {
        font-size: 12px;
        color: var(--gxu-text-secondary);
        line-height: 1.45;
        margin-top: -6px;
      }

      .gxu-qm-modal-card {
        width: min(460px, calc(100vw - 32px));
        max-height: min(82vh, 620px);
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .gxu-qm-pool {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 10px 12px;
        border-radius: 14px;
        background: var(--gxu-surface-subtle, rgba(0, 0, 0, 0.03));
        border: 1px solid var(--gxu-border);
      }

      .gxu-qm-section-label {
        font-size: 11px;
        font-weight: 600;
        color: var(--gxu-text-muted);
        letter-spacing: 0.02em;
      }

      .gxu-qm-chip-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }

      .gxu-qm-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid var(--gxu-border);
        background: var(--gxu-surface);
        color: var(--gxu-text-primary);
        font-family: var(--gxu-font);
        font-size: 12px;
        font-weight: 500;
        line-height: 1.25;
        cursor: pointer;
        transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
      }

      .gxu-qm-chip:hover {
        background: var(--gxu-surface-hover);
      }

      .gxu-qm-chip[data-selected="true"] {
        background: var(--gxu-tonal-bg);
        color: var(--gxu-tonal-text);
        border-color: var(--gxu-accent);
      }

      .gxu-qm-chip-x {
        font-size: 13px;
        line-height: 1;
        opacity: 0.7;
        margin-left: 2px;
      }

      .gxu-qm-rename-row {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 4px;
      }

      .gxu-qm-inline-input {
        flex: 1;
        min-width: 96px;
        height: 28px;
        padding: 0 10px;
        border-radius: 999px;
        border: 1px solid var(--gxu-border);
        background: var(--gxu-surface);
        color: var(--gxu-text-primary);
        font-family: var(--gxu-font);
        font-size: 12px;
        outline: none;
        box-sizing: border-box;
      }

      .gxu-qm-inline-input:focus {
        border-color: var(--gxu-accent);
      }

      .gxu-qm-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        overflow-y: auto;
        padding-right: 2px;
      }

      .gxu-qm-row {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 14px;
        border: 1px solid var(--gxu-border);
        background: var(--gxu-surface);
      }

      .gxu-qm-row-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .gxu-qm-row-title {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        font-size: 13px;
        font-weight: 600;
        color: var(--gxu-text-primary);
      }

      .gxu-qm-row-badge {
        flex: 0 0 auto;
        font-size: 10.5px;
        font-weight: 600;
        padding: 1px 7px;
        border-radius: 999px;
        background: var(--gxu-tonal-bg);
        color: var(--gxu-tonal-text);
      }

      .gxu-qm-row-actions {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        flex: 0 0 auto;
      }

      .gxu-qm-icon-btn {
        width: 24px;
        height: 24px;
        border: none;
        border-radius: 999px;
        background: transparent;
        color: var(--gxu-text-secondary);
        font-size: 12px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .gxu-qm-icon-btn:hover {
        background: var(--gxu-surface-hover);
        color: var(--gxu-text-primary);
      }

      .gxu-qm-add-preset {
        align-self: flex-start;
        padding: 5px 12px;
        border-radius: 999px;
        border: 1px dashed var(--gxu-border);
        background: transparent;
        color: var(--gxu-accent);
        font-family: var(--gxu-font);
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }

      .gxu-qm-add-preset:hover {
        background: var(--gxu-surface-hover);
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

  async function fetchStaticAssetText(url) {
    if (!url) return '';
    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'force-cache' });
      return res.ok ? await res.text() : '';
    } catch {
      return '';
    }
  }

  async function discoverSignatureFromIslandsManifest(html) {
    if (typeof html !== 'string' || !html) return '';
    const islandsMatch = html.match(/https:\/\/www\.gstatic\.com\/[^\s"'`<>]*\/islands-[\w-]+\.js/) ||
      html.match(/(islands-[\w-]+\.js)/);
    if (!islandsMatch) return '';
    const islandsUrl = islandsMatch[0].startsWith('http') ? islandsMatch[0] : `${ASSET_BASE}${islandsMatch[1]}`;
    const islandsJs = await fetchStaticAssetText(islandsUrl);
    if (!islandsJs) return '';
    const usageChunk = islandsJs.match(/(?:\/|\b)(usage-[\w-]+\.js)/);
    if (!usageChunk) return '';
    const usageJs = await fetchStaticAssetText(`${ASSET_BASE}${usageChunk[1]}`);
    if (!usageJs) return '';
    const directSig = extractQuerySignatureFromBundle(usageJs);
    if (directSig) return directSig;
    const subChunks = Array.from(
      new Set(
        Array.from(usageJs.matchAll(/(?:\.\/|\/|\b)((?:UsagePageSurface|shared)-[\w-]+\.js)/g)).map((m) => m[1])
      )
    );
    for (const chunk of subChunks) {
      const chunkJs = await fetchStaticAssetText(`${ASSET_BASE}${chunk}`);
      const sig = extractQuerySignatureFromBundle(chunkJs);
      if (sig) return sig;
    }
    return '';
  }

  async function discoverLatestSignature(accountIndex) {
    const scripts = Array.from(document.querySelectorAll('script[type="importmap"], script'));
    let bundleUrl = '';
    let inlineHtmlHints = '';
    for (const s of scripts) {
      const raw = s.textContent || s.src || '';
      if (raw.includes('islands-')) inlineHtmlHints += ` ${raw}`;
      const url = extractBundleUrlFromHtml(raw);
      if (url) {
        bundleUrl = url;
        break;
      }
    }

    if (!bundleUrl && typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      try {
        for (const entry of performance.getEntriesByType('resource') || []) {
          const name = entry?.name || '';
          if (name.includes('islands-')) inlineHtmlHints += ` ${name}`;
          const url = extractBundleUrlFromHtml(name);
          if (url) {
            bundleUrl = url;
            break;
          }
        }
      } catch {
        // Ignore performance API errors
      }
    }

    let usageHtml = '';
    if (!bundleUrl) {
      const fromIslands = await discoverSignatureFromIslandsManifest(inlineHtmlHints);
      if (fromIslands) {
        safeSetStorage(STORAGE_KEYS.sig, fromIslands);
        return fromIslands;
      }
      try {
        const prefix = resolveWizRpcPrefix(accountIndex);
        const usageRes = await fetch(`${ORIGIN}${prefix}/usage`, {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (usageRes.ok) {
          usageHtml = await usageRes.text();
          bundleUrl = extractBundleUrlFromHtml(usageHtml);
        }
      } catch {
        // Ignore network errors
      }
    }

    if (bundleUrl) {
      const sig = extractQuerySignatureFromBundle(await fetchStaticAssetText(bundleUrl));
      if (sig) {
        safeSetStorage(STORAGE_KEYS.sig, sig);
        return sig;
      }
    }

    if (usageHtml) {
      const sig = await discoverSignatureFromIslandsManifest(usageHtml);
      if (sig) {
        safeSetStorage(STORAGE_KEYS.sig, sig);
        return sig;
      }
    }
    return '';
  }

  function trySyncQuotaFromUsagePageDom() {
    if (!/^\/(?:u\/\d+\/)?usage(?:\/|$)/i.test(location.pathname || '')) return null;
    const root = document.querySelector?.('main') || document.body;
    if (!root) return null;
    const text = String(root.textContent || '').replace(/\s+/g, ' ');
    if (!text) return null;

    const match5h =
      text.match(/(?:Current usage|当前用量|5-hour limit|5 小时)[^%]{0,80}?(\d{1,3})%\s*(?:used|已用|已使用)/i) ||
      text.match(/(?:Current usage|当前用量)[^%]{0,80}?(?:已使用|已用)\s*(\d{1,3})%/i);
    const matchWk =
      text.match(/(?:Weekly limit|每周限额|每周用量|7-day limit)[^%]{0,100}?(\d{1,3})%\s*(?:used|已用|已使用)/i) ||
      text.match(/(?:Weekly limit|每周限额|每周用量)[^%]{0,100}?(?:已使用|已用)\s*(\d{1,3})%/i);
    if (!match5h && !matchWk) return null;

    const accountIndex = getAccountIndex();
    const parseDomPct = (m, prevWin) => {
      if (!m) return prevWin || null;
      const usedPct = Math.min(100, Math.max(0, Number(m[1])));
      return {
        usedPct,
        remainingPct: Math.max(0, 100 - usedPct),
        resetAt: prevWin?.resetAt ?? null,
        resetIso: prevWin?.resetIso ?? null,
      };
    };

    const prev = currentQuota?.accountIndex === accountIndex ? currentQuota : null;
    const tierMatch = text.match(/\b(ULTRA|PRO|ADVANCED|PLUS)\b/);
    const fiveHour = parseDomPct(match5h, prev?.fiveHour);
    const weekly = parseDomPct(matchWk, prev?.weekly);
    if (
      prev?.ok &&
      prev.fiveHour?.usedPct === fiveHour?.usedPct &&
      prev.weekly?.usedPct === weekly?.usedPct
    ) {
      return prev;
    }
    const next = {
      ok: true,
      accountIndex,
      tier: tierMatch ? tierMatch[1] : (prev?.tier || ''),
      fiveHour,
      weekly,
      fetchedAt: Date.now(),
    };
    currentQuota = next;
    saveCachedQuota(accountIndex, next);
    renderQuotaUI();
    return next;
  }

  async function fetchGraphqlXsrfToken(accountIndex, headers) {
    try {
      const prefix = resolveWizRpcPrefix(accountIndex);
      const res = await fetch(`${ORIGIN}${prefix}/_/BardChatUi/graphql/xsrfToken`, {
        method: 'GET',
        mode: 'same-origin',
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
      });
      if (!res.ok) return '';
      const payloads = extractJsonPayloadsFromStream(await res.text());
      for (const p of payloads) {
        if (typeof p?.token === 'string' && p.token) return p.token;
      }
    } catch {
      // Ignore XSRF fetch failures
    }
    return '';
  }

  async function queryWithSignature(accountIndex, signature) {
    const prefix = resolveWizRpcPrefix(accountIndex);
    const headers = { Accept: 'application/json' };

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
        if (res.ok) {
          const parsed = parseGraphqlUsageResponse(await res.text());
          if (parsed.ok || parsed.reason === 'signed_out') return parsed;
        }
      } catch {
        // Try POST fallback or next query variable shape
      }
    }

    const xsrfToken = await fetchGraphqlXsrfToken(accountIndex, headers);
    if (xsrfToken) {
      for (const vars of QUERY_VARIANTS) {
        try {
          const res = await fetch(`${ORIGIN}${prefix}${GRAPHQL_PATH}`, {
            method: 'POST',
            mode: 'same-origin',
            credentials: 'same-origin',
            redirect: 'error',
            cache: 'no-store',
            headers: {
              ...headers,
              'Content-Type': 'application/json',
              'X-Framework-XSRF-Token': xsrfToken,
            },
            body: JSON.stringify({ querySignature: signature, variables: vars }),
            referrer: `${ORIGIN}${prefix}/usage`,
          });
          if (res.status === 401 || res.status === 403) {
            return { ok: false, reason: 'signed_out' };
          }
          if (res.ok) {
            const parsed = parseGraphqlUsageResponse(await res.text());
            if (parsed.ok || parsed.reason === 'signed_out') return parsed;
          }
        } catch {
          // Try next query variable shape
        }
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
        const candidates = Array.from(new Set([...DEFAULT_SIGNATURES, storedSig].filter(Boolean)));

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
        const domFallback = trySyncQuotaFromUsagePageDom();
        if (domFallback?.ok) return domFallback;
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

    const LANGUAGE_OPTIONS = [
      { value: 'auto', label: 'Auto' },
      { value: 'zh', label: '中文' },
      { value: 'en', label: 'EN' },
    ];
    let currentLangValue = getLanguagePreference();
    let languageMenuOpen = false;

    const languageLabel = h('span', { className: 'gxu-lang-label', textContent: 'Auto' });
    const languageChevron = svg(
      'svg',
      {
        class: 'gxu-lang-chevron',
        viewBox: '0 0 24 24',
        width: '12',
        height: '12',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      [svg('polyline', { points: '6 9 12 15 18 9' })]
    );
    const languageSelect = h(
      'button',
      {
        type: 'button',
        className: 'gxu-lang-btn',
        id: 'gxu-language-select',
        'aria-label': uiText('Script language', '脚本语言'),
        'aria-haspopup': 'listbox',
        'aria-expanded': 'false',
        'data-open': 'false',
      },
      [languageLabel, languageChevron]
    );

    const languageOptionEls = LANGUAGE_OPTIONS.map((opt) => {
      const checkIcon = svg(
        'svg',
        {
          class: 'gxu-lang-check',
          viewBox: '0 0 24 24',
          width: '13',
          height: '13',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '2.4',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
        [svg('polyline', { points: '20 6 9 17 4 12' })]
      );
      return h(
        'button',
        {
          type: 'button',
          className: 'gxu-lang-option',
          role: 'option',
          'data-value': opt.value,
          'data-selected': 'false',
          'aria-selected': 'false',
        },
        [h('span', { textContent: opt.label }), checkIcon]
      );
    });
    const languageMenu = h(
      'div',
      {
        className: 'gxu-lang-menu',
        id: 'gxu-language-menu',
        role: 'listbox',
        'data-open': 'false',
      },
      languageOptionEls
    );
    const languageWrap = h('div', { className: 'gxu-lang-wrap' }, [languageSelect, languageMenu]);

    const syncLanguagePickerUI = (val) => {
      const normalized = ['auto', 'zh', 'en'].includes(val) ? val : 'auto';
      currentLangValue = normalized;
      const matched = LANGUAGE_OPTIONS.find((o) => o.value === normalized) || LANGUAGE_OPTIONS[0];
      languageLabel.textContent = matched.label;
      languageSelect.setAttribute('data-value', normalized);
      for (const optEl of languageOptionEls) {
        const selected = optEl.getAttribute('data-value') === normalized ? 'true' : 'false';
        optEl.setAttribute('data-selected', selected);
        optEl.setAttribute('aria-selected', selected);
      }
    };
    const setLanguageMenuOpen = (open) => {
      languageMenuOpen = Boolean(open);
      const flag = languageMenuOpen ? 'true' : 'false';
      setAttrIfChanged(languageSelect, 'data-open', flag);
      setAttrIfChanged(languageSelect, 'aria-expanded', flag);
      setAttrIfChanged(languageMenu, 'data-open', flag);
    };

    Object.defineProperty(languageSelect, 'value', {
      configurable: true,
      enumerable: true,
      get() {
        return currentLangValue;
      },
      set(next) {
        syncLanguagePickerUI(next);
      },
    });
    languageSelect.value = getLanguagePreference();
    languageSelect.addEventListener('change', () => setLanguagePreference(languageSelect.value));
    languageSelect.addEventListener('click', (e) => {
      e.stopPropagation();
      setLanguageMenuOpen(!languageMenuOpen);
    });
    for (const optEl of languageOptionEls) {
      optEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextVal = optEl.getAttribute('data-value') || 'auto';
        setLanguageMenuOpen(false);
        languageSelect.value = nextVal;
        setLanguagePreference(nextVal);
      });
    }

    const popUpdated = h('span', { id: 'gxu-pop-updated', textContent: uiText('Syncing…', '同步中…') });
    const workspaceModePill = h('span', {
      className: 'gxu-mode-pill',
      id: 'gxu-workspace-mode',
      'data-mode': 'chat',
      'data-hidden': 'true',
      textContent: uiText('Chat', '对话'),
    });
    const initAutoLevel = getAutoThinkingLevel();
    const initDefaultModel = getDefaultModelPreference();
    const autoHighLabel = h('span', {
      id: 'gxu-auto-high-label',
      textContent: formatAutoThinkingLabel(initAutoLevel, initDefaultModel),
    });
    const autoHighCaret = svg(
      'svg',
      {
        class: 'gxu-auto-caret',
        width: '12',
        height: '12',
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
      },
      [svg('polyline', { points: '6 9 12 15 18 9' })]
    );
    const autoHighBtn = h(
      'button',
      {
        type: 'button',
        className: 'gxu-pop-toggle',
        id: 'gxu-auto-high-btn',
        'aria-haspopup': 'menu',
        'aria-expanded': 'false',
        'data-open': 'false',
        'data-enabled': initAutoLevel !== 'off' || Boolean(initDefaultModel) ? 'true' : 'false',
        'data-level': initAutoLevel,
        'data-model': initDefaultModel,
        'data-workspace-mode': 'chat',
        title: uiText(
          'Select default model and auto thinking level',
          '选择默认模型与自动思考强度'
        ),
      },
      [autoHighLabel, autoHighCaret]
    );
    const autoHighMenu = h('div', {
      className: 'gxu-auto-menu',
      id: 'gxu-auto-high-menu',
      role: 'menu',
      'data-open': 'false',
    });
    const autoHighWrap = h('div', { className: 'gxu-auto-wrap', id: 'gxu-auto-high-wrap' }, [autoHighBtn, autoHighMenu]);

    let autoHighMenuOpen = false;
    const renderAutoHighMenu = () => {
      clearChildren(autoHighMenu);
      const curModel = getDefaultModelPreference();
      const curLevel = getAutoThinkingLevel();

      const makeCheck = () =>
        svg(
          'svg',
          {
            class: 'gxu-lang-check',
            width: '14',
            height: '14',
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            'stroke-width': '2.4',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'aria-hidden': 'true',
          },
          [svg('polyline', { points: '20 6 9 17 4 12' })]
        );

      // 1. Default Model section
      autoHighMenu.appendChild(
        h('div', { className: 'gxu-auto-menu-header', textContent: uiText('Default model', '默认模型') })
      );
      const detectedModel = (() => {
        const btn = findModePickerButton();
        const base = btn ? extractModeButtonMeta(btn).modelBase : '';
        return normalizeModelMemoryKey(base) ? base : '';
      })();
      const modelCandidates = [];
      const seenModels = new Set();
      const pushModel = (val, label) => {
        const key = val ? normalizeModelMemoryKey(val) : '';
        if (val && (!key || seenModels.has(key))) return;
        if (key) seenModels.add(key);
        modelCandidates.push({ value: val, label });
      };
      pushModel('', uiText('Keep current', '跟随当前'));
      if (detectedModel) pushModel(detectedModel, detectedModel);
      if (curModel) pushModel(curModel, curModel);
      for (const preset of DEFAULT_MODEL_PRESETS) pushModel(preset, preset);

      for (const opt of modelCandidates) {
        const isSel = opt.value
          ? normalizeModelMemoryKey(curModel) === normalizeModelMemoryKey(opt.value)
          : !curModel;
        const row = h(
          'button',
          {
            type: 'button',
            className: 'gxu-lang-option',
            role: 'menuitemradio',
            'data-section': 'model',
            'data-value': opt.value,
            'data-selected': isSel ? 'true' : 'false',
            'aria-checked': isSel ? 'true' : 'false',
          },
          [h('span', { textContent: opt.label }), makeCheck()]
        );
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          setDefaultModelPreference(opt.value);
          syncWorkspaceModeUI();
          renderAutoHighMenu();
          if (opt.value) {
            const convKey = extractConversationKey();
            if (convKey && !isDraftConversationKey(convKey)) {
              saveConvModelForConv(convKey, opt.value);
            }
            applyModelSelectionStealth(opt.value);
          }
        });
        autoHighMenu.appendChild(row);
      }

      autoHighMenu.appendChild(h('div', { className: 'gxu-auto-menu-divider' }));

      // 2. Thinking Level section (compact 4-pill row)
      autoHighMenu.appendChild(
        h('div', { className: 'gxu-auto-menu-header', textContent: uiText('Thinking level', '思考强度') })
      );
      const levelOptions = [
        { value: 'high', label: uiText('High', '高') },
        { value: 'medium', label: uiText('Med', '中') },
        { value: 'low', label: uiText('Low', '低') },
        { value: 'off', label: uiText('Off', '关') },
      ];
      const segRow = h('div', { className: 'gxu-auto-seg-row' });
      for (const opt of levelOptions) {
        const isSel = curLevel === opt.value;
        const pill = h('button', {
          type: 'button',
          className: 'gxu-auto-seg-btn',
          role: 'menuitemradio',
          'data-section': 'thinking',
          'data-value': opt.value,
          'data-selected': isSel ? 'true' : 'false',
          'aria-checked': isSel ? 'true' : 'false',
          textContent: opt.label,
        });
        pill.addEventListener('click', (e) => {
          e.stopPropagation();
          setAutoThinkingLevel(opt.value);
          syncWorkspaceModeUI();
          renderAutoHighMenu();
          if (opt.value !== 'off') {
            autoHighDoneScopes.clear();
            autoHighUserOverrides.clear();
            autoHighAttempts.clear();
            ensureHighThinkingLevel();
          }
        });
        segRow.appendChild(pill);
      }
      autoHighMenu.appendChild(segRow);
    };

    const setAutoHighMenuOpen = (open) => {
      autoHighMenuOpen = Boolean(open);
      if (autoHighMenuOpen) {
        setLanguageMenuOpen(false);
        renderAutoHighMenu();
      }
      const flag = autoHighMenuOpen ? 'true' : 'false';
      setAttrIfChanged(autoHighBtn, 'data-open', flag);
      setAttrIfChanged(autoHighBtn, 'aria-expanded', flag);
      setAttrIfChanged(autoHighMenu, 'data-open', flag);
    };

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
        languageWrap,
        autoHighWrap,
      ]),
    ]);

    uiRefs = {
      languageSelect,
      languageMenu,
      languageWrap,
      setLanguageMenuOpen,
      isLanguageMenuOpen: () => languageMenuOpen,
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
      autoHighLabel,
      autoHighMenu,
      autoHighWrap,
      setAutoHighMenuOpen,
      isAutoHighMenuOpen: () => autoHighMenuOpen,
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

    popoverEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (languageMenuOpen && !languageWrap.contains?.(e?.target)) {
        setLanguageMenuOpen(false);
      }
    });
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
      setAutoHighMenuOpen(!autoHighMenuOpen);
    });

    const closeOnOutsidePress = (e) => {
      if (!popoverOpen) return;
      const target = e?.target;
      if (autoHighMenuOpen && target && !autoHighWrap?.contains?.(target)) {
        setAutoHighMenuOpen(false);
      }
      if (target && (badgeEl?.contains?.(target) || popoverEl?.contains?.(target))) {
        return;
      }
      togglePopover(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePress, true);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && autoHighMenuOpen) {
        setAutoHighMenuOpen(false);
        return;
      }
      if (e.key === 'Escape' && languageMenuOpen) {
        setLanguageMenuOpen(false);
        return;
      }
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

  function getViewportSize() {
    return {
      width: document.documentElement?.clientWidth || window.innerWidth || 1280,
      height: document.documentElement?.clientHeight || window.innerHeight || 800,
    };
  }

  function positionPopover() {
    if (!badgeEl || !popoverEl || !popoverOpen) return;
    const rect = badgeEl.getBoundingClientRect();
    const { width: viewportW, height: viewportH } = getViewportSize();
    const popW = 272;
    const popH = popoverEl.offsetHeight || 205;
    const left = Math.round(Math.max(12, Math.min(rect.left, viewportW - popW - 12)));
    const leftPx = `${left}px`;
    if (popoverEl.style.left !== leftPx) popoverEl.style.left = leftPx;

    const preferAboveBottom = Math.round(viewportH - rect.top + 10);
    if (viewportH - preferAboveBottom - popH >= 12) {
      const bottomPx = `${preferAboveBottom}px`;
      if (popoverEl.style.bottom !== bottomPx) popoverEl.style.bottom = bottomPx;
      if (popoverEl.style.top !== 'auto') popoverEl.style.top = 'auto';
    } else {
      const top = Math.round(Math.max(12, Math.min(viewportH - popH - 12, rect.bottom + 10)));
      const topPx = `${top}px`;
      if (popoverEl.style.top !== topPx) popoverEl.style.top = topPx;
      if (popoverEl.style.bottom !== 'auto') popoverEl.style.bottom = 'auto';
    }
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
    } else {
      uiRefs.setLanguageMenuOpen?.(false);
      uiRefs.setAutoHighMenuOpen?.(false);
    }
  }

  function findSettingsGearButton() {
    const scope = document.querySelector(SIDENAV_SELECTOR) || document;
    const buttons = Array.from(scope.querySelectorAll('button, [role="button"]'));
    const viewportH = window.innerHeight || 800;
    const minBottomTop = viewportH * 0.5;
    let best = null;
    let bestScore = -1;
    let bestBottom = -1;
    let fallbackIconBtn = null;
    let fallbackRight = -1;
    let fallbackBottom = -1;

    for (const btn of buttons) {
      const testId = (btn.getAttribute('data-test-id') || btn.getAttribute('data-testid') || '').toLowerCase();
      const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
      if (
        testId === 'actions-menu-button' ||
        /^more options for\b|更多选项/.test(aria) ||
        btn.closest?.(
          'conversations-list, .conversations-container, .conversation-items-container, [data-test-id="all-conversations"], [data-test-id="conversation"], #gxu-projects-section, #gxu-avatar-quota, #gxu-quota-popover'
        )
      ) {
        continue;
      }

      const titleAttr = (btn.getAttribute('title') || '').toLowerCase();
      const hasSettingsIconAttr = Boolean(
        btn.querySelector?.('mat-icon[fonticon="settings"], [data-mat-icon-name="settings"]')
      );
      const iconEl = !hasSettingsIconAttr
        ? btn.querySelector?.('mat-icon, .google-symbols, .luminous-symbols, .material-symbols-rounded, .material-symbols-outlined')
        : null;
      const hasSettingsIconText = Boolean(iconEl && (iconEl.textContent || '').trim() === 'settings');
      const hasSettingsTestId = testId.includes('settings');
      const matchesAttr =
        hasSettingsTestId ||
        /settings|设置|設定|preferences|偏好/.test(aria) ||
        /settings|设置|設定|preferences|偏好/.test(titleAttr);

      let rect = { left: 224, right: 256, top: 850, bottom: 882, width: 32, height: 32 };
      if (btn.getBoundingClientRect) {
        const r = btn.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0 || r.left > 440 || r.height > 64 || r.width > 280) continue;
        if (r.top < minBottomTop || r.bottom > viewportH + 4) continue;
        rect = r;
      }

      if (!hasSettingsIconAttr && !hasSettingsIconText && !matchesAttr) {
        // Fallback for React Island footer gear button rendered with inline <svg> and no settings aria-label
        if (
          rect.top >= viewportH * 0.72 &&
          rect.left >= 150 &&
          rect.width >= 20 &&
          rect.width <= 64 &&
          rect.height >= 20 &&
          rect.height <= 64 &&
          !btn.querySelector?.('img') &&
          Boolean(btn.querySelector?.('svg, mat-icon, .google-symbols, .luminous-symbols'))
        ) {
          if (rect.bottom > fallbackBottom + 4 || (Math.abs(rect.bottom - fallbackBottom) <= 4 && rect.right > fallbackRight)) {
            fallbackIconBtn = btn;
            fallbackRight = rect.right;
            fallbackBottom = rect.bottom;
          }
        }
        continue;
      }

      const isNativeButton = String(btn.tagName || '').toUpperCase() === 'BUTTON';
      const score =
        (hasSettingsTestId ? 8 : 0) +
        (isNativeButton ? 4 : 0) +
        (hasSettingsIconAttr || hasSettingsIconText ? 2 : 0) +
        (matchesAttr ? 1 : 0);

      if (score > bestScore || (score === bestScore && rect.bottom > bestBottom)) {
        best = btn;
        bestScore = score;
        bestBottom = rect.bottom;
      }
    }
    return best || fallbackIconBtn;
  }

  let lastBadgeLayout = { hidden: true, left: -9999, bottom: -9999, width: -9999 };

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
      if (
        (projectsSectionEl && cur.contains?.(projectsSectionEl)) ||
        cur.querySelector?.('section, [data-test-id="conversation"], conversations-list')
      ) {
        break;
      }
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
    let avatarRight = 0;
    const scope = findFooterScope(gear, sidenav);
    if (!scope) return maxRight;
    const gearCenterY = gearRect.top + gearRect.height / 2;
    const isHiddenEl = (el) => {
      if (!el || typeof getComputedStyle !== 'function') return false;
      try {
        const st = getComputedStyle(el);
        if (st?.display === 'none' || st?.visibility === 'hidden' || st?.opacity === '0') return true;
        const pr = el.getBoundingClientRect?.();
        if (pr && pr.width <= 2 && pr.height <= 2) return true;
      } catch {}
      return false;
    };
    const inRowBand = (r) =>
      r &&
      r.width > 1 &&
      r.height > 1 &&
      r.height <= 72 &&
      Math.abs(r.top + r.height / 2 - gearCenterY) <= 22 &&
      r.right < gearRect.left - 8;

    if (scope.querySelectorAll) {
      for (const media of scope.querySelectorAll('img, svg')) {
        if (gear.contains?.(media) || projectsSectionEl?.contains?.(media) || badgeEl?.contains?.(media) || isHiddenEl(media)) continue;
        const r = media.getBoundingClientRect?.();
        if (inRowBand(r) && r.left < gearRect.left - 48) {
          if (String(media.tagName || '').toUpperCase() === 'IMG' && r.right > avatarRight) {
            avatarRight = r.right;
          }
          if (r.right > maxRight) {
            maxRight = r.right;
          }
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
        if (!parent || gear.contains?.(parent) || projectsSectionEl?.contains?.(parent) || badgeEl?.contains?.(parent) || isHiddenEl(parent)) continue;
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect?.();
        if (inRowBand(r) && r.left < gearRect.left - 48 && r.right > maxRight) {
          maxRight = r.right;
        }
      }
    } else {
      const descendants = scope.querySelectorAll ? scope.querySelectorAll('*') : (scope.children || []);
      for (const child of descendants) {
        if (
          child === gear ||
          child === badgeEl ||
          child.contains?.(gear) ||
          gear.contains?.(child) ||
          projectsSectionEl?.contains?.(child) ||
          badgeEl?.contains?.(child) ||
          isHiddenEl(child)
        ) {
          continue;
        }
        const r = child.getBoundingClientRect?.();
        if (inRowBand(r) && r.left < gearRect.left - 48 && r.right > maxRight) {
          maxRight = r.right;
        }
      }
    }

    if (maxRight > gearRect.left - 88 && avatarRight > 0 && avatarRight < gearRect.left - 110) {
      maxRight = Math.min(maxRight, avatarRight + 56);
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

    // Horizontally center between profile text right edge and gear icon visual left edge
    const gearIconEl = gear.querySelector?.('svg, mat-icon, .google-symbols, .luminous-symbols, .material-symbols-outlined, .material-symbols-rounded');
    const gearIconRect = gearIconEl?.getBoundingClientRect?.();
    const gearVisualLeft =
      gearIconRect && gearIconRect.width > 0 && gearIconRect.left >= gearRect.left && gearIconRect.right <= gearRect.right
        ? gearIconRect.left
        : gearRect.left;
    const { height: viewportH } = getViewportSize();
    const centeredLeft = Math.round(profileRight + (gearVisualLeft - profileRight - badgeWidth) / 2);
    const left = Math.min(maxLeft, Math.max(Math.max(72, minLeft), centeredLeft));
    const top = Math.round(gearRect.top + gearRect.height / 2 - 17);
    const bottom = Math.round(Math.max(4, viewportH - (top + 34)));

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
    if (Math.abs(bottom - lastBadgeLayout.bottom) > 1 || badgeEl.style.top !== 'auto') {
      badgeEl.style.bottom = `${bottom}px`;
      badgeEl.style.top = 'auto';
      lastBadgeLayout.bottom = bottom;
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

    const rawItems = entries.map(({ role, text, el }) => ({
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
    const idCounts = new Map();
    for (const item of rawItems) {
      if (!item.id) continue;
      const k = `${item.role}:${item.id}`;
      idCounts.set(k, (idCounts.get(k) || 0) + 1);
    }
    return rawItems.map((item) => (
      item.id && (idCounts.get(`${item.role}:${item.id}`) || 0) > 1
        ? { ...item, id: '' }
        : item
    ));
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
    for (let start = 0; start <= previous.length - next.length; start++) {
      if (next.every((message, index) => sameExportMessage(previous[start + index], message))) {
        return previous;
      }
    }
    for (let size = Math.min(previous.length, next.length); size > 0; size--) {
      if (previous.slice(-size).every((message, index) => sameExportMessage(message, next[index]))) {
        return previous.concat(next.slice(size));
      }
    }
    throw new Error('Conversation windows do not overlap');
  }

  async function loadFullConversation(scroller, report, options = {}) {
    const interval = options.interval ?? 260;
    const idlePolls = options.idlePolls ?? 4;
    const timeout = options.timeout ?? 180000;
    const isCancelled = typeof options.isCancelled === 'function' ? options.isCancelled : () => false;
    let deadline = Date.now() + timeout;
    const progress = () => { deadline = Date.now() + timeout; };
    const AT_TOP_EPS = 6;
    const AT_BOTTOM_EPS = 12;
    const originalTop = scroller.scrollTop;
    const originalMax = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const wasAtBottom = originalMax > 0 && originalMax - originalTop <= AT_BOTTOM_EPS;
    const conversationKey = extractConversationKey();
    const initialMessages = collectConversationMessages();
    let bestMessages = initialMessages;
    const rememberBest = (list) => {
      if (Array.isArray(list) && list.length > bestMessages.length) {
        bestMessages = list;
      }
    };
    const messageKey = (message) => JSON.stringify([message.role, message.id || message.text]);
    const windowSignature = (list) =>
      list.map((m) => `${m.role}|${m.id || ''}|${m.text.length}|${m.text.slice(0, 48)}|${m.text.slice(-48)}`).join('\n');
    const seen = new Set(initialMessages.map(messageKey));
    let largestWindow = initialMessages.length;
    const wait = (delay) => new Promise((resolve) => setTimeout(resolve, delay));
    const scroll = (top) => {
      scroller.scrollTop = top;
      scroller.dispatchEvent?.(new Event('scroll', { bubbles: true }));
    };
    const check = () => {
      if (isCancelled()) throw new Error('Export cancelled by user');
      if (Date.now() > deadline) throw new Error('Conversation loading timed out');
      if (extractConversationKey() !== conversationKey || scroller.isConnected === false) {
        throw new Error('Conversation changed during export');
      }
    };
    const loading = () => {
      const selector = '[role="progressbar"], mat-spinner, .mat-mdc-progress-spinner, [data-test-id*="loading"]';
      const roots = [scroller, scroller.parentElement, document.querySelector?.('chat-window, [data-test-id="chat-window"]')];
      return roots.some((root) => Array.from(root?.querySelectorAll?.(selector) || []).some((el) => {
        if (el.closest?.('#gxu-avatar-quota, #gxu-quota-popover, #gxu-projects-section, spark-thinking-steps, [aria-expanded="false"]') || !isTurnVisible(el)) return false;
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
        rememberBest(messages);
        const keys = messages.map(messageKey);
        if (messages.length > largestWindow || keys.some((key) => !seen.has(key))) progress();
        largestWindow = Math.max(largestWindow, messages.length);
        for (const key of keys) seen.add(key);
        const next = windowSignature(messages);
        const currentHeight = scroller.scrollHeight;
        if (next === signature && Math.abs(currentHeight - height) <= 4 && !loading()) {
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
        if (scroller.scrollTop <= AT_TOP_EPS && scroller.scrollHeight > scroller.clientHeight + AT_TOP_EPS) {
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
        stableTop = top && current.signature === top.signature && Math.abs(current.height - top.height) <= 4
          && scroller.scrollTop <= AT_TOP_EPS ? stableTop + 1 : 0;
        top = current;
      }
      const topMessages = top.messages;
      rememberBest(topMessages);
      const containsWindow = (all, window) => window.length === 0 || all.some((_, start) =>
        start + window.length <= all.length && window.every((message, index) => sameExportMessage(message, all[start + index])));
      const maxScroll = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      // Gemini currently retains loaded turns. Prove retention with one bottom jump before crawling.
      scroll(maxScroll());
      const { messages: bottomMessages } = await settle();
      rememberBest(bottomMessages);
      const retained = maxScroll() - scroller.scrollTop <= AT_BOTTOM_EPS
        && topMessages.length > 0 && bottomMessages.length >= topMessages.length
        && topMessages.every((message, index) => sameExportMessage(message, bottomMessages[index]))
        && containsWindow(bottomMessages, initialMessages);
      let messages;
      if (retained) {
        messages = bottomMessages;
      } else {
        scroll(0);
        ({ messages } = await settle());
        rememberBest(messages);
        let furthestPosition = scroller.scrollTop;
        let stalled = 0;
        const stepFactors = [0.65, 0.32, 0.16, 0.08];
        while (maxScroll() - scroller.scrollTop > AT_BOTTOM_EPS) {
          check();
          const before = scroller.scrollTop;
          let merged = null;
          let lastMergeErr = null;
          for (const factor of stepFactors) {
            const targetTop = Math.min(maxScroll(), before + Math.max(1, scroller.clientHeight * factor));
            scroll(targetTop);
            const { messages: nextMessages } = await settle(Math.min(2, idlePolls), Math.min(interval, 100));
            try {
              merged = mergeExportMessages(messages, nextMessages);
              lastMergeErr = null;
              break;
            } catch (err) {
              lastMergeErr = err;
              if (factor === stepFactors[stepFactors.length - 1] || before + 1 >= maxScroll()) {
                break;
              }
              scroll(before);
              await wait(Math.min(interval, 40));
            }
          }
          if (lastMergeErr) throw lastMergeErr;
          messages = merged;
          rememberBest(messages);
          report(messages.filter((message) => message.role === 'user').length);
          // Browser scroll offsets can be fractional (Windows 125%/150% DPI) and layout can shrink during hydration.
          if (scroller.scrollTop > before + 0.5 || maxScroll() - scroller.scrollTop <= AT_BOTTOM_EPS) {
            stalled = 0;
            if (scroller.scrollTop > furthestPosition + 0.5) {
              furthestPosition = scroller.scrollTop;
              progress();
            }
          } else if (++stalled >= 5) {
            // If we already scrolled to near-bottom and browser clamped scrollTop, stop cleanly.
            if (maxScroll() - scroller.scrollTop <= Math.max(48, scroller.clientHeight * 0.1)) {
              break;
            }
            throw new Error('Conversation scroller did not advance');
          }
        }
        if (!containsWindow(messages, initialMessages)) {
          try {
            messages = mergeExportMessages(messages, initialMessages);
          } catch {
            // Keep crawled messages rather than discarding the entire export
          }
        }
        rememberBest(messages);
      }
      console.info('[Gemini Usage Timeline] Export history loaded:', {
        scrollerTag: scroller.tagName,
        scrollerId: scroller.id,
        initialCount: initialMessages.length,
        finalCount: messages.length,
        scrollHeight: scroller.scrollHeight,
      });
      return messages;
    } catch (err) {
      if (err && typeof err === 'object' && !err.partialMessages && bestMessages.length > 0) {
        err.partialMessages = bestMessages;
      }
      throw err;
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
    let cancelled = false;
    const status = h('div', {
      id: 'gxu-export-toast',
      className: 'gxu-m3-toast',
      role: 'status',
      'aria-live': 'polite',
      'data-state': 'loading',
      'data-clickable': 'true',
      title: uiText('Click to cancel export', '点击取消导出'),
    });
    status.addEventListener('click', () => {
      if (status.getAttribute('data-state') === 'loading') {
        cancelled = true;
      }
    });
    (document.body || document.documentElement).appendChild(status);
    const report = (count) => {
      status.textContent = uiText(`Loading full chat · ${count} turns`, `正在加载完整对话 · ${count} 轮`);
      uiRefs.exportBtn?.setAttribute('title', status.textContent);
    };
    const triggerDownload = (messages) => {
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
      return { filename, markdown: md };
    };
    report(0);
    try {
      const scroller = findChatScroller(document.querySelector(USER_TURN_SELECTOR));
      let messages = null;
      let partialReason = '';
      if (scroller) {
        try {
          messages = await loadFullConversation(scroller, report, { ...options, isCancelled: () => cancelled });
        } catch (loadErr) {
          if (cancelled || loadErr?.message === 'Export cancelled by user' || loadErr?.message === 'Conversation changed during export') {
            throw loadErr;
          }
          const fallback =
            (Array.isArray(loadErr?.partialMessages) && loadErr.partialMessages.length > 0)
              ? loadErr.partialMessages
              : collectConversationMessages();
          if (!fallback.length || options.strictFullLoad === true) {
            throw loadErr;
          }
          console.warn('[Gemini Usage Timeline] Full history load incomplete, exporting loaded turns:', loadErr);
          messages = fallback;
          partialReason = String(loadErr?.message || 'load incomplete');
        }
      } else {
        messages = collectConversationMessages();
      }
      if (!messages.length) throw new Error('Conversation has no exportable messages');
      const result = triggerDownload(messages);
      const turns = messages.filter((m) => m.role === 'user').length;
      status.removeAttribute('data-clickable');
      if (partialReason) {
        status.setAttribute('data-state', 'warn');
        status.textContent = uiText(
          `Exported ${turns} loaded turns (partial: ${partialReason})`,
          `已导出已加载的 ${turns} 轮（未完整加载）`
        );
        setTimeout(() => status.remove(), 5500);
        return { ...result, partial: true, reason: partialReason };
      }
      status.setAttribute('data-state', 'done');
      status.textContent = uiText(`Exported ${turns} turns`, `已导出 ${turns} 轮对话`);
      setTimeout(() => status.remove(), 2200);
      return result;
    } catch (error) {
      status.removeAttribute('data-clickable');
      if (cancelled || error?.message === 'Export cancelled by user') {
        status.setAttribute('data-state', 'done');
        status.textContent = uiText('Export cancelled', '已取消导出');
        setTimeout(() => status.remove(), 2000);
        return null;
      }
      console.error('[Gemini Usage Timeline] Export failed:', error);
      status.setAttribute('data-state', 'error');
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

  const DEFAULT_MODEL_PRESETS = ['Neon', 'Carbon', 'Pro', 'Flash', 'Thinking'];

  function normalizeAutoThinkingLevel(raw) {
    const val = String(raw ?? '').trim().toLowerCase();
    if (val === '0' || val === 'false' || val === 'off' || val === 'none') return 'off';
    if (val === 'low') return 'low';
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

  function getDefaultModelPreference() {
    const raw = String(safeGetStorage(STORAGE_KEYS.defaultModel) || '').trim();
    return normalizeModelMemoryKey(raw) ? raw : '';
  }

  function setDefaultModelPreference(model) {
    const clean = stripMaterialIconLigatures(String(model || ''))
      .replace(/\b(?:low|medium|high|thinking)\b/gi, '')
      .replace(/[低中高]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    safeSetStorage(STORAGE_KEYS.defaultModel, normalizeModelMemoryKey(clean) ? clean : '');
  }

  function formatAutoThinkingLabel(level, defaultModel = getDefaultModelPreference()) {
    const model = String(defaultModel || '').trim();
    if (model) {
      if (level === 'off') return model;
      const lvlTag =
        level === 'medium'
          ? uiText('Med', '中')
          : level === 'low'
            ? uiText('Low', '低')
            : uiText('High', '高');
      return `${model} · ${lvlTag}`;
    }
    if (level === 'medium') return uiText('Auto: Medium', '自动思考：中');
    if (level === 'low') return uiText('Auto: Low', '自动思考：低');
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
      const defModel = getDefaultModelPreference();
      setAttrIfChanged(uiRefs.autoHighBtn, 'data-workspace-mode', mode);
      setAttrIfChanged(uiRefs.autoHighBtn, 'data-level', level);
      setAttrIfChanged(uiRefs.autoHighBtn, 'data-model', defModel);
      setAttrIfChanged(uiRefs.autoHighBtn, 'data-enabled', level !== 'off' || Boolean(defModel) ? 'true' : 'false');
      if (uiRefs.autoHighLabel) {
        uiRefs.autoHighLabel.textContent = formatAutoThinkingLabel(level, defModel);
      } else {
        uiRefs.autoHighBtn.textContent = formatAutoThinkingLabel(level, defModel);
      }
      setAttrIfChanged(
        uiRefs.autoHighBtn,
        'title',
        uiText('Select default model and auto thinking level', '选择默认模型与自动思考强度')
      );
    }
    return mode;
  }

  function extractModeButtonMeta(btn) {
    const aria = (btn.getAttribute?.('aria-label') || '').trim();
    const rawText = (btn.innerText || btn.textContent || '').trim();
    const cleanedText = stripMaterialIconLigatures(rawText);
    const ariaSelectionMatch = aria.match(/(?:currently|selected\s+model\s*:|当前模式为|目前模式為)\s*[“"「『]?([^”"」』]+)[”"」』]?$/i);
    const ariaSelection = ariaSelectionMatch ? stripMaterialIconLigatures(ariaSelectionMatch[1]) : '';
    const effectiveLabel = cleanedText || ariaSelection || aria;
    const combinedSelection = `${cleanedText} ${ariaSelection}`.trim() || aria;

    const isAuto = /^(?:auto(?:\b|\s|$)|自动|自動)/i.test(effectiveLabel) || /^(?:auto|自动|自動)$/i.test(ariaSelection);
    const isHigh = /\bhigh\b|(?:^|\s|[A-Za-z0-9])高(?:$|[\s”"」』])/i.test(combinedSelection);
    const isMedium = /\bmedium\b|(?:^|\s|[A-Za-z0-9])中(?:$|[\s”"」』])/i.test(combinedSelection);
    const isLow = /\blow\b|(?:^|\s|[A-Za-z0-9])低(?:$|[\s”"」』])/i.test(combinedSelection);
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
        '[data-test-id="bard-mode-menu-button"], [data-testid="bard-mode-menu-button"], button[aria-label^="Selected model:"], button[aria-label*="mode picker" i], button[aria-label*="模式选择器"], button[aria-label*="模式選擇器"], button[aria-label*="当前模式"], button[aria-label*="目前模式"], button[aria-label*="已选择的模型"], button[aria-label*="已選取的模型"], button[aria-label*="选择模型"], button[aria-label*="選擇模型"]'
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
    return Array.from(controls).find((el) => {
      if (!isElementRendered(el)) return false;
      // Never match sidebar items (e.g. a chat's "More options for ... STOP ..." button)
      if (
        el.closest?.(
          'aside[data-test-id="side-nav"], bard-sidenav, side-navigation-v2, sidenav-island-host, conversations-list, #gxu-projects-section'
        )
      ) {
        return false;
      }
      const dt = (el.getAttribute?.('data-test-id') || el.getAttribute?.('data-testid') || '').toLowerCase();
      if (dt === 'actions-menu-button' || dt.includes('menu-button')) return false;
      if (el.getAttribute?.('aria-haspopup') === 'menu') return false;
      const isDirectStopIcon =
        el.classList?.contains?.('stop') ||
        el.getAttribute?.('fonticon') === 'stop' ||
        el.getAttribute?.('data-mat-icon-name') === 'stop';
      if (isDirectStopIcon) return true;
      const aria = String(el.getAttribute?.('aria-label') || '').trim();
      if (!aria || aria.length > 48) return false;
      return /^(?:stop(?:\s|$)|停止)/i.test(aria);
    }) || null;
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
      if (byCtrl && isElementRendered(byCtrl)) return byCtrl;
    }
    const gemMenu = document.querySelector?.('[data-test-id="gem-mode-menu"]');
    if (gemMenu && isElementRendered(gemMenu)) return gemMenu;
    const btnId = btn.id;
    const menus = Array.from(document.querySelectorAll?.('[role="menu"]') || []).filter((m) => !isOwnNode(m) && isElementRendered(m));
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
    if (btn.getAttribute?.('aria-expanded') === 'true' || isElementRendered(document.querySelector?.('[data-test-id="gem-mode-menu"]'))) return false;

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
        : targetLevel === 'low'
          ? /thinking\s*level\s+low\b|思考[^\n]*低/i
          : /thinking\s*level\s+high\b|思考[^\n]*高/i;

    (async () => {
      let outcome = 'retry';
      try {
        const menu = await pollForValue(() => { const m = findRootModeMenu(btn); return m && isElementRendered(m) && m.querySelector?.('[role="menuitem"], [role="menuitemradio"]') ? m : null; }, [40, 60, 80, 100, 150]);
        if (menu) {
          let thinkingItems = collectThinkingRadios(menu);
          let targetEntry = thinkingItems.find((x) => x.level === targetLevel) || null;

          if (!targetEntry) {
            const subTrigger = findThinkingSubmenuTrigger(menu);
            if (subTrigger) {
              const subText = stripMaterialIconLigatures(subTrigger.innerText || subTrigger.textContent || '');
              const subHasInlineRadios = (subTrigger.querySelectorAll?.('[role="menuitemradio"]').length || 0) > 0;
              if (!subHasInlineRadios && !/低[\s\S]*高|low[\s\S]*high/i.test(subText) && subTriggerAlreadyRe.test(subText)) {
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
                  const inlineItems = collectThinkingRadios(menu);
                  const inlineHit = inlineItems.find((x) => x.level === targetLevel && isElementRendered(x.el))
                    || inlineItems.find((x) => x.level === targetLevel);
                  if (inlineHit) return inlineHit;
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
        if (outcome === 'clicked_target') {
          await pollForValue(() => (!isElementRendered(document.querySelector?.('[data-test-id="gem-mode-menu"]')) ? true : null), [60, 80, 100]);
        }
        if (liveBtn.getAttribute?.('aria-expanded') === 'true' || isElementRendered(document.querySelector?.('[data-test-id="gem-mode-menu"]'))) {
          closeActiveMenuOverlay(liveBtn);
          await pollForValue(() => (!isElementRendered(document.querySelector?.('[data-test-id="gem-mode-menu"]')) ? true : null), [60, 80, 100]);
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
  // Per-Conversation Model Memory (e.g. Neon vs Carbon)
  // ---------------------------------------------------------------------------

  const CONV_MODEL_MEMORY_LIMIT = 250;
  let modelRestoreInFlight = false;
  let lastRestoredModelConvKey = '';
  let modelRestoreTimer = null;

  function normalizeModelMemoryKey(raw) {
    const cleaned = stripMaterialIconLigatures(String(raw || ''))
      .replace(/\b(?:low|medium|high|thinking)\b/gi, '')
      .replace(/[低中高]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    if (!cleaned || cleaned === 'auto' || cleaned === '自动' || cleaned === '自動') return '';
    return cleaned;
  }

  function extractModelOptionLabel(el) {
    if (!el) return '';
    const explicit =
      el.querySelector?.('.mode-title, .gds-label-l, .label, [data-test-id="mode-title"]')?.textContent || '';
    if (explicit.trim()) return stripMaterialIconLigatures(explicit).trim();
    const aria = (el.getAttribute?.('aria-label') || '').trim();
    if (aria) {
      const head = aria.split(/[,，\n]/)[0] || '';
      if (head.trim()) return stripMaterialIconLigatures(head).trim();
    }
    const firstLine = String(el.innerText || el.textContent || '')
      .split(/\r?\n/)
      .map((s) => stripMaterialIconLigatures(s).trim())
      .find(Boolean) || '';
    return firstLine;
  }

  function loadConvModelMap() {
    const key = STORAGE_KEYS.convModelsPrefix + getProjectAccountKey();
    try {
      const parsed = JSON.parse(safeGetStorage(key) || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveConvModelForConv(convId, modelLabel) {
    const id = normalizeConversationId(convId);
    const label = stripMaterialIconLigatures(String(modelLabel || ''))
      .replace(/\b(?:low|medium|high|thinking)\b/gi, '')
      .replace(/[低中高]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const norm = normalizeModelMemoryKey(label);
    if (!id || !norm) return false;
    const map = loadConvModelMap();
    map[id] = { model: label, norm, updatedAt: Date.now() };
    const entries = Object.entries(map);
    if (entries.length > CONV_MODEL_MEMORY_LIMIT) {
      entries.sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0));
      const trimmed = {};
      for (const [k, v] of entries.slice(0, CONV_MODEL_MEMORY_LIMIT)) trimmed[k] = v;
      safeSetStorage(STORAGE_KEYS.convModelsPrefix + getProjectAccountKey(), JSON.stringify(trimmed));
    } else {
      safeSetStorage(STORAGE_KEYS.convModelsPrefix + getProjectAccountKey(), JSON.stringify(map));
    }
    return true;
  }

  function getSavedModelForConv(convId) {
    const id = normalizeConversationId(convId);
    if (!id) return null;
    const entry = loadConvModelMap()[id];
    if (!entry || !entry.norm) return null;
    return entry;
  }

  async function applyModelSelectionStealth(targetModelLabel, { silentToast = false } = {}) {
    const targetNorm = normalizeModelMemoryKey(targetModelLabel);
    if (!targetNorm || modelRestoreInFlight || autoHighInFlight || isCurrentlyGenerating()) return false;
    const btn = findModePickerButton();
    if (!btn || btn.disabled || btn.getAttribute?.('aria-disabled') === 'true') return false;
    const currentMeta = extractModeButtonMeta(btn);
    if (normalizeModelMemoryKey(currentMeta.modelBase) === targetNorm) return false;

    modelRestoreInFlight = true;
    document.documentElement?.classList?.add('gxu-auto-thinking-stealth');
    let switched = false;
    try {
      btn.click?.();
      const menu = await pollForValue(() => {
        const m = findRootModeMenu(btn);
        return m && isElementRendered(m) && m.querySelector?.('[role="menuitem"], [role="menuitemradio"]') ? m : null;
      }, [40, 60, 80, 120]);
      if (menu) {
        const modelItems = Array.from(
          menu.querySelectorAll?.('gem-menu-item[role="menuitemradio"], [role="menuitemradio"], [role="menuitem"]') || []
        ).filter(isModelOptionItem);
        const match = modelItems.find((el) => normalizeModelMemoryKey(extractModelOptionLabel(el)) === targetNorm)
          || modelItems.find((el) => normalizeModelMemoryKey(extractModelOptionLabel(el)).startsWith(targetNorm));
        if (match && match.getAttribute?.('aria-disabled') !== 'true') {
          if (match.getAttribute?.('aria-checked') !== 'true') {
            match.click?.();
            switched = true;
            await waitMs(60);
          }
        }
      }
    } catch {
      // Ignore transient UI errors
    } finally {
      const liveBtn = findModePickerButton() || btn;
      if (liveBtn.getAttribute?.('aria-expanded') === 'true' || isElementRendered(document.querySelector?.('[data-test-id="gem-mode-menu"]'))) {
        closeActiveMenuOverlay(liveBtn);
      }
      document.documentElement?.classList?.remove('gxu-auto-thinking-stealth');
      modelRestoreInFlight = false;
      if (switched) {
        clearAutoHighForConv(extractConversationKey());
        if (!silentToast) {
          showCompanionToast(uiText(`Model: ${targetModelLabel}`, `已切换模型：${targetModelLabel}`), { durationMs: 1800 });
        }
        setTimeout(() => ensureHighThinkingLevel(), 260);
      }
    }
    return switched;
  }

  async function restoreSavedModelForCurrentConv({ force = false } = {}) {
    if (modelRestoreInFlight || autoHighInFlight || isCurrentlyGenerating()) return false;
    if (NON_CHAT_PATH_RE.test(location.pathname)) return false;
    const convKey = extractConversationKey();
    const isDraft = !convKey || isDraftConversationKey(convKey);
    const convId = isDraft ? '' : normalizeConversationId(convKey);
    const scopeId = convId || 'draft';
    if (!force && lastRestoredModelConvKey === scopeId) return false;

    const saved = convId ? getSavedModelForConv(convId) : null;
    const targetModel = saved?.model || getDefaultModelPreference();
    lastRestoredModelConvKey = scopeId;
    if (!targetModel) return false;

    return applyModelSelectionStealth(targetModel);
  }

  function scheduleModelRestoreForCurrentConv(delayMs = 240) {
    clearTimeout(modelRestoreTimer);
    modelRestoreTimer = setTimeout(() => {
      modelRestoreTimer = null;
      restoreSavedModelForCurrentConv();
    }, delayMs);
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

  // 63 Authentic Google Lumi / Material Symbols Rounded (wght300, 960x960) vector icons (0 duplicates, shared 1:1 with Android v0.7.0)
  const PROJECT_ICONS = [
    { key: 'folder', label: 'Folder', androidIconId: 1, paths: ["M566.85,720.38q44.62,0 69.62-0.38t43.62-8q14.77-5.38 27.35-14.58t22.96-20.96q8-10 14.38-24t14.38-35.38L786,540.15q6.77-18.92 11.65-39.27t-10.27-38.27q-9.15-12.15-26.54-16.04t-53.69-3.88H489.46q-17.77,0-32,0.92t-28,11.31q-19.85,15.31-28.77,50.62L326.77,720.38H566.85Zm-346.54,60q-50.61,0-85.46-34.65T100,660.46v-265q0-54.54 2.62-84.92t12.85-50.85q10.23-21.08 26.69-37.35t37.54-26.5q20.85-10.62 51.23-13.23T315.85,180h56.46q33.54,0 57.35,12.15t43.88,38.46q11.15,14.54 23.5,20.62t30.27,6.08H751.54q12.77,0 21.38,8.62t8.62,21.38t-8.62,21.38t-21.38,8.62H527.31q-33.54,0-57.54-12.15t-44.08-38.46q-11.15-14.15-23.5-20.42T372.31,240H315.85q-43.38,0-67.58,0.88t-41.19,8.88q-12.15,6.38-21.54,15.77t-16.15,21.54q-8,17-8.69,41T160,395.46v265q0,24.69 17.62,42.31t42.69,17.62q19.31,0 35.15-10.85t22-29.77l67.08-193.08Q353.77,460 360,445.15t14.85-24.69q8.85-9.85 19.5-17.88t23.5-12.65q12.23-4.62 27.58-5.92t44.04-1.31H707.15q43.69,0 68.08,4.31t43.23,18.08Q840,419.92 849.08,438t9.69,38.38q1.23,19.69-3.88,40.81t-12.35,42.42l-26.62,76.92q-10.23,28.08-18.96,46.42T776,715.15q-15.85,18.08-34.12,30.92t-39.73,21.46q-21.85,8.62-52.12,10.73t-83.19,2.12H220.31Z"] },
    { key: 'android', label: 'Android', androidIconId: 12, paths: ["M73.85 699.61q9.23-96.92 59-176.38Q182.62 443.77 261.08 394l-70.85-118.61q-8.23-12.85-4.11-27.7 4.11-14.84 16.96-22.46 12.84-8.23 27.69-4.42 14.85 3.81 22.46 16.65l73.46 122.62q35.31-14.85 73.73-22.27 38.43-7.42 79.58-7.42t79.58 7.42q38.42 7.42 73.73 22.27l73.46-122.62q7.61-12.84 22.46-16.65 14.85-3.81 27.69 4.42 12.85 7.62 16.66 22.46 3.8 14.85-3.81 27.7L698.92 394q78.46 49.77 128.23 129.23 49.77 79.46 59 176.38H73.85Zm627.99-139.57q1.31-15.96-8.53-31.81-9.85-15.85-24.7-20.46-14.84-4.62-27.07 3.61t-13.85 24.08q-1.61 15.85 8.23 31.69 9.85 15.85 25 20.58 15.16 4.73 27.39-3.5t13.53-24.19Zm-402.45 27.19q14.84-4.62 24.69-20.46 9.84-15.46 8.54-31.62-1.31-16.15-13.54-24.38-12.23-8.23-27.39-3.5-15.15 4.73-25 20.58-9.84 15.46-8.23 31.5 1.62 16.03 13.85 24.26 12.23 8.24 27.08 3.62Z"] },
    { key: 'windows', label: 'Windows', androidIconId: 1, paths: ["M212.31 820q-29.92 0-51.12-21.19Q140 777.61 140 747.69v-535.38q0-29.92 21.19-51.12Q182.39 140 212.31 140h535.38q29.92 0 51.12 21.19Q820 182.39 820 212.31v535.38q0 29.92-21.19 51.12Q777.61 820 747.69 820H212.31ZM510 510v250h237.69q5.39 0 8.85-3.46t3.46-8.85V510H510Zm0-60h250v-237.69q0-5.39-3.46-8.85t-8.85-3.46H510v250Zm-60 0v-250H212.31q-5.39 0-8.85 3.46t-3.46 8.85V450h250Zm0 60H200v237.69q0 5.39 3.46 8.85t8.85 3.46H450v-250Z"] },
    { key: 'monitor', label: 'Monitor', androidIconId: 1, paths: ["M420 760v-80H172.31Q142 680 121 659q-21-21-21-51.31v-395.38Q100 182 121 161q21-21 51.31-21h615.38Q818 140 839 161q21 21 21 51.31v395.38Q860 638 839 659q-21 21-51.31 21H540v80h50q12.77 0 21.38 8.62Q620 777.23 620 790t-8.62 21.38Q602.77 820 590 820H370q-12.77 0-21.38-8.62Q340 802.77 340 790t8.62-21.38Q357.23 760 370 760h50ZM172.31 620h615.38q4.62 0 8.46-3.84 3.85-3.85 3.85-8.47v-395.38q0-4.62-3.85-8.46-3.84-3.85-8.46-3.85H172.31q-4.62 0-8.46 3.85-3.85 3.84-3.85 8.46v395.38q0 4.62 3.85 8.47 3.84 3.84 8.46 3.84ZM160 620v-420 420Z"] },
    { key: 'desktop', label: 'Workstation', androidIconId: 1, paths: ["M480.77,426.15ZM450.77,780H130q-12.75,0-21.37-8.63T100,749.99t8.62-21.37T130,720H450.77q12.75,0 21.37,8.63t8.62,21.38t-8.62,21.37T450.77,780ZM212.31,672.31q-30.31,0-51.31-21T140,600V252.31Q140,222 161,201t51.31-21H786.92q12.75,0 21.37,8.63t8.62,21.38t-8.62,21.37T786.92,240H212.31q-4.62,0-8.46,3.85T200,252.31V600q0,4.62 3.85,8.46t8.46,3.85H450.77q12.75,0 21.37,8.63t8.62,21.38t-8.62,21.37t-21.37,8.62H212.31Zm591.54,41.15V401.92q0-2.69-1.92-4.62t-4.62-1.92H642.69q-2.69,0-4.62,1.92t-1.92,4.62V713.46q0,2.69 1.92,4.62t4.62,1.92H797.31q2.69,0 4.62-1.92t1.92-4.62ZM630.39,780q-22.6,0-38.41-15.82t-15.82-38.41V389.62q0-22.6 15.82-38.41t38.41-15.82H809.61q22.6,0 38.41,15.82t15.82,38.41V725.77q0,22.6-15.82,38.41T809.61,780H630.39Zm89.54-280q12.3,0 20.42-8.52t8.12-19.87q0-12.3-8.11-20.42t-20.52-8.12q-11.45,0-19.87,8.11t-8.42,20.52q0,11.45 8.52,19.87T719.93,500ZM720,557.69Z"] },
    { key: 'laptop', label: 'Laptop', androidIconId: 1, paths: ["M91.31,820q-12.38,0-20.69-8.62T62.31,790q0-12.38 8.62-21.19T92.31,760H867.69q12.38,0 21.19,8.81T897.69,790q0,12.77-8.81,21.38T867.69,820H91.31ZM375.15,704.61q-39.31,0-71.11-0.81T271.62,703q-74.85-5.62-119-48.81T102.23,537.08q-0.62-12.69-0.62-28.15q-1-13.08-1.31-30.23T100,442.92V402.31q0-18.62 0.31-35.77t1.31-30.62q0-15.08 0.62-28.15q6.23-73.54 50.38-116.73t119-48.81q0.62,0 32.42-1.12T375.15,140H583.85q19.85,0 38.31,0.31t33.31,0.31q16.85,1 32.31,1.62q75.85,5.62 119.81,48.81t50.19,116.73q0.62,13.08 1.62,28.15q0,13.46 0.31,30.62T860,402.31v40.62q0,19-0.31,35.96t-0.31,30.42q-1,15.08-1.62,27.77Q851.54,611 807.58,654.19T687.77,703q-15.46,0.62-32.31,0.62q-14.85,1-33.31,1.31t-38.31,0.31l-208.69-0.62Zm0-60l208.69,0.62q18.85,0 36.38-0.31T652,643.62q15.85,0 30.69-0.62q51.54-4 81.31-33t33.77-78.62q0.62-13.69 1.62-28.54q0-12.46 0.31-28.31T800,442.92V402.31q0-15.38-0.31-31.23t-0.31-28.69q-1-14.85-1.62-28.92q-4-49.23-33.77-78.23t-81.31-33q-14.85-0.62-30.69-1.62q-14.23,0-31.77-0.31T583.85,200H375.15q-36.85,0-67.35,1.12t-31.12,1.12q-50.54,4-80.5,33t-33.96,78.23q-0.62,14.08-0.62,28.92q-1,12.85-1.31,28.69T160,402.31v40.62q0,15.38 0.31,31.23t1.31,28.69q0,14.85 0.62,28.54q4,49.62 33.96,78.62t80.5,33q0.62,0 31.12,0.81t67.35,0.81Z"] },
    { key: 'phone', label: 'Mobile', androidIconId: 1, paths: ["M292.31 900q-29.92 0-51.12-21.19Q220 857.61 220 827.69v-695.38Q220 102 241 81q21-21 51.31-21h376.92q29.92 0 51.11 21.19 21.2 21.2 21.2 51.12v126.31q16.46 4.3 27.46 17.19 11 12.88 11 29.96v75.38q0 17.08-11 29.97-11 12.88-27.46 17.19v399.38q0 29.92-21.2 51.12Q699.15 900 669.23 900H292.31Zm0-60h376.92q5.38 0 8.85-3.46 3.46-3.46 3.46-8.85v-695.38q0-5.39-3.46-8.85-3.47-3.46-8.85-3.46H292.31q-5.39 0-8.85 3.46t-3.46 8.85v695.38q0 5.39 3.46 8.85t8.85 3.46ZM280 840v-720 720Zm226-604q10.15-10.15 10.15-25.23T506 185.54q-10.15-10.15-25.23-10.15t-25.23 10.15q-10.15 10.15-10.15 25.23T455.54 236q10.15 10.15 25.23 10.15T506 236Z"] },
    { key: 'terminal', label: 'Terminal', androidIconId: 12, paths: ["M378.69,780.38q-71.15,0-110.54-3.42t-66.85-16.65q-26.69-13.23-47.35-33.5t-33.5-46.96q-13.62-27.08-17.04-66.46T100,503.23V457.15q0-70.77 3.42-109.96t17.04-66.65q12.85-26.69 33.5-46.96t47.35-33.12q27.46-13.62 66.85-17.04T378.69,180H580.92q71.54,0 110.92,3.42t66.85,17.04q26.69,12.85 47.35,33.12t33.5,46.96q13.62,27.46 17.04,66.65T860,457.15v46.08q0,70.77-3.42,110.15t-17.04,66.46q-12.85,26.69-33.5,46.96t-47.35,33.5q-27.46,13.23-66.85,16.65t-110.92,3.42H378.69Zm0-60H580.92q60,0 94-0.88t57-12.5q17.77-8.77 31.65-22.65t22.65-31.65q12-23 12.88-56.42T800,503.23V457.15q0-59.62-0.88-93.04t-12.88-56.42q-8.77-17.77-22.65-31.65t-31.65-22.27q-23-11.62-57-12.69t-94-1.08H378.69q-60,0-93.81,1.08t-56.81,12.69q-17.77,8.38-31.65,22.27t-22.65,31.65q-11.62,23-12.69,56.42T160,457.15v46.08q0,59.62 1.08,93.04t12.69,56.42q8.77,17.77 22.65,31.65T228.08,707q23,11.62 56.81,12.5t93.81,0.88ZM264.31,617.23q-9.31-9.31-9.12-21.27t9.12-20.88l95.23-94.69l-95.23-94.69q-9.31-8.92-9.12-21.08t9.12-21.08q9.31-9.31 21.08-9.12t21.08,9.12L423.38,459.31q9.31,9.31 9.31,21.27t-9.31,20.88L306.46,617.23q-8.92,8.92-20.88,9.12t-21.27-9.12ZM480,626.15q-12.77,0-21.38-8.81T450,596.15q0-12.77 8.62-21.38T480,566.15H674.61q12.38,0 21.19,8.62t8.81,21.38q0,12.38-8.81,21.19t-21.19,8.81H480Z"] },
    { key: 'code_blocks', label: 'Shell / Script', androidIconId: 12, paths: ["M338.77,480l65.92-65.92q8.92-8.92 9.12-20.88t-9.12-21.27t-21.38-9.31t-21.38,9.31l-82.77,82.77q-5.62,5.62-7.92,11.85T268.92,480t2.31,13.46t7.92,11.85l83.15,83.15q8.92,8.92 21.19,9.12t21.58-9.12t9.31-21.08t-9.31-21.08L338.77,480Zm282.46,0l-66.31,66.31q-8.92,8.92-9.12,20.88t9.12,21.27t21.38,9.31t21.38-9.31l83.15-83.15q5.62-5.62 7.92-11.85T691.08,480t-2.31-13.46t-7.92-11.85l-83.15-83.15q-4.46-4.46-10.04-6.69t-11.15-2.23t-11.35,2.23t-10.23,6.69q-9.31,9.31-9.31,21.08t9.31,21.08L621.23,480ZM420,760.38H540.38q19.23,0 37.15-0.31t32.15-1.31q16.62,0 31.85-0.62q51.92-4 82.27-34.35t34.35-82.27q1-16.23 1.62-33.85q0-15.23 0.31-32.96t0.31-34.35V420q0-16.62-0.5-34.35t-0.5-32.96q-0.62-17.62-1.62-33.85q-4-51.92-34.35-82.27t-82.27-34.35q-15.23-0.62-31.85-1.62q-14.23,0-32.15-0.31T540,200H420q-19.23,0-37.15,0.31t-32.15,0.31q-16.62,1-31.85,1.62q-51.92,4-82.27,34.35t-34.35,82.27q-0.62,16.23-0.62,33.85q-1,15.23-1.31,32.96T200,420V540.38q0,16.62 0.31,34.35t1.31,32.96q0,17.62 0.62,33.85q4,51.92 34.35,82.27t82.27,34.35q15.23,0.62 31.85,0.62q14.23,1 32.15,1.31T420,760.38Zm0,60q-19.85,0-38.88-0.31t-33.88-1.31q-17.62,0-33.46-0.62Q237.54,811.92 193,767.38T142.23,646.61q-0.62-15.85-0.62-33.46q-1-14.85-1.31-33.88T140,540.38V420q0-19.85 0.31-38.88t1.31-34.27q0-17.23 0.62-33.08Q148.46,237.54 193,193t120.77-50.77q15.85-0.62 33.46-1.62q14.85,0 33.88-0.31T420,140H540q19.85,0 38.88,0.31t34.27,0.31q17.23,1 33.08,1.62Q722.46,148.46 767,193t50.77,120.77q1,15.85 1.62,33.08q0,15.23 0.5,34.27t0.5,38.88V540.38q0,19.85-0.31,38.88t-0.31,33.88q-0.62,17.62-1.62,33.46q-6.23,76.23-50.77,120.77T646.61,818.15q-15.85,0.62-33.08,0.62q-15.23,1-34.27,1.31t-38.88,0.31H420Z"] },
    { key: 'code', label: 'Code', androidIconId: 12, paths: ["M178.77,480.62L341.08,642.92q8.31,8.31 8.5,20.88t-8.5,21.27T320,693.77t-21.08-8.69L119.15,505.31q-5.62-5.62-7.92-11.85T108.92,480t2.31-13.46t7.92-11.85L298.92,274.92q8.92-8.92 21.19-9.12t21.58,9.12T351,296.31t-9.31,21.38L178.77,480.62Zm602.46-1.23L618.92,317.08q-8.31-8.31-8.5-20.88t8.5-21.27T640,266.23t21.08,8.69L840.85,454.69q5.62,5.62 7.92,11.85T851.08,480t-2.31,13.46t-7.92,11.85L661.08,685.08q-8.92,8.92-20.88,8.81t-21.27-9.42t-9.31-21.38t9.31-21.38L781.23,479.38Z"] },
    { key: 'extension', label: 'Plugin / Module', androidIconId: 12, paths: ["M208.85 762.31h504.61q3.85 0 6.35-2.69 2.5-2.7 2.5-6.54V601q0-11 5.88-20.23 5.89-9.23 16.5-13.08l14.54-6.77q18.31-6.84 29.54-23.53Q800 520.69 800 498.85q0-21.62-11.23-38.43t-29.54-24.04l-13.92-6.15q-10.62-3.85-16.81-12.77-6.19-8.92-6.19-20.54v-152.3q0-4.24-2.5-6.74t-6.35-2.5H565.69q-13.46 0-23.23-8.34-9.77-8.35-11.77-21.81l-3.07-20.92q-3.77-25.85-22.39-43.92-18.61-18.08-44.08-18.08-26.07 0-44.69 18.08-18.61 18.07-22.38 43.92L391 205.23q-2 13.46-11.77 21.81-9.77 8.34-23.23 8.34H208.46q-3.46 0-5.96 2.5t-2.5 6.74V336q51.77 17.15 84.15 62.04 32.39 44.88 32.39 100.81 0 57.3-32.19 102.19-32.2 44.88-84.35 61.27v90.77q0 3.84 2.5 6.54 2.5 2.69 6.35 2.69Zm0 60q-29 0-48.93-20.12Q140 782.08 140 753.08v-116.93q0-9.84 6.66-17 6.65-7.15 16.5-9.15 39.76-8.38 66.57-38.62 26.81-30.23 26.81-72.53 0-39.77-26.81-70.08-26.81-30.31-66.57-40.46-9.85-2.62-16.5-9.96Q140 371 140 361.15v-116.53q0-28.77 20.04-49t48.42-20.23h126.23q6.62-47.93 42.16-80.5 35.54-32.58 84.3-32.58 48.16 0 83.7 32.58 35.53 32.57 42.76 80.5h125.85q28.39 0 48.62 20.23 20.23 20.23 20.23 49v136.69q34.84 14.15 56.27 46.23Q860 459.62 860 498.85q0 39.07-21.42 70.96-21.43 31.88-56.27 46.57v136.7q0 29-20.23 49.11-20.23 20.12-48.62 20.12H208.85ZM500 498.85Z"] },
    { key: 'deployed_code', label: 'Package / Container', androidIconId: 12, paths: ["M450 782.77v-285.54L200 352.46v278.62q0 3.07 1.54 5.77 1.54 2.69 4.61 4.61L450 782.77Zm60 0 243.85-141.31q3.07-1.92 4.61-4.61 1.54-2.7 1.54-5.77v-278.62L510 497.23v285.54Zm-30-337.23 247-142.77-240.85-139.31q-3.07-1.92-6.15-1.92-3.08 0-6.15 1.92L233 302.77l247 142.77ZM176.16 694.15q-17.08-9.84-26.62-26.3-9.54-16.47-9.54-36.16v-303.38q0-19.69 9.54-36.16 9.54-16.46 26.62-26.3l267.69-154.08q17.07-9.85 36.15-9.85t36.15 9.85l267.69 154.08q17.08 9.84 26.62 26.3 9.54 16.47 9.54 36.16v303.38q0 19.69-9.54 36.16-9.54 16.46-26.62 26.3L516.15 848.23q-17.07 9.85-36.15 9.85t-36.15-9.85L176.16 694.15ZM480 480Z"] },
    { key: 'bug', label: 'Debug', androidIconId: 12, paths: ["M480,820q-59.61,0-110.11-29.31T289.69,710H210q-12.75,0-21.37-8.63T180,679.99t8.62-21.37T210,650h57.08q-6.08-24.62-6.58-49.74T260,550H210q-12.75,0-21.37-8.63T180,519.99t8.62-21.37T210,490h50q0-25.39 0.12-50.58T267.08,390H210q-12.75,0-21.37-8.63T180,359.99t8.62-21.37T210,330h79.69q14.38-24.54 34-44.73t44.92-34.04l-47.77-48.39q-8.31-8.12-8.31-20.29t8.99-21.16q8.24-8.24 20.62-8.24t20.69,8.31L427.39,226q25.69-7.85 52-7.85t52,7.85l66.54-65.15q8.12-8.31 20.29-8.31t21.16,8.99q8.24,8.24 8.24,20.62t-8.31,20.69l-48.39,48.39q25.31,13.85 45.15,33.73T670.31,330H750q12.75,0 21.37,8.63T780,360.01t-8.62,21.37T750,390H692.92q6.85,24.23 6.96,49.49T700,490h50q12.75,0 21.37,8.63T780,520.01t-8.62,21.37T750,550H700q0,25-0.5,50.19T692.92,650H750q12.75,0 21.37,8.63T780,680.01t-8.62,21.37T750,710H670.31q-29.69,51.38-80.19,80.69T480,820Zm0-60q66,0 113-47t47-113V440q0-66-47-113T480,280T367,327T320,440V600q0,66 47,113t113,47ZM436.15,630h87.69q12.75,0 21.37-8.63t8.62-21.38t-8.62-21.37T523.85,570H436.15q-12.75,0-21.37,8.63t-8.62,21.38t8.62,21.37T436.15,630Zm0-160h87.69q12.75,0 21.37-8.63t8.62-21.38t-8.62-21.37T523.85,410H436.15q-12.75,0-21.37,8.63t-8.62,21.38t8.62,21.37T436.15,470Z"] },
    { key: 'wrench', label: 'Tools', androidIconId: 12, paths: ["M788.08,789.08q-31.54,31.54-75.65,31.54t-75.65-31.54L459.92,612.23q-12.46,4.54-32.58,8.96t-45.04,4.42q-101.31,0-171.81-70.81T140,383.31q0-26.69 4.81-50.96t15.04-46.73q6.69-15 22.19-17.54t26.65,8.62L343.62,410.23q6.15,5.54 14.15,5.54t13.54-5.54l37.92-37.92q5.54-5.54 5.54-13.54t-5.54-14.15L275.69,209.69q-11.15-11.15-8.62-26.65t17.54-22.19q22.46-10.23 46.73-15.04T382.31,141q100.69,0 171.5,70.5t70.81,171.81q0,24.92-4.42,45.35t-8.96,32.27L788.08,637.77q31.54,31.54 31.54,75.65t-31.54,75.65Zm-42.15-42.15q13.92-13.92 13.92-33.5t-13.92-33.5L555.31,489.31q-6.69-6.69-8.62-15.61t1.92-17.23q8-17.38 12-35.88t4-37.27q0-76.15-53.08-129.23T382.31,201q-7.23,0-13.96,0.58t-13.96,2.5L455.77,305.23q21.08,20.69 21.08,50.92t-21.08,51.31l-49.31,49.31q-21.08,21.08-51.31,21.08t-50.92-21.08L203.08,355.38q-1.92,7.23-2.5,13.96T200,383.31q0,76.15 53.08,129.23t129.23,53.08q18.77,0 37.27-4t35.88-12q8.31-3.85 17.23-1.92t15.61,8.62L678.92,746.92q13.92,13.92 33.5,13.92t33.5-13.92Z"] },
    { key: 'server', label: 'VPS / Server', androidIconId: 12, paths: ["M300.05 262.31q-20.82 0-35.43 14.57Q250 291.45 250 312.26q0 20.82 14.57 35.43 14.57 14.62 35.38 14.62 20.82 0 35.43-14.57Q350 333.17 350 312.35q0-20.81-14.57-35.43-14.57-14.61-35.38-14.61Zm0 375.38q-20.82 0-35.43 14.57Q250 666.83 250 687.65q0 20.81 14.57 35.43 14.57 14.61 35.38 14.61 20.82 0 35.43-14.57Q350 708.55 350 687.74q0-20.82-14.57-35.43-14.57-14.62-35.38-14.62ZM175.39 152.31h609.22q15.04 0 25.22 10.15Q820 172.6 820 187.6v247.01q0 16.24-10.17 26.97-10.18 10.73-25.22 10.73H175.39q-15.04 0-25.22-10.73Q140 450.85 140 434.61V187.6q0-15 10.17-25.14 10.18-10.15 25.22-10.15Zm24.61 60v200h560v-200H200Zm-24.61 315.38h608.45q15.85 0 26 10.62Q820 548.92 820 564.62v244.61q0 17-10.16 27.73-10.15 10.73-26 10.73H176.16q-15.85 0-26-10.73Q140 826.23 140 809.23v-244.61q0-15.7 9.77-26.31 9.77-10.62 25.62-10.62Zm24.61 60v200h560v-200H200Zm0-375.38v200-200Zm0 375.38v200-200Z"] },
    { key: 'database', label: 'Database', androidIconId: 12, paths: ["M480 820q-145.61 0-242.81-41.12Q140 737.77 140 676.15V280q0-57.92 99.54-98.96Q339.08 140 480 140q140.92 0 240.46 41.04Q820 222.08 820 280v396.15q0 61.62-97.19 102.73Q625.61 820 480 820Zm0-461.69q87.46 0 176.12-24.73 88.65-24.73 102.73-53.35-13.7-29.38-101.66-54.81Q569.23 200 480 200q-89.08 0-176.58 24.73-87.5 24.73-103.04 53.96 15.16 30 102.27 54.81 87.12 24.81 177.35 24.81Zm0 200.15q41.62 0 81-4t75.27-11.69q35.88-7.69 67.19-19.08 31.31-11.38 56.54-25.77V356q-25.23 14.38-56.54 25.77-31.31 11.38-67.19 19.07-35.89 7.7-75.27 11.7-39.38 4-81 4-42.38 0-82.58-4.2-40.19-4.19-75.88-11.88t-66.5-18.88Q224.23 370.38 200 356v141.92q24.23 14.39 55.04 25.58 30.81 11.19 66.5 18.88 35.69 7.7 75.88 11.89 40.2 4.19 82.58 4.19ZM480 760q48.69 0 95.62-6.42 46.92-6.43 85.38-17.54 38.46-11.12 64.88-25.81 26.43-14.69 34.12-30.85v-121.46q-25.23 14.39-56.54 25.77-31.31 11.39-67.19 19.08-35.89 7.69-75.27 11.69-39.38 4-81 4-42.38 0-82.58-4.19-40.19-4.19-75.88-11.89-35.69-7.69-66.5-18.88-30.81-11.19-55.04-25.58V680q7.69 16.54 33.81 30.73 26.11 14.19 64.57 25.31 38.47 11.11 85.7 17.54Q431.31 760 480 760Z"] },
    { key: 'host', label: 'Remote Host', androidIconId: 12, paths: ["M700,742.77V816q0,12.77-8.62,21.38T670,846t-21.38-8.62T640,816V688.46q0-20.38 14.04-34.42T688.46,640H816q12.77,0 21.38,8.62T846,670t-8.62,21.38T816,700H741.77L849.08,807.31q8.31,8.31 8.31,20.58t-8.31,21.19q-8.92,9.31-21.38,9.12t-21.38-9.12L700,742.77ZM480,860q-78.77,0-148.11-29.96T211.23,748.77T129.96,628.11T100,480t29.96-148.11t81.27-120.65t120.65-81.27T480,100t148.11,29.96t120.65,81.27t81.27,120.65T860,480q0,10.38-0.5,22.38t-1.88,22.38q-1.62,12.77-10.73,20.15t-22.5,7.38q-11.77,0-20.08-10.15t-6.69-22.31q2-10.38 2.19-19.92T800,480q0-21.92-2.88-43.65t-9.04-43.27H639.38q3.77,21.54 5.46,43.27T646.54,480q0,10.38-0.19,22.08t-1.19,22.08q-1.62,12.77-10.54,20.46t-21.69,7.69q-11.77,0-20.58-9.54t-7.19-21.69q1-10.38 1.19-20.54T586.54,480q0-21.92-1.69-43.65t-5.46-43.27H380.61q-3.77,21.54-5.46,43.27T373.46,480t1.69,43.65t5.46,43.27H497.69q12.77,0 21.38,8.62t8.62,21.38t-8.62,21.38t-21.38,8.62H394.38q13.15,47.23 34.27,90.58T480,799.15q10.77,0 21.54,0.12T522.69,798q12.38-1.62 20.69,6.38t8.31,20.38q0,13.38-6.88,22.31t-19.65,10.54q-10.38,1.38-22.38,1.88T480,860ZM171.92,566.92H320.62q-3.77-21.54-5.46-43.27T313.46,480t1.69-43.65t5.46-43.27H171.92q-6.15,21.54-9.04,43.27T160,480t2.88,43.65t9.04,43.27Zm230.62,222q-24.15-37.46-41.5-78.15t-28.27-83.85H197.08Q228.38,688.69 282,731.15t120.54,57.77ZM197.08,333.08H332.77q10.15-43.54 27.31-84.23t42.46-77.77Q335.23,186 281.81,228.46T197.08,333.08Zm197.31,0H565.62q-12.77-47.23-34.46-90.19T480,160.85q-29.85,38.31-51.35,81.65t-34.27,90.58Zm232.85,0H762.92q-31.31-62.15-84.73-104.81T557.46,171.08q24.15,37.46 40.92,78.35t28.85,83.65Z"] },
    { key: 'lan', label: 'LAN / Tailscale', androidIconId: 12, paths: ["M130 809.23v-138.46q0-25.31 17.73-43.04T190.77 610H250v-87.69q0-29.92 21.19-51.12Q292.39 450 322.31 450H450v-100h-59.23q-25.31 0-43.04-17.73T330 289.23v-138.46q0-25.31 17.73-43.04T390.77 90h178.46q25.31 0 43.04 17.73T630 150.77v138.46q0 25.31-17.73 43.04T569.23 350H510v100h127.69q29.92 0 51.12 21.19Q710 492.39 710 522.31V610h59.23q25.31 0 43.04 17.73T830 670.77v138.46q0 25.31-17.73 43.04T769.23 870H590.77q-25.31 0-43.04-17.73T530 809.23v-138.46q0-25.31 17.73-43.04T590.77 610H650v-87.69q0-5.39-3.46-8.85t-8.85-3.46H322.31q-5.39 0-8.85 3.46t-3.46 8.85V610h59.23q25.31 0 43.04 17.73T430 670.77v138.46q0 25.31-17.73 43.04T369.23 870H190.77q-25.31 0-43.04-17.73T130 809.23ZM390 290h180v-140H390v140ZM190 810h180v-140H190v140Zm400 0h180v-140H590v140ZM480 290ZM370 670Zm220 0Z"] },
    { key: 'router', label: 'Router / Network', androidIconId: 12, paths: ["M212.31 820Q182 820 161 799q-21-21-21-51.31v-135.38Q140 582 161 561q21-21 51.31-21H610v-130q0-12.77 8.62-21.38Q627.23 380 640 380t21.38 8.62Q670 397.23 670 410v130h77.69Q778 540 799 561q21 21 21 51.31v135.38Q820 778 799 799q-21 21-51.31 21H212.31Zm0-60h535.38q5.39 0 8.85-3.46t3.46-8.85v-135.38q0-5.39-3.46-8.85t-8.85-3.46H212.31q-5.39 0-8.85 3.46t-3.46 8.85v135.38q0 5.39 3.46 8.85t8.85 3.46Zm92.92-54.77q10.15-10.15 10.15-25.23t-10.15-25.23q-10.15-10.15-25.23-10.15t-25.23 10.15q-10.15 10.15-10.15 25.23t10.15 25.23q10.15 10.15 25.23 10.15t25.23-10.15Zm140 0q10.15-10.15 10.15-25.23t-10.15-25.23q-10.15-10.15-25.23-10.15t-25.23 10.15q-10.15 10.15-10.15 25.23t10.15 25.23q10.15 10.15 25.23 10.15t25.23-10.15Zm140 0q10.15-10.15 10.15-25.23t-10.15-25.23q-10.15-10.15-25.23-10.15t-25.23 10.15q-10.15 10.15-10.15 25.23t10.15 25.23q10.15 10.15 25.23 10.15t25.23-10.15ZM640 300q-15.62 0-28.46 3.92-12.85 3.93-24.54 11.77-11.77 5.85-24.04 5.43-12.27-0.43-21.58-9.73-9.3-9.31-8.8-21.89t11.04-19.04q21.76-15.3 45.88-22.88Q613.62 240 640 240q27 0 50.81 7.58 23.81 7.58 45.57 22.88 10.54 6.46 11.04 19.04 0.5 12.58-8.8 21.89-9.31 9.3-21.89 9.73-12.58 0.42-24.34-5.43-11.08-7.84-24.24-11.77Q655 300 640 300Zm-84.5-125.42q-38.96 14.57-69.73 39.27-10.54 7.69-22.81 7.27-12.27-0.43-20.96-9.12-9.31-9.31-8.92-21.27 0.38-11.96 10.3-20.04 40.62-33.15 90.43-51.92Q583.62 100 640 100q56.38 0 106.19 18.77 49.81 18.77 90.43 51.92 9.92 8.08 10.3 20.04 0.39 11.96-8.92 21.27-8.69 8.69-20.96 9.12-12.27 0.42-22.81-7.27-30.77-24.7-69.73-39.27Q685.54 160 640 160t-84.5 14.58ZM200 760v-160 160Z"] },
    { key: 'vpn_key', label: 'SSH / API Key', androidIconId: 1, paths: ["M280 700q-91.67 0-155.83-64.14Q60 571.72 60 480.09q0-91.63 64.17-155.86Q188.33 260 280 260q62.15 0 115.23 33 53.08 33 80.46 87h352q29.83 0 51.07 21.24Q900 422.48 900 452.31v55.38q0 29.83-21.24 51.07Q857.52 580 827.69 580H820v47.69q0 29.83-21.24 51.07Q777.52 700 747.69 700h-55.38q-29.83 0-51.07-21.24Q620 657.52 620 627.69V580H475.69q-27.38 54-80.46 87T280 700Zm0-60q66 0 106-40.5t48-79.5h246v107.69q0 5.39 3.46 8.85t8.85 3.46h55.38q5.39 0 8.85-3.46t3.46-8.85V520h67.69q5.39 0 8.85-3.46t3.46-8.85v-55.38q0-5.39-3.46-8.85t-8.85-3.46H434q-8-39-48-79.5T280 320q-66 0-113 47t-47 113q0 66 47 113t113 47Zm0-95.39q26.65 0 45.63-18.98 18.98-18.98 18.98-45.63 0-26.65-18.98-45.63-18.98-18.98-45.63-18.98-26.65 0-45.63 18.98-18.98 18.98-18.98 45.63 0 26.65 18.98 45.63 18.98 18.98 45.63 18.98Zm0-64.61Z"] },
    { key: 'shield', label: 'Security', androidIconId: 1, paths: ["M501.38,656q8.62-8.62 8.62-21.38V461.54q0-12.77-8.62-21.38T480,431.54t-21.38,8.62T450,461.54V634.61q0,12.77 8.62,21.38T480,664.61T501.38,656Zm1.54-305.38q9.38-9.38 9.38-22.92t-9.38-22.92T480,295.39t-22.92,9.38t-9.38,22.92t9.38,22.92T480,360t22.92-9.38ZM467.77,853.84q-6-1-11.62-3q-126.54-45-201.35-159.58T180,444V263.85q0-22.69 13.15-40.96T227,196.39l227.69-85q12.85-4.62 25.31-4.62t25.31,4.62l227.69,85q20.69,8.23 33.85,26.5T780,263.85V444q0,132.69-74.81,247.27T503.85,850.84q-5.62,2-11.62,3t-12.23,1t-12.23-1ZM480,796q104-33 172-132t68-220V263.46q0-3.85-2.12-6.92t-5.96-4.62l-227.69-85q-1.92-0.77-4.23-0.77t-4.23,0.77l-227.69,85q-3.85,1.54-5.96,4.62T240,263.46V444q0,121 68,220T480,796Z"] },
    { key: 'gateway', label: 'API Gateway', androidIconId: 14, paths: ["M210 510q-12.75 0-21.37-8.63-8.63-8.63-8.63-21.38 0-12.76 8.63-21.37Q197.25 450 210 450h252.85q2.3 0 4.42-0.77t4.04-2.69L677.85 240H590q-12.75 0-21.38-8.63-8.62-8.63-8.62-21.38 0-12.76 8.62-21.37Q577.25 180 590 180h153.84q15.37 0 25.76 10.4 10.4 10.39 10.4 25.76V370q0 12.75-8.63 21.38-8.63 8.62-21.38 8.62-12.76 0-21.37-8.62Q720 382.75 720 370v-87.85L513.23 488.92q-9.85 9.85-23.11 15.46-13.26 5.62-27.89 5.62H210Zm380 270q-12.75 0-21.38-8.63-8.62-8.63-8.62-21.38 0-12.76 8.62-21.37Q577.25 720 590 720h87.85L558.46 601.23q-8.92-8.92-9.11-21.19-0.2-12.27 9.11-21.58 9.31-9.31 21.69-9.31 12.39 0 21.69 9.31L720 677.85V590q0-12.75 8.63-21.38 8.63-8.62 21.38-8.62 12.76 0 21.37 8.62Q780 577.25 780 590v153.84q0 15.37-10.4 25.76-10.39 10.4-25.76 10.4H590Z"] },
    { key: 'proxy', label: 'Reverse Proxy', androidIconId: 14, paths: ["M214.92 623.46l92.31 92.31q8.31 8.31 8.5 20.58 0.19 12.26-8.5 21.57-9.31 9.31-21.38 9.31-12.08 0-21.39-9.31L125.31 618.77q-5.62-5.62-7.92-11.85-2.31-6.23-2.31-13.46t2.31-13.46q2.3-6.23 7.92-11.85l139.77-139.77q8.92-8.92 20.88-8.8 11.96 0.11 21.27 9.42 8.69 9.31 9 21.08 0.31 11.77-9 21.07l-92.31 92.31h261.23q12.77 0 21.39 8.62 8.61 8.61 8.61 21.38t-8.61 21.39q-8.62 8.61-21.39 8.61H214.92Zm530.16-227.31H483.85q-12.77 0-21.39-8.61-8.61-8.62-8.61-21.39 0-12.76 8.61-21.38 8.62-8.61 21.39-8.61h261.23l-92.31-92.31q-8.31-8.31-8.5-20.58-0.19-12.27 8.5-21.58 9.31-9.3 21.38-9.3 12.08 0 21.39 9.3l139.15 139.16q5.62 5.61 7.92 11.84 2.31 6.23 2.31 13.46 0 7.24-2.31 13.47-2.3 6.23-7.92 11.84L694.92 531.23q-8.92 8.92-20.88 8.81-11.96-0.12-21.27-9.42-8.69-9.31-9-21.08-0.31-11.77 9-21.08l92.31-92.31Z"] },
    { key: 'webhook', label: 'Webhook / NewAPI', androidIconId: 14, paths: ["M280 830q-78.77 0-134.38-55.62Q90 718.77 90 640q0-52.92 25.65-96.11 25.66-43.2 68.35-68.04 16-9.31 31-0.27 15 9.04 15 26.42 0 7.92-3.54 14.81-3.54 6.88-9.61 10.11-29.54 16.54-48.2 46.66Q150 603.69 150 640q0 53.85 38.08 91.92Q226.15 770 280 770q53.08 0 90.77-36.73T410 643.85q0.39-14.7 8.73-24.27 8.35-9.58 22.66-9.58h193.99q6.85-10.92 18.54-17.77 11.7-6.84 26.08-6.84 22.69 0 38.65 15.96 15.96 15.96 15.96 38.65 0 22.69-15.96 38.65-15.96 15.96-38.65 15.96-14.77 0-26.27-6.65T635.38 670H467.54q-11.69 71.31-65.04 115.65Q349.15 830 280 830Zm0-135.39q-22.69 0-38.65-15.96-15.96-15.96-15.96-38.65 0-21.23 14.57-36.85 14.58-15.61 36.89-16.76l98.23-163.31q-31.31-26.62-48.19-63.73Q310 322.23 310 280q0-78.77 55.62-134.38Q421.23 90 500 90q69.62 0 121.58 44.04 51.96 44.04 64.34 109.81 3.46 14-5.65 25.07Q671.15 280 656.54 280q-9.92 0-18.54-7.38-8.61-7.39-11.46-17.93-8.69-44.92-43.73-74.81Q547.77 150 500 150q-53.85 0-91.92 38.08Q370 226.15 370 280q0 34.15 16.11 62.62 16.12 28.46 43.27 46.77 11.7 7.23 14.81 18.46 3.12 11.23-3.11 21.69L328.54 617.38q3.15 5.39 4.61 10.93 1.46 5.54 1.46 11.69 0 22.69-15.96 38.65-15.96 15.96-38.65 15.96ZM680 830q-27.15 0-52.04-7.27-24.88-7.27-46.65-20.58-20.08-11.92-16.12-34.34 3.96-22.42 29.73-22.42 4.62 0 9.66 2 5.03 2 9.27 4.61 14.53 8.92 31.3 13.46Q661.92 770 680 770q53.85 0 91.92-38.08Q810 693.85 810 640t-38.08-91.92Q733.85 510 680 510q-10 0-19 1.5t-18 4.11q-13.69 4.24-26.15-0.07-12.46-4.31-18.7-14.16L497.46 333.61q-21-0.53-36.54-15.57Q445.39 303 445.39 280q0-22.69 15.96-38.65 15.96-15.96 38.65-15.96 22.69 0 38.65 15.96 15.96 15.96 15.96 38.65 0 6.15-1.15 11.38-1.15 5.24-4.31 10.24L640 454.15q9.15-2 19.12-3.07Q669.08 450 680 450q78.77 0 134.38 55.62Q870 561.23 870 640t-55.62 134.38Q758.77 830 680 830Z"] },
    { key: 'api', label: 'API Hub', androidIconId: 14, paths: ["M480 560l-80-80 80-80 80 80-80 80Zm-85-228.08-83.84-83.84 117.61-117.62q10.85-10.84 24.31-16.07 13.46-5.23 26.92-5.23t26.92 5.23q13.46 5.23 24.31 16.07l117.61 117.62L565 331.92l-85-85-85 85ZM248.08 648.84 130.46 531.23q-10.84-10.85-16.07-24.31-5.23-13.46-5.23-26.92t5.23-26.92q5.23-13.46 16.07-24.31l117.62-117.61L331.92 395l-85 85 85 85-83.84 83.84Zm463.84 0L628.08 565l85-85-85-85 83.84-83.84 117.62 117.61q10.84 10.85 16.07 24.31 5.23 13.46 5.23 26.92t-5.23 26.92q-5.23 13.46-16.07 24.31L711.92 648.84Zm-283.15 180.7L311.16 711.92 395 628.08l85 85 85-85 83.84 83.84-117.61 117.62q-10.85 10.84-24.31 16.07-13.46 5.23-26.92 5.23t-26.92-5.23q-13.46-5.23-24.31-16.07Z"] },
    { key: 'serverless', label: 'Serverless / Edge', androidIconId: 14, paths: ["M337.69 896.92q-7.21 0-11.18-5.88-3.97-5.89-1.74-12.58L351 803.84h-56.96q-4.59 0-7.43-3.64t-0.84-8.2l35.31-99.31q2.71-8.13 9.49-13.1 6.78-4.98 15.82-4.98h38.23q9.89 0 15.29 8.04 5.4 8.04 1.17 17.27l-28.69 67h57.79q5.59 0 8.2 4.93 2.62 4.92-1.14 9.63L351.77 891.84q-2.27 2.91-5.29 3.99-3.02 1.09-8.79 1.09ZM587.04 860q-7.35 0-11.31-5.89-3.96-5.88-1.73-12.57l19.38-56.16h-59.27q-4.64 0-7.49-3.64-2.85-3.65-0.85-8.2l28.54-80.73q2.77-8.35 9.57-13.27 6.81-4.93 15.89-4.93h37.61q9.77 0 15.54 8.04t1.54 17.27l-21.08 48.54h56.44q5.55 0 7.87 4.92 2.31 4.93-1.45 9.66L601 854.92q-0.74 0.73-13.96 5.08ZM300 630q-87.15 0-148.58-61.42Q90 507.15 90 420q0-80.31 53.65-139.61 53.66-59.31 133.5-69.16 30.89-56.64 84.44-88.93Q415.15 90 479.85 90q88.23 0 152.42 57.31 64.19 57.31 76.27 142.92 71.31 5.23 116.38 54.12Q870 393.23 870 460.12q0 70.65-49.58 120.26Q770.83 630 700 630H300Zm0-60h400q45.85 0 77.92-32.08Q810 505.85 810 460t-32.08-77.92Q745.85 350 700 350h-50v-30q0-70.13-49.95-120.06Q550.09 150 479.94 150q-51.02 0-92.97 27.67-41.96 27.66-63.2 74.48L316.41 270H298q-61.13 2.14-104.57 45.54Q150 358.93 150 420q0 62.14 43.93 106.07Q237.86 570 300 570Zm180-210Z"] },
    { key: 'cloud', label: 'Cloud / R2', androidIconId: 1, paths: ["M260,800q-91,0-155.5-63T40,583q0-78 47-139t123-78q25-92 100-149t170-57q117,0 198.5,81.5T760,440q69,8 114.5,59.5T920,620q0,75-52.5,127.5T740,800H260Zm0-80H740q42,0 71-29t29-71t-29-71t-71-29H680V440q0-83-58.5-141.5T480,240T338.5,298.5T280,440H260q-58,0-99,41t-41,99t41,99t99,41ZM480,480Z"] },
    { key: 'deploy', label: 'Deploy / Vercel', androidIconId: 7, paths: ["M292.08 474q16.31-32.61 34.77-62.85 18.46-30.23 40.69-59.69l-58.69-11.77q-3.08-0.77-5.96 0.19-2.89 0.97-5.2 3.27l-90.54 90.54q-1.15 1.16-0.77 2.7 0.39 1.53 1.93 2.3L292.08 474Zm470.07-286.92q-81.15 4.31-156.04 40.81-74.88 36.5-138.34 99.96Q424.61 371 391.61 419q-33 48-51.69 92.69l113.62 113Q498.23 606 546.42 573t91.35-76.15q63.46-63.46 99.96-137.85 36.5-74.38 40.81-155.54 0-3.23-0.93-6.27-0.92-3.04-3.53-5.65-2.62-2.62-5.66-3.54-3.04-0.92-6.27-0.92ZM524.92 370.39q0-29.08 20.31-49.39 20.31-20.31 49.69-20.31 29.39 0 49.69 20.31 20.31 20.31 20.31 49.39 0 29.07-20.31 49.38-20.3 20.31-49.69 20.31-29.38 0-49.69-20.31t-20.31-49.38Zm-33.69 302.53 35.31 84.39q0.77 1.54 2.3 1.73 1.54 0.19 2.7-0.96l90.54-90.16q2.3-2.31 3.27-5.19 0.96-2.89 0.19-5.96l-11.77-58.69q-29.46 22.23-59.69 40.38-30.24 18.15-62.85 34.46Zm344.46-504.76q3.77 105-36.96 199.49-40.73 94.5-125.35 179.12-1.92 1.92-3.65 3.46t-3.65 3.46l18.46 90.92q3.61 18.08-1.81 35.16-5.42 17.07-18.27 29.92L545.77 828.38q-13.46 13.46-32.54 10.16-19.08-3.31-26.31-21.39l-54.46-128-156.38-156.77-128-54.46q-18.08-7.23-21.5-26.3-3.42-19.08 10.04-32.54l118.69-118.69q12.85-12.85 30.23-18.08 17.38-5.23 35.46-1.62l90.92 18.47q1.93-1.93 3.27-3.47 1.35-1.53 3.27-3.46 84.62-84.61 179.12-125.54 94.5-40.92 199.5-37.15 7.23 0.62 14.26 3.54 7.04 2.92 12.66 8.54 5.61 5.61 8.34 12.46 2.73 6.84 3.35 14.08ZM180.85 642.85q29.23-29.23 71.27-29.35 42.03-0.11 71.26 29.12 29.23 29.23 28.93 71.26-0.31 42.04-29.54 71.27-40.69 40.69-96 49.5-55.31 8.81-111.31 15.5 6.7-56.38 15.7-111.5 9-55.11 49.69-95.8Zm42.77 42.53q-17.39 17.39-24.08 41.39-6.69 24-10.31 49.38 25.39-3.61 49.39-10.19T280 742q12-12 12.62-28.81 0.61-16.81-11.39-28.81t-28.81-11.5q-16.8 0.5-28.8 12.5Z"] },
    { key: 'cloud_sync', label: 'Cloud Sync', androidIconId: 1, paths: ["M230 481.54q0 57.46 23.61 105.85 23.62 48.38 74.85 93.69v-79.54q0-12.77 8.62-21.39 8.61-8.61 21.38-8.61t21.39 8.61q8.61 8.62 8.61 21.39v149.23q0 15.46-10.35 25.81-10.34 10.34-25.8 10.34H203.08q-12.77 0-21.39-8.61-8.61-8.62-8.61-21.39 0-12.77 8.61-21.38 8.62-8.62 21.39-8.62h86.31Q228 673.69 199 612.46t-29-130.92q0-91.54 47.77-165.81t124.08-113.11q10.92-6.08 22.65-1.08 11.73 5 15.58 17.15 3.84 12.16-1.31 23.5-5.16 11.35-15.69 17.42-59.85 31.77-96.47 90.93-36.61 59.15-36.61 131ZM600 790q-45.38 0-77.69-32.31Q490 725.38 490 680q0-44.15 30.12-75.77 30.11-31.61 76.57-33.61 15.85-35.62 48.19-58.12Q677.23 490 720 490q51.08 0 88.42 33.54 37.35 33.54 44.19 86.46h6.16q37.77 0 64.5 25.92Q950 661.85 950 699q0 37.77-26.12 64.38Q897.77 790 860 790H600Zm31.54-510.69v79.15q0 12.77-8.62 21.39-8.61 8.61-21.38 8.61t-21.39-8.61q-8.61-8.62-8.61-21.39v-149.23q0-15.46 10.35-25.81 10.34-10.34 25.8-10.34h149.23q12.77 0 21.39 8.61 8.61 8.62 8.61 21.39 0 12.77-8.61 21.38-8.62 8.62-21.39 8.62h-86.31q44.54 39 69.81 78.81 25.27 39.8 37.5 83.03 3.85 11.77-3.04 21.7-6.88 9.92-19.26 12.53-12.39 2.62-22.43-4.57-10.04-7.2-14.5-18.96-10.38-34-30.46-63.62-20.08-29.62-56.69-62.69ZM600 730h260q12.23 0 21.12-8.88Q890 712.23 890 700t-8.88-21.12Q872.23 670 860 670h-60v-40q0-33.23-23.38-56.62Q753.23 550 720 550t-56.04 21.65q-22.81 21.66-23.58 52.2v6.15H600q-20.85 0-35.42 14.58Q550 659.15 550 680t14.58 35.42Q579.15 730 600 730Zm120-90Z"] },
    { key: 'bolt', label: 'Fast / Bolt', androidIconId: 14, paths: ["M422,728L629,480H469l29-227L313,520H452L422,728ZM406.15,560H286.77q-16.31,0-23.58-14.19t2.12-27.27L490.46,192.38q6.15-8.62 15.23-11.42t19.15,0.88T539.46,194t3.31,18.54L514.62,440H658.08q16.77,0 23.81,15.31t-3.81,28.38L427.54,783.85q-6.38,7.62-15.46,9.69t-17.92-1.85t-13.5-11.88t-3.42-18.04L406.15,560ZM471,490Z"] },
    { key: 'sparkle', label: 'Gemini', androidIconId: 19, paths: ["M469.77,856.19q-4.62-3.81-6.62-9.81q-16.62-63.54-48.88-119.65T335.69,624.31T233.27,545.73T113.23,496.85q-5.62-2-9.42-6.62T100,480t3.81-10.23t9.42-6.62q63.92-16.62 120.04-48.88t102.42-78.58t78.58-102.42t48.88-120.04q2-5.62 6.42-9.42T480,100t10.12,3.81t6.12,9.42q17.23,63.92 49.5,120.04t78.58,102.42t102.42,78.58t120.04,48.88q5.62,2 9.42,6.62T860,480t-3.81,10.23t-9.42,6.62q-63.92,16.62-120.04,48.88T624.31,624.31T545.73,726.73T496.85,846.38q-2,6-6.62,9.81T480,860t-10.23-3.81ZM480,725.08q20-40.46 45.73-76.96t55.81-66.58q28.69-28.69 65.81-55.12T726.31,480q-41.85-19-78.96-45.92t-65.81-55.62q-30.08-30.08-55.81-67T480,233.69q-20,41.85-45.73,78.27t-55.81,66.5q-28.69,28.69-65.81,55.12T233.69,480q41.85,20 78.96,46.42t65.81,55.12q30.08,30.08 55.81,66.39T480,725.08Z"] },
    { key: 'agent', label: 'AI Agent', androidIconId: 19, paths: ["M619.77,654.62L795.23,224.54q5.77-13.31 3.88-27.12t-11.81-23.73t-23.73-12.62t-27.73,3.08L305.38,341.23q54.31,23.15 100.5,55.5t84.19,70.35q40.31,40.31 73.5,87.69t56.19,99.85Zm-0.38,109.23q-9.31,0-16.92-4.77T591,743.77q-22.62-65.23-57.42-124.46T449.54,510.85T341.5,426.31T216.46,370.38q-10.54-3.85-15.81-11.46T195.39,342q0-8.31 4.46-16.11t14.38-11.65L712.54,108.62q9.85-4.62 20.38-6.23t21-1.62q20.69,0 40.38,7.54t35.15,22.62q15.08,15.08 22.62,33.96t7.54,39.58q0,10.85-2.12,22t-6.73,21.38L647.15,745.38q-3.85,9.92-11.65,14.19t-16.11,4.27ZM148.54,846.61q-8.92,8.92-21.19,8.92t-21.19-8.92t-8.92-21.38t8.92-21.38L313.39,596.62q8.92-8.92 21.38-8.92t21.38,8.92t8.92,21.19T356.15,639L148.54,846.61Zm168.15,29.61q-8.92,8.92-21.08,8.92t-21.08-8.92t-8.92-21.08t8.92-21.08L377.85,730.15q8.92-8.92 21.38-8.92t21.38,8.92t8.92,21.38t-8.92,21.38L316.69,876.23ZM118.31,677.85q-8.92,8.92-21.08,8.92t-21.08-8.92t-8.92-20.88t8.92-20.88L179.85,531.77q8.92-8.92 21.19-8.92t21.19,8.92t8.92,21.38t-8.92,21.38L118.31,677.85Z"] },
    { key: 'robot', label: 'Bot', androidIconId: 19, paths: ["M180,580q-41.92,0-70.96-29.04T80,480t29.04-70.96T180,380V292.31q0-29.83 21.24-51.07T252.31,220H380q0-41.92 29.04-70.96T480,120t70.96,29.04T580,220H707.69q29.83,0 51.07,21.24T780,292.31V380q41.92,0 70.96,29.04T880,480t-29.04,70.96T780,580V747.69q0,29.83-21.24,51.07T707.69,820H252.31q-29.83,0-51.07-21.24T180,747.69V580Zm215.38-84.57Q410,480.86 410,460.05t-14.57-35.43T360.05,410t-35.43,14.57T310,459.95t14.57,35.43T359.95,510t35.43-14.57Zm240,0Q650,480.86 650,460.05t-14.57-35.43T600.05,410t-35.43,14.57T550,459.95t14.57,35.43T599.95,510t35.43-14.57ZM360,670H600q12.75,0 21.37-8.63T630,639.99t-8.62-21.37T600,610H360q-12.75,0-21.37,8.63T330,640.01t8.62,21.37T360,670ZM252.31,760H707.69q5.39,0 8.85-3.46t3.46-8.85V292.31q0-5.39-3.46-8.85T707.69,280H252.31q-5.39,0-8.85,3.46T240,292.31V747.69q0,5.39 3.46,8.85t8.85,3.46ZM480,520Z"] },
    { key: 'memory', label: 'Memory Chip', androidIconId: 14, paths: ["M380 543.84v-127.68q0-15.37 10.4-25.76 10.39-10.4 25.76-10.4h127.68q15.37 0 25.76 10.4 10.4 10.39 10.4 25.76v127.68q0 15.37-10.4 25.76-10.39 10.4-25.76 10.4H416.16q-15.37 0-25.76-10.4-10.4-10.39-10.4-25.76ZM440 520h80v-80h-80v80Zm-70 260.77V740h-77.69Q262 740 241 719q-21-21-21-51.31V590h-40.77q-12.75 0-21.37-8.63-8.63-8.63-8.63-21.38 0-12.76 8.63-21.37 8.62-8.62 21.37-8.62H220v-100h-40.77q-12.75 0-21.37-8.63-8.63-8.63-8.63-21.38 0-12.76 8.63-21.37 8.62-8.62 21.37-8.62H220v-77.69Q220 262 241 241q21-21 51.31-21H370v-40.77q0-12.75 8.63-21.37 8.63-8.63 21.38-8.63 12.76 0 21.37 8.63 8.62 8.62 8.62 21.37V220h100v-40.77q0-12.75 8.63-21.37 8.63-8.63 21.38-8.63 12.76 0 21.37 8.63 8.62 8.62 8.62 21.37V220h77.69Q698 220 719 241q21 21 21 51.31V370h40.77q12.75 0 21.37 8.63 8.63 8.63 8.63 21.38 0 12.76-8.63 21.37-8.62 8.62-21.37 8.62H740v100h40.77q12.75 0 21.37 8.63 8.63 8.63 8.63 21.38 0 12.76-8.63 21.37-8.62 8.62-21.37 8.62H740v77.69Q740 698 719 719q-21 21-51.31 21H590v40.77q0 12.75-8.63 21.37-8.63 8.63-21.38 8.63-12.76 0-21.37-8.63-8.62-8.62-8.62-21.37V740H430v40.77q0 12.75-8.63 21.37-8.63 8.63-21.38 8.63-12.76 0-21.37-8.63-8.62-8.62-8.62-21.37ZM667.69 680q4.62 0 8.46-3.85 3.85-3.84 3.85-8.46v-375.38q0-4.62-3.85-8.46-3.84-3.85-8.46-3.85H292.31q-4.62 0-8.46 3.85-3.85 3.84-3.85 8.46v375.38q0 4.62 3.85 8.46 3.84 3.85 8.46 3.85h375.38ZM480 480Z"] },
    { key: 'brain', label: 'Knowledge / Brain', androidIconId: 14, paths: ["M444.39 548.08l2.84 27q0.62 7.23 5.67 11.84 5.06 4.62 12.41 4.62h29.38q7.35 0 12.41-4.62 5.05-4.61 5.67-11.84l2.84-27q11.85-3 22.2-8.73 10.34-5.74 17.65-14.2l24.23 11.08q6.23 3 12.78 1.21 6.56-1.79 10.3-8.06l14.69-25.3q3.62-6.23 2.24-12.67-1.37-6.43-6.85-11.02l-21.77-15.93q4.3-12.23 4.3-24.46t-4.3-24.46l21.77-15.93q5.48-4.59 6.85-11.02 1.38-6.44-2.24-12.67l-14.69-25.3q-3.74-6.27-10.3-8.06-6.55-1.79-12.78 1.21l-24.23 11.08q-7.31-8.46-17.65-14.2-10.35-5.73-22.2-8.73l-2.84-27q-0.62-7.23-5.67-11.84-5.06-4.62-12.41-4.62h-29.38q-7.35 0-12.41 4.62-5.05 4.61-5.67 11.84l-2.84 27q-11.85 3-22.2 8.73-10.34 5.74-17.65 14.2l-24.23-11.08q-6.23-3-12.78-1.21-6.56 1.79-10.3 8.06l-14.69 25.3q-3.62 6.23-2.24 12.67 1.37 6.43 6.85 11.02l21.77 15.93q-4.3 12.23-4.3 24.46t4.3 24.46l-21.77 15.93q-5.48 4.59-6.85 11.02-1.38 6.44 2.24 12.67l14.69 25.3q3.74 6.27 10.3 8.06 6.55 1.79 12.78-1.21l24.23-11.08q7.31 8.46 17.65 14.2 10.35 5.73 22.2 8.73Zm-12.08-60.41q-19.62-19.64-19.62-47.69 0-28.06 19.64-47.67 19.64-19.62 47.69-19.62 28.06 0 47.67 19.64 19.62 19.64 19.62 47.69 0 28.06-19.64 47.67-19.64 19.62-47.69 19.62-28.06 0-47.67-19.64ZM260 698.77q-57-52-88.5-119.19-31.5-67.2-31.5-139.86 0-141.55 99.17-240.63Q338.33 100 480 100q116.54 0 208.42 69.66 91.89 69.65 119.35 180.73l46.73 184.58q4.5 17.11-6.35 31.07Q837.31 580 819.23 580H740v127.69q0 29.83-21.24 51.07Q697.52 780 667.69 780H580v50q0 12.75-8.63 21.37-8.63 8.63-21.38 8.63-12.76 0-21.37-8.63Q520 842.75 520 830v-73.66q0-15.65 10.39-25.99Q540.79 720 556.15 720h111.54q5.39 0 8.85-3.46t3.46-8.85v-151.54q0-15.36 10.39-25.76Q700.79 520 716.15 520H788l-38-155q-23-91.38-98.38-148.19Q576.23 160 480 160q-116 0-198 81.11t-82 197.27q0 59.91 24.5 113.82t69.5 95.84L320 672v158q0 12.75-8.63 21.37-8.63 8.63-21.38 8.63-12.76 0-21.37-8.63Q260 842.75 260 830v-131.23ZM494 510Z"] },
    { key: 'cpu', label: 'Graph / Nodes', androidIconId: 14, paths: ["M135.04,824.96Q100,789.92 100,740.77t35.04-84.19t84.19-35.04q17.62,0 34.23,5.27t30.46,14.81L450,475.54V334.38q-38.61-9.92-63.92-41.61t-25.31-73.54q0-49.15 35.04-84.19T480,100t84.19,35.04t35.04,84.19q0,41.85-25.12,73.54T510,334.38V475.54L676.69,641.62q13.85-9.54 30.15-14.81t33.92-5.27q49.15,0 84.19,35.04T860,740.77t-35.04,84.19T740.77,860t-84.19-35.04t-35.04-84.19q0-14.92 3.54-29.04t10.38-26.42L480,529.85L324.54,685.31q6.85,12.31 10.38,26.42t3.54,29.04q0,49.15-35.04,84.19T219.23,860t-84.19-35.04Zm647.65-42.27Q800,765.38 800,740.77t-17.31-41.92t-41.92-17.31t-41.92,17.31t-17.31,41.92t17.31,41.92T740.77,800t41.92-17.31ZM521.92,261.15q17.31-17.31 17.31-41.92t-17.31-41.92T480,160t-41.92,17.31t-17.31,41.92t17.31,41.92T480,278.46t41.92-17.31ZM261.15,782.69q17.31-17.31 17.31-41.92t-17.31-41.92t-41.92-17.31t-41.92,17.31T160,740.77t17.31,41.92T219.23,800t41.92-17.31Z"] },
    { key: 'research', label: 'Experiment / Lab', androidIconId: 14, paths: ["M200 820q-38.27 0-54.4-34.15-16.14-34.16 7.79-63.54L380 446.92V200h-47.69q-12.75 0-21.38-8.63-8.62-8.63-8.62-21.38 0-12.76 8.62-21.37 8.63-8.62 21.38-8.62h295.38q12.75 0 21.38 8.63 8.62 8.63 8.62 21.38 0 12.76-8.62 21.37-8.63 8.62-21.38 8.62H580v246.92l226.61 275.39q23.93 29.38 7.79 63.54Q798.27 820 760 820H200Zm80-100h400L544 560H416L280 720Zm-80 40h560L520 468v-268h-80v268L200 760Zm280-280Z"] },
    { key: 'science', label: 'Science / Atom', androidIconId: 14, paths: ["M300.31,820q-75.46,0-117.88-42.42T140,659.69q0-43.69 13.31-89.15T189.62,480q-23-45.08-36.31-90.35T140,300.69q0-75.46 42.42-118.08T300.31,140q43.69,0 89.15,13.31T480,189.62q45.08-23 90.04-36.31T658.69,140q75.46,0 118.08,42.62t42.62,118.08q0,43.69-13.31,88.96T769.77,480q23,45.08 36.31,90.54t13.31,89.15q0,75.46-42.62,117.88T658.69,820q-43.69,0-88.65-13.31T480,770.38q-45.08,23-90.54,36.31T300.31,820Zm6.08-55.08q26.46,0 55.73-7.85t59.35-21.54Q364,697.15 313.42,646.58T224.46,538.54q-13.69,30.08-21.54,59.35t-7.85,55.73q0,51.54 29.88,81.42t81.42,29.88ZM224.46,421.46Q262.85,364 313.42,313.42t108.04-88.96q-30.08-13.69-59.35-21.54t-55.73-7.85q-51.54,0-81.42,30.08t-29.88,81.62q0,26.46 7.85,55.54t21.54,59.15Zm32,58.54q41.23,64.15 100.31,123.23T480,703.54q64.15-41.23 122.92-100.31T702.92,480q-41.23-64.15-100-123.23T480,256.46q-64.15,41.23-123.23,100.31T256.46,480ZM652.61,764.92q51.54,0 81.62-29.88t30.08-81.42q0-26.46-7.85-55.73t-21.54-59.35Q696.54,596 645.96,646.58T537.92,735.54q30.08,13.69 59.15,21.54t55.54,7.85ZM537.92,224.46q57.46,38.38 108.04,88.96t88.96,108.04q13.69-30.08 21.54-59.15t7.85-55.54q0-51.54-30.08-81.62t-81.62-30.08q-26.46,0-55.54,7.85t-59.15,21.54Z"] },
    { key: 'analytics', label: 'Analytics', androidIconId: 14, paths: ["M82.69,527.15q-9.92-6.69-11.85-18.35T75,486.62L192.77,297.54q19.69-31.54 56.15-33.85t60.15,25.62l42.46,49.31q4.23,5 10.58,4.42t9.42-5.96L460,193.46q20.69-34.15 60.15-34.85t61.15,32.85l44.46,67.15q3.85,5.39 10.58,5.39t10.19-5.77L753.92,87.15Q760.62,76 773.69,73.46t23.61,5.77q9.54,6.69 11.46,17.96T804.61,119L697.23,290.08q-20.69,33.54-60.15,33.54t-61.15-32.54l-44.08-66.38q-3.85-5.77-10.58-5.58t-10.19,5.96L422.61,368.31q-19.08,31.54-55.73,34.35t-60.35-25.12l-43.08-50.31q-4.23-5-10.39-4.42t-9.23,5.96L126.08,518.85q-6.69,11.15-19.77,13.88t-23.61-5.58ZM648.5,688.88q31.12-31.12 31.12-76.19T648.5,536.5t-76.19-31.12T496.11,536.5T465,612.69t31.12,76.19T572.31,720t76.19-31.12ZM572.31,780q-69.61,0-118.46-48.85T405,612.69t48.85-118.46t118.46-48.85t118.46,48.85t48.85,118.46q0,26.38-7.77,50.69t-22.54,44.54l89.23,89.62q8.31,8.31 8.31,20.69t-8.31,20.69t-20.88,8.31t-20.88-8.31l-89.62-89.23q-20.23,14.77-44.35,22.54T572.31,780Z"] },
    { key: 'work', label: 'Work', androidIconId: 4, paths: ["M681.54,820H278.46q-11.26,0-22.02,0t-19.37-1q-10,0-19,0q-52.64-3.63-83.04-34.03T101,701.92q0-9 0-19q-1-8-1-19t0-22.38V438.46q0-11.38 0-22.38t1-19q0-10 0-19q3.63-52.64 34.03-83.04T218.08,261q9,0 19-1q8.62,0 19.37,0t22.02,0H340V192.31Q340,162 361,141t51.31-21H547.69Q578,120 599,141t21,51.31V260h61.54q11.26,0 22.02,0t19.37,0q10,1 19,1q52.64,3.63 83.04,34.03T859,378.08q0,9 1,19q0,8 0,19t0,22.38V641.54q0,11.38 0,22.38t0,19q-1,10-1,19q-3.63,52.64-34.03,83.04T741.92,819q-9,0-19,0q-8.62,1-19.37,1t-22.02,0Zm0-60q10.55,0 20.04,0t17.49-1q8.58,0 17.15,0q27.69-2 44.23-18.54T799,696.3q0-8.84 1-18.04q0-8.18 0-17.69t0-19.03V438.46q0-9.51 0-19.03t0-17.69q-1-9.2-1-18.04q-2-27.62-18.54-44.16T736.23,321q-8.58,0-17.15-1q-8,0-17.49,0t-20.04,0H278.46q-10.55,0-20.04,0t-17.49,0q-8.58,1-17.15,1q-27.69,2-44.23,18.54T161,383.7q0,8.84 0,18.04q-1,8.18-1,17.69t0,19.03V641.54q0,9.51 0,19.03t1,17.69q0,9.2 0,18.04q2,27.62 18.54,44.16T223.77,759q8.58,0 17.15,0q8,1 17.49,1t20.04,0H681.54ZM400,260H560V192.31q0-4.62-3.85-8.46T547.69,180H412.31q-4.62,0-8.46,3.85T400,192.31V260Z"] },
    { key: 'payments', label: 'Finance', androidIconId: 6, paths: ["M378.69,780q-71.15,0-110.54-3.42t-66.85-16.65q-26.69-13.23-47.35-33.5t-33.5-46.96q-13.62-27.08-17.04-66.27T100,503.23V456.77q0-70.38 3.42-109.77t17.04-66.46q12.85-26.69 33.5-46.96t47.35-33.5q27.46-13.23 66.85-16.65T378.69,180H580.92q71.54,0 110.92,3.42t66.85,16.65q26.69,13.23 47.35,33.5t33.5,46.96q13.62,27.08 17.04,66.46T860,456.77v46.46q0,70.77-3.42,109.96t-17.04,66.27q-12.85,26.69-33.5,46.96t-47.35,33.5q-27.46,13.23-66.85,16.65T580.92,780H378.69ZM660,636.15q-13.23,0-20.46-0.5t-12.23-2.5q-7.23-2.62-12.54-7.92t-7.92-12.54q-3-6.62-3-32.69q0-13.23 0.5-20.46t2.5-12.23q2.62-7.23 7.92-12.54t12.54-7.92q6.62-3 32.69-3q13.23,0 20.46,0.5t12.23,2.5q7.23,2.62 12.54,7.92t7.92,12.54q3,6.62 3,32.69q0,13.23-0.5,20.46t-2.5,12.23q-2.62,7.23-7.92,12.54t-12.54,7.92q-6.62,3-32.69,3ZM165.69,334.23H793.92q-6.23-24.62-20-45.58t-42.39-35.27q-23-11.62-56.81-12.5T580.92,240H378.69q-60,0-93.5,0.88t-56.5,12.5Q200.08,268.08 186,288.85t-20.31,45.39ZM378.69,720H580.92q60,0 93.81-0.88t56.81-12.5q18.15-9.38 32.04-23.27t22.65-31.65q12-22.62 12.88-55.73T800,503.23v-109H160v109q0,59.62 0.88,92.73t12.5,55.73q9.38,17.77 23.46,31.65t31.85,23.27q23,11.62 56.5,12.5t93.5,0.88Z"] },
    { key: 'docs', label: 'Docs', androidIconId: 13, paths: ["M292.31,860Q262,860 241,839t-21-51.31V172.31Q220,142 241,121t51.31-21H523.15q14.46,0 27.81,5.42t23.19,15.65L719.31,268.54q9.85,9.85 15.27,22.81T740,318.77V787.69Q740,818 719,839t-51.31,21H292.31ZM450,160H292.31q-5.39,0-8.85,3.65T280,172.31V787.69q0,5.39 3.46,8.85t8.85,3.46H667.69q5,0 8.65-3.46t3.65-8.85V393.46H556.54q-44.23,0-75.38-31.54T450,285.39V160Zm60,0V285.39q0,20.08 13.23,34.08t33.31,14H680V314.15L528.54,160H510ZM403.08,743.46q-12.77,0-21.38-8.62t-8.62-21.38t8.62-21.38t21.38-8.62H480q12.77,0 21.38,8.62T510,713.46t-8.62,21.38T480,743.46H403.08Zm0-155.77q-12.77,0-21.38-8.62t-8.62-21.38t8.62-21.38t21.38-8.62H556.54q12.77,0 21.38,8.62t8.62,21.38t-8.62,21.38t-21.38,8.62H403.08Z"] },
    { key: 'note', label: 'Notes', androidIconId: 13, paths: ["M402.54,820q-12.59,0-21.1-8.81T372.92,790V779.38q0-42.85 16.29-82.44t46.09-69.4L663.62,399.85q27.15-26.54 65.04-26.85t64.42,26.85t26.35,64.85t-26.35,64.61L565,757.61q-30.08,29.69-69.58,46.04T413.15,820H402.54Zm32.23-61.84q24.85-3.08 47.5-14.15t39.96-29.15L750.92,487.15q9.31-9.69 9.31-22.83T750.92,442q-9.69-9.31-22.83-9.31T705.77,442L477.69,670.31Q460,688 448.92,710.65t-14.15,47.5ZM169.62,510q-12.75,0-21.37-8.63t-8.62-21.38t8.62-21.37T169.62,450H401.54q12.75,0 21.37,8.63t8.62,21.38t-8.62,21.37T401.54,510H169.62Zm0-155q-12.75,0-21.37-8.63t-8.62-21.38t8.62-21.37T169.62,295H556.54q12.75,0 21.37,8.63t8.62,21.38t-8.62,21.37T556.54,355H169.62Zm0-155q-12.75,0-21.37-8.63t-8.62-21.38t8.62-21.37T169.62,140H556.54q12.75,0 21.37,8.63t8.62,21.38t-8.62,21.37T556.54,200H169.62Z"] },
    { key: 'book', label: 'Book', androidIconId: 3, paths: ["M260,640.77q49.69,0 96.69,11.27T450,687.39V294.15q-42.15-27.46-91.23-41.19T260,239.23q-36,0-67.27,5.65t-64.27,18.5q-4.62,1.54-6.54,4.42T120,274.15V652.46q0,5.39 3.85,7.89t8.46,0.58q28.46-9.69 60.08-14.92T260,640.77Zm250,46.62q46.31-24.08 93.31-35.35T700,640.77q36,0 67.62,5.23t60.08,14.92q4.62,1.92 8.46-0.58t3.85-7.89V274.15q0-3.46-1.92-6.15t-6.54-4.62q-33-12.85-64.27-18.5T700,239.23q-49.69,0-98.77,13.73T510,294.15V687.39Zm-51.88,68.31q-10.19-2.92-19.27-7.77q-41.31-23.38-86.42-35.27T260,700.77q-36.61,0-71.92,8.12T120,732.77q-21.38,9.85-40.69-3.12T60,692.92V258.62q0-12.92 6.65-24.27T85.85,218q40.61-19.77 84.65-29.27t89.5-9.5q58.38,0 114.08,15.96T480,242.31q50.23-31.15 105.92-47.12T700,179.23q45.46,0 89.5,9.5T874.15,218q12.54,5 19.19,16.35T900,258.62v434.3q0,23.77-20.08,36.35T837.69,732q-32.38-15.38-67.11-23.31T700,700.77q-47.31,0-92.42,11.88t-86.42,35.27q-9.08,4.85-19.27,7.77T480,758.61t-21.88-2.92Zm99.58-401.23q0-6.69 4.77-13.69t10.85-9.62q29.77-11.92 61.27-18.08T700,306.92q19.62,0 37.96,2.31t36.96,6.31q7.08,1.62 12.23,7.69t5.15,14.15q0,13.54-8.5,19.81t-22.04,3.04q-14.38-3-29.88-4.31T700,354.61q-29.08,0-56.96,5.58t-53.19,15.12q-14.15,5.46-23.15-0.62t-9-20.23Zm0,218.46q0-6.69 4.77-13.88t10.85-9.81q29-11.92 61.27-17.88T700,525.39q19.62,0 37.96,2.31T774.92,534q7.08,1.62 12.23,7.69t5.15,14.15q0,13.54-8.5,19.81t-22.04,3.04q-14.38-3-29.88-4.31T700,573.08q-28.69,0-56.39,5.46t-53,15.38q-14.15,5.85-23.54-0.31t-9.38-20.69Zm0-108.85q0-6.69 4.77-13.69t10.85-9.62q29.77-11.92 61.27-18.08T700,416.54q19.62,0 37.96,2.31t36.96,6.31q7.08,1.62 12.23,7.69T792.31,447q0,13.54-8.5,19.81t-22.04,3.04q-14.38-3-29.88-4.31T700,464.23q-29.08,0-56.96,5.58t-53.19,15.12q-14.15,5.46-23.15-0.62t-9-20.23Z"] },
    { key: 'school', label: 'Study', androidIconId: 3, paths: ["M236.16,608.46v-143l-94.69-42.31q-19.92-9.46-30.19-26.46T101,360.77t10.27-35.92T141.46,298L452.62,157.92q6.85-3.62 14.19-4.92T481,151.69t14.19,1.62t14.19,5.23L819.92,297.39q19.92,9.85 30.19,27.15t10.27,36.23V559.23q0,12.38-8.62,21.19t-21.38,8.81T809,580.42t-8.62-21.19V431.38l-76.16,35.08v142q0,30.92-16.08,57.42t-43.38,40.35L528.61,776.46q-11.46,6.23-23.62,8.73t-25,2.5q-12.46,0-24.62-2.5t-23.62-8.73L295.62,706.23q-27.31-13.85-43.38-40.35t-16.08-57.42ZM452.62,563L296.15,492V608.46q0,14.08 7.15,26.19t19.08,18.27l136.15,69.62q9.92,5.77 21.46,5.77t21.85-5.77L638,652.92q11.92-6.15 19.08-18.27t7.15-26.19V493L508.77,563q-13.69,6.23-28.08,6.54T452.62,563Zm27.77-53.61L794.15,368.62q5-2.31 5-8.46t-5-8.46L481,210.92L167.23,352.31q-5,2.31-5,8.46t5,8.46L480.38,509.39Z"] },
    { key: 'lightbulb', label: 'Ideas', androidIconId: 14, paths: ["M402.69,860q-12.75,0-21.37-8.63t-8.62-21.38t8.62-21.37T402.69,800H555.38q12.75,0 21.37,8.63t8.62,21.38t-8.62,21.37T555.38,860H402.69Zm38.46-155.38q-44.61,0-75.58-31.54t-30.96-76.15V575.77q-53.92-36.31-84.27-93.27T220,360.77q0-108.54 75.35-184.65T479.16,100q11.13,0 22.25,0.81t21.36,2.81q12.7,2.28 19.43,12.18t4.48,22.58t-11.96,19.77T512.23,163q-8-2-16.5-2.5t-16.5-0.5q-83,0-141.12,58.72T280,360.77q0,53.57 26.88,99.21T380,533q6.58,3.74 10.6,10.83q4.02,7.1 4.02,15.32v37.78q0,20.07 13.38,33.88t33.16,13.81h76.92q19.69,0 33.31-13.71T565,596.92V559.15q0-8.22 4.12-15.32T580,533q23-14 40.81-32.77t30.65-41.77q5.69-10.54 17.65-13.88t23.37,2.64q10.65,6.74 13.7,18.72t-2.65,22.52q-14.85,26.23-34.27,48.46T625,575.77v21.15q0,44.61-31.19,76.15t-75.74,31.54H441.15ZM738.08,393.85q-6,0-8-6q-15.23-58.31-57.42-100.5t-100.5-57.42q-6-2-6-8q0-7 6-8q58.31-15.23 100.5-57.42T730.08,56q2-6 8-6q6.38,0 8,6q15.23,58.31 57.42,100.5T904,213.92q6,1 6,8q0,6-6,8q-58.31,15.23-100.5,57.42t-57.42,100.5q-1,6-8,6Z"] },
    { key: 'globe', label: 'Web', androidIconId: 1, paths: ["M167.69,548.85q17.46,81.92 72.38,143.23t132.23,89.15V693.85q0-11.38-8.54-19.92t-19.92-8.54q-37.15,0-62.81-25.54t-25.65-62.53q0-11.38-8.31-19.92t-19.77-8.54H167.69ZM432.31,796.46q11.54,2.38 23.15,2.96T480,800t24.54-0.58t23.15-2.96V675q0-45.19 31.63-76.83t76.83-31.63H788.08q6.15-21.15 9.04-42.4T800,480q0-33.44-6.6-64.78t-18.71-60.6H655q-20.27,0-33.98,13.71t-13.71,33.98q0,44.87-31.44,76.28T499.52,510t-76.45-31.41t-31.54-76.28q0-20.27-13.71-33.98t-33.98-13.71H324.62q-33.77,0-60.5-19.5t-37.73-49.58q-33.31,42.23-50.62,94.39T160.38,488.85h66.92q36.99,0 62.53,25.65t25.54,62.81q0,11.46 8.54,19.77t19.92,8.31q37.15,0 62.81,25.65t25.65,62.81V796.46Zm155.38-15.23q57.69-20 103.58-60.5t72.65-94.19H636.15q-20.6,0-34.53,13.93T587.69,675V781.23ZM480,160q-58.25,0-109.86,19.46t-93.61,53.62q0,24.23 9.65,42.89t38.42,18.65h19.23q44.87,0 76.28,31.41t31.41,76.28q0,20.27 13.82,33.98T499.62,450q20.27,0 33.98-13.71t13.71-33.98q0-44.87 31.41-76.28T655,294.62h85q-43.85-61.54-111.42-98.08T480,160Zm-0.07-60q78.84,0 148.2,29.92t120.68,81.21t81.25,120.63T860,479.93t-29.92,148.2T748.87,748.82T628.24,830.07T480.07,860t-148.2-29.92T211.18,748.87T129.93,628.24T100,480.07t29.92-148.2t81.21-120.68t120.63-81.25T479.93,100Z"] },
    { key: 'translate', label: 'Translate', androidIconId: 1, paths: ["M584.92,738L546.69,841.15q-3.23,8.31-10.73,13.58T519.15,860q-15.38,0-24.61-12.65t-3.15-27.65L646.85,418.46q3.85-8.31 11.15-13.38T674.23,400h22.31q8.92,0 16.23,5.08t11.15,13.38L879.38,820.31q6.08,14.38-2.85,27.04T852.23,860q-9.92,0-17.11-5.27t-11.04-14.19L785.85,738H584.92ZM359.31,543.61L181.46,721.23q-8.69,8.69-20.77,9t-21.38-9q-8.69-8.69-8.69-21.08t8.69-21.08L317.15,500.85q-34.62-35-65.81-83.08T200,320h63.61q17.31,36.31 42.12,72.62t53.58,66.08q42.62-43 80.62-104.42T493.62,240H97.69q-12.77,0-21.38-8.62T67.69,210t8.62-21.38T97.69,180H330V145.39q0-12.77 8.62-21.38T360,115.39T381.38,124T390,145.39V180H622.31q12.77,0 21.38,8.62T652.31,210t-8.62,21.38T622.31,240H554.38q-19.46,67.38-62.04,140.88T401.46,502.08l98.69,101.08l-22.69,61.61L359.31,543.61ZM604.15,684.92H766.61L685.38,466.69L604.15,684.92Z"] },
    { key: 'search', label: 'Search', androidIconId: 14, paths: ["M441.15,742.69q-125.92,0-213.54-87.61T140,441.54t87.61-213.73T441.15,140t213.54,87.81t87.61,213.73q0,54.85-18.08,103t-50.08,87.23L811.08,769.31q8.92,8.92 8.92,20.88t-8.92,20.88q-9.31,9.31-21.08,9.31t-21.08-9.31L631.77,674.54q-39.08,32.38-87.42,50.27T441.15,742.69Zm0-60q100.38,0 170.77-70.38t70.38-170.77q0-100.77-70.38-171.15T441.15,200T270.38,270.38T200,441.54q0,100.38 70.38,170.77t170.77,70.38Z"] },
    { key: 'chat', label: 'Chat', androidIconId: 1, paths: ["M100,380q0-19.85 0.31-38.88t1.31-34.27q0-17.23 0.62-33.08Q108.46,197.54 153,153t120.77-50.77q15.85-0.62 33.46-1.62q14.85,0 33.88-0.31T380,100H580q19.85,0 38.88,0.31t34.27,0.31q17.23,1 33.08,1.62Q762.46,108.46 807,153t50.77,120.77q0.62,15.85 1.62,33.08q0,15.23 0.31,34.27T860,380v40q0,19.85-0.31,38.88t-0.31,33.88q-0.62,17.62-1.62,33.46Q851.54,602.46 807,647T686.23,697.77q-15.85,0.62-33.08,0.62q-15.23,1-34.27,1.31T580,700H241.54l-80.08,80.08q-17.08,17.08-39.27,7.73T100,754.15V380Zm60,0V695.39l34.92-34.31q9.85-9.85 23.19-15.46T245.92,640H580q19.23,0 37.15-0.31t32.15-1.31q16.62,0 31.85-0.62q51.92-4 82.27-34.35t34.35-82.27q1-16.23 1.62-33.85q0-15.23 0.31-32.96T800,420V380q0-16.62-0.31-34.35t-0.31-32.96q-1-17.62-1.62-33.85q-4-51.92-34.35-82.27t-82.27-34.35q-15.23-0.62-31.85-1.62q-14.23,0-32.15-0.31T580,160H380q-19.23,0-37.15,0.31t-32.15,0.31q-16.62,1-31.85,1.62q-51.92,4-82.27,34.35t-34.35,82.27q-0.62,16.23-0.62,33.85q-1,15.23-1.31,32.96T160,380Z"] },
    { key: 'key', label: 'Lock / Vault', androidIconId: 1, paths: ["M395.08,799.62H564.92q43.38,0 67.38-0.69t41-8.69q12.15-6.77 21.54-16.35t15.77-21.73q8-17 8.88-41.19T720.38,643V550.08q0-43.77-0.88-67.96t-8.88-41.19q-6.38-12.15-15.77-21.73t-21.54-16.35q-25.23-12.62-108.38-9.38H395.08q-43,0-67,0.69t-41,8.69q-12.15,6.77-21.54,16.35t-16.15,21.73q-8,17-8.69,41.19T240,550.08V643q0,43.77 0.5,67.96t8.88,41.19q6.38,12.15 15.96,21.73t21.73,16.35q25.23,12.62 108,9.38Zm134.5-252.27Q550,567.77 550,596.92T529.58,646.5T480,666.92T430.42,646.5T410,596.92t20.42-49.58T480,526.92t49.58,20.42ZM355.77,333.46H604.62V285.39q0-52.31-36.35-88.85T480,160q-51.54,0-87.88,36.54t-36.35,88.85v48.08Zm39.31,526.15q-54.15,0-84.54-2.62t-51.23-13.23q-20.69-10.23-37.15-26.69t-26.69-37.15q-10.23-20.85-12.85-51.42T180,643V550.08q0-54.92 2.62-85.5t12.85-51.42q8-16.23 18.12-28.35t22.73-21.35T263.85,348t31.92-10.08V285.39q0-76.85 53.88-131.11T480,100t130.54,54.27t54.08,131.11v52.54q18,5.62 32.62,11.65t26.85,14.27t21.85,20.27t18.62,29.04q10.62,20.85 13.23,51.42t2.62,85.5V643q0,54.92-2.62,85.5t-13.23,51.42q-10.23,20.69-26.5,37.15t-37.35,26.69Q680.23,854.38 649.85,857t-84.92,2.62H395.08Z"] },
    { key: 'star', label: 'Star', androidIconId: 19, paths: ["M354,673l126-76l126,77L573,530l111-96L538,421L480,285L422,420L276,433l111,97L354,673Zm126-5.46L324.39,761.38q-8.69,5.08-17.42,4.27t-15.81-5.88T280.23,746.5T279,728.38l41.31-176.69L182.93,432.77q-7.69-6.69-9.81-15.5t1.12-17.11t9.31-13.58t16.61-6.88l181.31-15.85L451.85,197q3.85-9.31 11.65-13.77t16.5-4.46t16.5,4.46T508.15,197l70.38,166.85l181.31,15.85q10.54,1.62 16.61,6.88t9.31,13.58t1.12,17.11t-9.81,15.5L639.69,551.69L681,728.38q2.62,9.92-1.23,18.11t-10.92,13.27t-15.81,5.88t-17.42-4.27L480,667.54Z"] },
    { key: 'palette', label: 'Creative', androidIconId: 11, paths: ["M479.23,860q-77.77,0-146.92-29.96T211.54,748.46T129.96,627.5T100,480q0-79.15 30.77-148.5t83.58-120.65t123.54-81.08T488.77,100q75,0 142.15,25.58t117.96,70.81t80.96,107.5T860,438.92q0,103.85-61.73,162.46T640,660H567.54q-17.08,0-27.31,11.15T530,697.54q0,18.54 15,38.54T560,782q0,39.61-21.92,58.81T479.23,860ZM480,480ZM295.69,495.69Q310,481.38 310,460t-14.31-35.69T260,410t-35.69,14.31T210,460t14.31,35.69T260,510t35.69-14.31Zm120-160Q430,321.38 430,300t-14.31-35.69T380,250t-35.69,14.31T330,300t14.31,35.69T380,350t35.69-14.31Zm200,0Q630,321.38 630,300t-14.31-35.69T580,250t-35.69,14.31T530,300t14.31,35.69T580,350t35.69-14.31Zm120,160Q750,481.38 750,460t-14.31-35.69T700,410t-35.69,14.31T650,460t14.31,35.69T700,510t35.69-14.31ZM479.23,800q9.77,0 15.27-4.81T500,782q0-14-15-31.46t-15-54.69q0-42.77 29-69.31T570,600h70q70.62,0 115.31-41.38T800,438.92q0-121.38-93.08-200.15T488.77,160q-137.15,0-232.96,93T160,480q0,133 93.5,226.5T479.23,800Z"] },
    { key: 'image', label: 'Image', androidIconId: 1, paths: ["M417.92,820q-71.15,0-110.85-2.62t-67.15-16.85q-26.08-13.23-46.65-33.81t-33.81-46.65q-14.23-27.46-16.85-67.15T140,542.08V418.31q0-71.15 2.62-110.54t16.85-66.85q13.23-26.08 33.81-46.85t46.65-33.62q27.46-14.23 67.15-17.35T417.92,140H541.69q71.15,0 110.54,3.12t66.85,17.35q26.08,12.85 46.85,33.62t33.62,46.85q14.23,27.46 17.35,66.85T820,418.31V542.08q0,71.15-3.12,110.85t-17.35,67.15q-12.85,26.08-33.62,46.65t-46.85,33.81q-27.46,14.23-66.85,16.85T541.69,820H417.92Zm0-60H541.69q60,0 93.31-0.58t56.31-12.19q17.77-8.77 31.65-22.96t23.27-31.96q8-14.77 10.38-33.31T760,613.38q-19.15-12.15-42.19-18.92t-49.96-6.77q-22.46,0-41.85,4.85t-36.31,13.54l18.54,23.08q8.31,9.92 7.19,21.69T605,670.92q-9.92,8.69-22.19,7.88t-20.58-10.73l-44.46-55.46q-33.38-42-76.58-72.31T344.62,510q-47.92,0-82.69,20.15T200,579.69q0,41.69 1.38,67.46t11.38,45.15q8.77,17.77 22.96,31.96t31.96,22.96q23,11.62 56.62,12.19T417.92,760ZM550.77,558.23q24.85-14.77 53.65-22.65t63.42-7.88q26.31,0 48.85,4.96T760,546.54V418.31q0-60-0.88-93.31t-12.88-56.31q-8.77-17.77-22.96-31.96t-31.96-22.96q-23-12-56.31-12.88T541.69,200H417.92q-60,0-93.62,0.88t-56.62,12.88q-17.77,8.77-31.96,22.96t-22.96,31.96q-11.62,23-12.19,56.31T200,418.31v81.77Q229,477 264.46,463.5T344.62,450q61.69,0 113.38,30.69t92.77,77.54Zm45.38-86.69q-45,0-76.35-31.35t-31.35-76.35q0-44.61 31.54-75.96t76.15-31.35t75.96,31.35t31.35,75.96T672.11,440t-75.96,31.54Zm33.69-73.81q13.62-13.81 13.62-33.89t-13.62-33.69t-33.69-13.62t-33.89,13.62t-13.81,33.69t13.81,33.89t33.89,13.81t33.69-13.81Z"] },
    { key: 'video', label: 'Video', androidIconId: 1, paths: ["M398.31,720h46.65q33.04,0 57.16,0t42.35-2q55.31-5 83.96-34.15t33.04-81.69q2-18.39 2-42.11t0-56.62V456.96q0-32.91 0-56.62t-2-42.11q-5-54.92-34.54-83.19t-82.46-32.65q-18.23-2-42.28-2t-57.42,0H398.12q-33.04,0-57.16,0t-42.35,2q-55.31,5-83.77,34.15T182,358.23q-2,18.39-2,42.11t0,56.62v46.46q0,32.91 0,56.62t2,42.11q5,54.92 34.35,83.19T298.62,718q18.23,2 42.28,2t57.42,0Zm0.07,60q-31.85,0-57.42,0t-46.8-2q-76.23-6.23-121.08-51.88T122,607q-2-21.13-2-46.57t0-57.14V457.2q0-31.69 0-57.14t2-46.29q6.23-75.85 52.08-120.5t120.08-50.88q21.23-2 46.8-2t57.42,0H444.7q31.85,0 57.42,0t46.8,2q76.23,6.23 121.27,51.88t51.27,119.5q2,20.85 2,46.29t0,57.14v46.09q0,31.69 0,57.14t-2,46.57q-6.62,75.85-52.5,120.22T548.92,778q-21.23,2-46.8,2t-57.42,0H398.38ZM809.61,625.77q-12.38,0-21.19-8.62t-8.81-21.37V364.62q0-12.75 8.81-21.37t21.38-8.62T831,343.24t8.62,21.37V595.77q0,12.75-8.62,21.37t-21.37,8.62Z"] },
    { key: 'music', label: 'Music', androidIconId: 16, paths: ["M398.46,820q-61.23,0-103.69-42.46T252.31,673.85q0-60.61 42.46-103.38t103.69-42.77q24.69,0 46.62,8.19t39.54,23.04V212.31q0-29.92 21.19-51.11T556.92,140H707.69q29.92,0 51.11,21.19T780,212.31v70.77q0,29.92-21.19,51.11t-51.11,21.19H544.61V673.85q0,61.23-42.77,103.69T398.46,820Zm0-60q35.69,0 60.92-24.92t25.23-61.23q0-35.69-25.23-60.92t-60.92-25.23q-36.31,0-61.23,25.23t-24.92,60.92q0,36.31 24.92,61.23T398.46,760ZM544.61,295.39H707.69q5.39,0 8.85-3.46t3.46-8.85V212.31q0-5.39-3.46-8.85T707.69,200H556.92q-5.39,0-8.85,3.46t-3.46,8.85v83.08Z"] },
    { key: 'home', label: 'Home', androidIconId: 8, paths: ["M286.15,860q-60.61,0-103.38-43.05T140,713.46V438.31q0-33.96 14.46-64.25t41.15-51.37L389.46,170.92q19.46-15.46 42.72-23.19T480.07,140t47.32,7.73t42.15,23.19L763.38,322.69q26.69,21.08 41.65,51.37T820,438.31V713.46q0,60.45-43.05,103.49T673.46,860H286.15Zm0-60h47.31V596.69q0-44.87 31.41-76.28T441.15,489h77.31q44.87,0 76.28,31.41t31.41,76.28V800h47.31q36.08,0 61.31-25.23T760,713.46V438.31q0-20.55-8.88-38.39t-24.42-30L532.85,218.54q-11.77-8.77-24.92-13.65T479.81,200t-28.4,4.91t-25.26,13.63L232.69,369.92q-15.54,12.15-24.12,30T200,438.31V713.46q0,35.7 25.31,61.12T286.15,800Zm107.31,0H566.15V596.69q0-20.27-13.71-33.98T518.46,549H441.15q-20.27,0-33.98,13.71t-13.71,33.98V800Z"] },
    { key: 'flag', label: 'Flag', androidIconId: 19, paths: ["M628.46,626.54q-31.08,0-69.69-8.12t-90.54-29.96q-44.23-19-70.73-26.5t-52.5-7.5q-29.54,0-56.38,9.46T240,592.31V830q0,12.77-8.62,21.38T210,860t-21.38-8.62T180,830V206.54q0-53.54 47.04-80.04T331.15,100q31.46,0 71.08,8.62t86.54,30.46q42,19.62 62.69,26.62t40.31,7q27.77,0 49.15-5.38t36.15-17.15q14.69-11.69 32.92-13.5t35.15,7.04q15.31,8.46 25.08,24.27T780,202.69V520.61q0,53.92-47.23,79.92t-104.31,26Zm0-60q28.85,0.62 54.35-10.12T720,520.61V207q0-5-4.04-7.12t-7.12,0.58q-21.08,15.62-50.04,23.92t-67.04,8.31q-24.08,0-50.04-7.62t-77.5-31.46q-38.62-18-72.85-25.81T331.15,160q-29.46,0-55.08,10.42T240,206.54V521.23q23.77-13.31 50.12-20.04t54.27-6.73q31.08,0 63.15,8.62t84,30.46q44.23,18.38 77.27,25.38t59.65,7.62Z"] },
    { key: 'calendar', label: 'Calendar', androidIconId: 15, paths: ["M420,820.38q-19.85,0-38.88-0.31t-33.88-1.31q-17.62,0-33.46-0.62Q237.54,811.92 193,767.38T142.23,646.61q-0.62-15.85-0.62-33.46q-1-14.85-1.31-33.88T140,540.38V420q0-19.85 0.31-38.88t1.31-34.27q0-17.23 0.62-33.08q7.23-87.23 58.35-128.46t132.88-44.08V130q0-12.77 8.81-21.38T363.46,100q12.77,0 21.38,8.62T393.46,130v10H566.15V130q0-12.77 8.62-21.38T596.15,100t21.38,8.62T626.15,130v11.23q81.77,2.85 133.08,44.08t58.54,128.46q1,15.85 1.62,33.08q0,15.23 0.5,34.27t0.5,38.88V540.38q0,19.85-0.31,38.88t-0.31,33.88q-0.62,17.62-1.62,33.46q-6.23,76.23-50.77,120.77T646.61,818.15q-15.85,0.62-33.08,0.62q-15.23,1-34.27,1.31t-38.88,0.31H420Zm0-60H540.38q19.23,0 37.15-0.31t32.15-1.31q16.62,0 31.85-0.62q51.92-4 82.27-34.35t34.35-82.27q1-16.23 1.62-33.85q0-15.23 0.31-32.96t0.31-34.35V420q0-16.62-0.5-34.35t-0.5-32.96q-0.62-17.62-1.62-33.85q-4.38-60.08-40-87.42t-91.23-29.58v7.69q-0.62,12.15-9.23,20.15t-20.77,8q-12.77,0-21.38-8.62t-8.62-21.38V200H393.85v7.69q0,12.77-8.62,21.38t-21.38,8.62q-11.77,0-20.58-8t-9.42-20.15v-7.69q-55.62,2.23-91.42,29.58t-40.19,87.42q-0.62,16.23-0.62,33.85q-1,15.23-1.31,32.96T200,420V540.38q0,16.62 0.31,34.35t1.31,32.96q0,17.62 0.62,33.85q4,51.92 34.35,82.27t82.27,34.35q15.23,0.62 31.85,0.62q14.23,1 32.15,1.31T420,760.38Zm-56.15-115q-12.38,0-21.38-8.81t-9-21.19V450h-5q-10.54,0-17.61-5.46t-10.92-14.15t-2.23-17.19T307,397l35.77-35.77q6.08-6.08 15.19-8.31t17.42,1.62t13.38,11.35t5.08,16.42V615.38q0,12.38-8.62,21.19t-21.38,8.81Zm149.96-25.92q-26.12-25.92-26.12-63.31q0-17 6.35-32.38t17.88-27.23q-10.38-11.85-15.96-25.88t-5.58-29.88q0-36.23 25.15-61.38t61.38-25.15t61.38,25.15t25.15,61.38q0,15.85-5.38,30.08t-15.77,25.69q11.54,12.23 17.88,27.42t6.35,32.19q0,37.38-25.92,63.31t-63.31,25.92t-63.5-25.92Zm63.5-34.08q11.85,0 20.54-8.69t8.69-20.54t-8.69-20.54t-20.54-8.69t-20.54,8.69t-8.69,20.54q0,12.23 8.5,20.73t20.73,8.5Zm18.23-126.19q7.92-7.73 7.92-18.42t-7.92-18.62t-18.62-7.92t-18.42,7.92t-7.73,18.62t7.73,18.42t18.42,7.73t18.62-7.73Z"] },
    { key: 'shopping', label: 'Shopping', androidIconId: 10, paths: ["M476.38,405q32.77,0 61.23-15.81t49.23-40.58q3.85-5.46 9.73-8t12.58-2.54q6.69-1 12.77,1.73t10.54,7.81q26.77,30.15 56.42,46.85t60.42,16.69q44.08,0 60.39-36.88t4.15-72.96l-18.62-55.46q-13.38-38.54-46.04-62.19T676.61,160H282.77q-40.92,0-73.46,24.27t-45.92,62.19l-19.23,55.46q-12.77,38.08 7.38,73.85t62.77,35.77q27.54,0 54.19-15.77t48.81-45.92q3.85-5.69 10.23-8.73t13.08-3.04q6.69-1 12.77,1.73t10.54,7.81q22.38,24.77 50.85,41.08T476.38,405Zm89.39,394.61V627.77q0-16.46-11.62-28.08t-28.08-11.62H431.77q-17.08,0-28.08,11.62t-11,28.08V799.62H565.77ZM355.85,860q-55.54,0-85.31-2.62t-51.23-12.85q-20.69-10.23-37.35-26.69t-26.88-37.54q-10.62-21.46-13.04-51.23t-2.42-85.69V447.92q-38.23-26.54-53.04-72.85t1.04-93.23l19.23-55.46q19.46-56.15 67.61-91.27T282.77,100H676.61q59.61,0 107.96,35t67.19,92l18.62,55.46q15.85,46.92 2.65,94.85t-52.65,73.46V643.38q0,55.92-3.42,86t-13.65,51.54q-11.23,21.46-27.19,37.62t-36.65,26q-21.85,10.62-51.62,13.04T604.15,860H355.85Zm-23.15-60V627.77q0-40.38 29.04-70.04t70.04-29.65h94.31q40.38,0 70.04,29.65t29.65,70.04V800q32.77,0 52.39-1.19t34.77-7.96q12.15-6.38 21.23-15.96T750,753.15q8-17 9.19-40.88t1.19-68.88v-173q-40.08,3.85-79.12-12.96t-71.12-46.19q-26.85,26-61.38,39.88T477,465t-71.77-13.88t-62.38-39.27q-28,29.31-64.85,47.08t-78.38,11.69V643.38q0,45 0.38,69.19t8.38,41.19q6.77,12.15 16.04,21.42t21.42,15.65q14.77,6.77 34.19,7.96T332.69,800Z"] },
    { key: 'fitness', label: 'Fitness', androidIconId: 2, paths: ["M261.54,740q-57.15,0-72.77-15.04t-16.85-61.88h-30q-59.69,0-74.65-17.5T52.31,575.77V384.23q0-58.54 18.08-73.11t71.54-14.58h30Q173.15,247 191,233.5T261.54,220q54.23,0 71.92,14.58t17.69,72.73V433.39q27.77-10.54 60.77-16.19T480,411.54T548.27,417t60.96,16V307.31q0-58.15 17.88-72.73T698.85,220q52.69,0 70.54,13.5t19.08,63.04h29.62q54.23,0 71.92,14.58t17.69,73.11V575.77q0,52.31-14.38,69.81t-75.23,17.5H788.46q-1.23,46.46-16.65,61.69T698.85,740q-53.85,0-71.73-14.58t-17.88-73.11V497.23q-24.77-12.15-59.35-18.92T480,471.54t-69.89,6.77t-58.96,18.92V652.31q0,58.54-17.88,73.11T261.54,740ZM141.92,603.08q20.15,0 25.08-5.35t4.92-21.96V384.23q0-16.62-4.73-22.15t-25.27-5.54q-17.39,0-23.5,4.35t-6.12,23.35V575.77q0,16.62 4.92,21.96t24.69,5.35ZM261.54,680q17.39,0 23.5-4.15t6.12-23.54v-345q0-18.62-5.92-22.96T261.54,280q-17.39,0-23.5,4.35t-6.12,22.96v345q0,17 4.92,22.35T261.54,680Zm437.31,0q20.15,0 24.89-5.35t4.73-22.35v-345q0-18.62-5.92-22.96T698.85,280q-17.39,0-23.5,4.35t-6.12,22.96v345q0,19.39 6.12,23.54t23.5,4.15Zm119.23-76.92q20.15,0 24.89-5.35t4.73-21.96V384.23q0-19-5.92-23.35t-23.69-4.35q-17.39,0-23.5,4.35t-6.12,22.73V576.38q0,16 5.23,21.35t24.39,5.35Z"] },
    { key: 'rocket', label: 'Travel / Flight', androidIconId: 7, paths: ["M479,822.77l-140.46,35q-32.23,8.46-57.69-12.08t-25.46-53.15q0-17.31 7.65-32t22.35-24.15l96.15-62.77V589.84L206.62,657.54q-39.23,15.08-73.11-8.15T99.62,584.31q0-19.92 9.15-37.11t25.85-28.27L381.54,354.46V198.08q0-40 28.73-69.04T480,100q40,0 69.04,29.04t29.04,69.04V354.46L824.38,518.92q16.69,11.08 25.85,28.27T860,584.31q0,41.85-34.19,65.08t-73.42,8.15L578.08,589.84v83.77l95.54,62.77q14.69,9.46 22.35,24.15t8.27,32q0,32.61-25.77,53.15t-58,12.08L479,822.77ZM480,160q-16.46,0-27.46,11.31t-11,26.77v172q0,8.31-3.65,14.69T428.15,395L167.85,569q-3.92,3.15-6.08,7.08t-2.15,8.23q0,9.62 7.85,15.42T184.54,602l215.85-84.31q15.38-6.08 28.27,3.15t12.88,25.23V690.23q0,8.31-3.65,14.69t-10.35,10.85L318.62,786.46q-1.92,1.15-2.88,3.08t-0.96,4.23q0,4.23 3.08,6.54t7.31,1.54l145-38.69q4.62-1.62 9.35-1.62t9.35,1.62L635.08,800q4.23,0.77 7.31-1.54t3.08-6.54q0-2.31-0.96-4.23t-2.88-3.08L531.46,715.77q-6.69-4.46-10.04-10.85t-3.35-14.69V546.08q0-16 12.58-25.23t27.96-3.15L774.46,602q9.23,3.54 17.39-2.27T800,584.31q0-4.31-2.46-8.23T791.15,569L530.85,395q-6.08-3.85-9.42-10.23t-3.35-14.69v-172q0-15.46-11.31-26.77T480,160Z"] },
    { key: 'cloud_done', label: 'Verified Cloud', androidIconId: 1, paths: ["M413.38 580l-63.69-63.69q-8.92-8.92-20.88-9.12-11.96-0.19-21.27 9.12-9.31 9.31-9.31 21.38 0 12.08 9.31 21.39l81.15 81.77q10.85 10.84 25.31 10.84 14.46 0 25.31-10.84l165.15-165.16q8.92-8.92 9.12-21.5 0.19-12.57-9.12-21.88-9.31-9.31-21.69-9.31t-21.69 9.31L413.38 580ZM260 780q-82.92 0-141.46-57.62Q60 664.77 60 581.85q0-73.39 47-130.54 47-57.16 119.92-67.62Q246.15 294 317.12 237q70.96-57 162.88-57 108.54 0 184.27 75.73T740 440v20h12.31q63.23 4.92 105.46 50.85Q900 556.77 900 620q0 66.92-46.54 113.46Q806.92 780 740 780H260Zm0-60h480q42 0 71-29t29-71q0-42-29-71t-71-29h-60v-80q0-83-58.5-141.5T480 240q-83 0-141.5 58.5T280 440h-20q-58 0-99 41t-41 99q0 58 41 99t99 41Zm220-240Z"] },
  ];
  const NEW_CHAT_ICON_PATHS = ["M402.31,820q-126.59,0-214.45-87.54T100,518.77v-9.41q0-121.43 85.33-206.55t206.97-85.11q12.75,0 21.37,8.62t8.62,21.37q0,12.38-8.62,21.19t-21.37,8.81q-96.77,0-164.54,67.58T160,509.23v9.62q0,100.48 70.67,170.82T402.31,760H557.69q100.96,0 171.63-70.34T800,518.85q0-12.75 8.63-21.37t21.38-8.62t21.37,8.62T860,518.85q0,126.11-88,213.63T557.69,820H402.31Zm0-232.31q-12.75,0-21.37-8.62t-8.62-21.37V545.08q0-47.92 18.22-92.71T443.31,374L649.54,169.54Q679.01,140 720.54,140t71.07,29.54t29.54,70.93t-29.54,70.76L585.38,516.69Q551.08,551 506.94,569.35t-92.02,18.35H402.31Zm31.23-61.84q30.46-3.46 58.92-16.23t51.15-35.08L748.85,269.08q12.31-11.92 12.31-28.39t-12.31-28.58T720.08,200t-28.39,12.31L485.46,416.77q-22.69,22.31-35.58,50.27t-16.35,58.81Z"];

  const PROJECT_ICON_MAP = new Map(PROJECT_ICONS.map((ic) => [ic.key, ic]));

  const PROJECT_ICON_ALIASES = {
    cloudflare: 'serverless',
    vercel: 'deploy',
    workers: 'serverless',
    edge: 'serverless',
    newapi: 'gateway',
    reverse_proxy: 'proxy',
    ssh: 'vpn_key',
    tailscale: 'lan',
    network: 'lan',
    console: 'code_blocks',
    shell: 'terminal',
    vps: 'server',
    win: 'windows',
  };

  function resolveProjectIconKey(rawIcon, rawIconId) {
    if (typeof rawIcon === 'string') {
      const k = rawIcon.trim().toLowerCase();
      if (PROJECT_ICON_MAP.has(k)) return k;
      if (PROJECT_ICON_ALIASES[k] && PROJECT_ICON_MAP.has(PROJECT_ICON_ALIASES[k])) return PROJECT_ICON_ALIASES[k];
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
  let projectPickerEl = null;
  let projectActionsMenuEl = null;
  let projectModalBackdropEl = null;
  let projectStateAccount = null;
  let projectState = null;
  let projectStateMutationSeq = 0;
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

  function projectTombstoneNameKey(name) {
    return `name:${String(name || '').trim().toLowerCase()}`;
  }

  function createEmptyProjectState() {
    return { version: 1, sectionCollapsed: false, updatedAt: 0, deletedProjects: {}, removedChats: {}, projects: [] };
  }

  function sanitizeProjectState(raw) {
    const base = createEmptyProjectState();
    if (!raw || typeof raw !== 'object') return base;
    base.sectionCollapsed = Boolean(raw.sectionCollapsed);
    base.updatedAt = Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0 ? Number(raw.updatedAt) : 0;
    if (raw.deletedProjects && typeof raw.deletedProjects === 'object' && !Array.isArray(raw.deletedProjects)) {
      for (const [k, v] of Object.entries(raw.deletedProjects)) {
        const key = String(k || '').trim();
        const ts = Number(v);
        if (key && Number.isFinite(ts) && ts > 0) {
          base.deletedProjects[key] = ts;
        }
      }
    }
    if (raw.removedChats && typeof raw.removedChats === 'object' && !Array.isArray(raw.removedChats)) {
      for (const [k, v] of Object.entries(raw.removedChats)) {
        const key = normalizeConversationId(k);
        const ts = Number(v);
        if (key && Number.isFinite(ts) && ts > 0) {
          base.removedChats[key] = Math.max(base.removedChats[key] || 0, ts);
        }
      }
    }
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
        updatedAt: Number.isFinite(Number(p.updatedAt)) && Number(p.updatedAt) > 0 ? Number(p.updatedAt) : 0,
        items,
      });
    }
    return base;
  }

  function deduplicateChatsAcrossProjects(projects) {
    const winnerByConv = new Map();
    for (let pi = 0; pi < projects.length; pi++) {
      const p = projects[pi];
      const pUpd = Number(p.updatedAt) || 0;
      for (const it of p.items || []) {
        const addedAt = Number(it.addedAt) || 0;
        const prev = winnerByConv.get(it.convId);
        if (
          !prev ||
          addedAt > prev.addedAt ||
          (addedAt === prev.addedAt && pUpd > prev.projUpdatedAt)
        ) {
          winnerByConv.set(it.convId, { projIdx: pi, addedAt, projUpdatedAt: pUpd });
        }
      }
    }
    return projects.map((p, pi) => ({
      ...p,
      items: (p.items || []).filter((it) => winnerByConv.get(it.convId)?.projIdx === pi),
    }));
  }

  function mergeProjectStates(localState, remoteState) {
    const local = sanitizeProjectState(localState);
    if (!remoteState) return local;
    const remote = sanitizeProjectState(remoteState);

    const mergedDeleted = { ...local.deletedProjects };
    for (const [k, ts] of Object.entries(remote.deletedProjects || {})) {
      if (k && Number.isFinite(ts) && ts > 0) {
        mergedDeleted[k] = Math.max(mergedDeleted[k] || 0, ts);
      }
    }
    const mergedRemovedChats = { ...local.removedChats };
    for (const [k, ts] of Object.entries(remote.removedChats || {})) {
      if (k && Number.isFinite(ts) && ts > 0) {
        mergedRemovedChats[k] = Math.max(mergedRemovedChats[k] || 0, ts);
      }
    }

    const isDeleted = (p) => {
      const delAt = Math.max(mergedDeleted[p.id] || 0, mergedDeleted[projectTombstoneNameKey(p.name)] || 0);
      return delAt > 0 && delAt >= (Number(p.updatedAt) || 0);
    };
    const isChatRemoved = (it) => {
      const remAt = mergedRemovedChats[it.convId] || 0;
      return remAt > 0 && remAt >= (Number(it.addedAt) || 0);
    };

    const mergedProjects = local.projects
      .filter((p) => !isDeleted(p))
      .map((p) => ({ ...p, items: p.items.filter((it) => !isChatRemoved(it)) }));
    for (const inc of remote.projects) {
      if (isDeleted(inc)) continue;
      const existing = mergedProjects.find(
        (p) => p.id === inc.id || p.name.toLowerCase() === inc.name.toLowerCase()
      );
      if (existing) {
        for (const it of inc.items) {
          if (isChatRemoved(it)) continue;
          const existingItem = existing.items.find((x) => x.convId === it.convId);
          if (!existingItem) {
            existing.items.push(it);
          } else if ((Number(it.addedAt) || 0) > (Number(existingItem.addedAt) || 0)) {
            existingItem.title = it.title || existingItem.title;
            existingItem.href = it.href || existingItem.href;
            existingItem.addedAt = it.addedAt;
          }
        }
        if ((inc.updatedAt || 0) > (existing.updatedAt || 0)) {
          existing.name = inc.name;
          existing.color = inc.color;
          existing.icon = inc.icon || existing.icon;
          existing.iconId = inc.iconId || existing.iconId;
          existing.updatedAt = inc.updatedAt;
        }
      } else {
        mergedProjects.push({ ...inc, items: inc.items.filter((it) => !isChatRemoved(it)) });
      }
    }

    const dedupedProjects = deduplicateChatsAcrossProjects(mergedProjects);

    // Prune superseded tombstones for surviving projects & chats so stale devices never re-inject them
    for (const p of dedupedProjects) {
      delete mergedDeleted[p.id];
      delete mergedDeleted[projectTombstoneNameKey(p.name)];
      for (const it of p.items || []) {
        delete mergedRemovedChats[it.convId];
      }
    }

    return {
      version: 1,
      sectionCollapsed: local.sectionCollapsed,
      updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
      deletedProjects: mergedDeleted,
      removedChats: mergedRemovedChats,
      projects: dedupedProjects,
    };
  }

  function loadProjectState(accountOverride) {
    const acct = getProjectAccountKey(accountOverride);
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
    const acct = getProjectAccountKey();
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

  // ---------------------------------------------------------------------------
  // AI Auto-Rename (fixes Gemini failed auto-title when first prompt is used)
  // ---------------------------------------------------------------------------

  const DEFAULT_AUTO_RENAME_MODEL = 'gemini-flash-lite-latest';
  const DEFAULT_GEMINI_API_BASE = 'https://generativelanguage.googleapis.com';
  let autoRenameInFlight = false;
  let autoRenameCheckTimer = null;
  const autoRenamedSessionIds = new Set();

  function loadAutoRenameConfig() {
    try {
      const raw = safeGetStorage(STORAGE_KEYS.autoRename);
      if (!raw) {
        return { enabled: false, apiUrl: '', apiKey: '', model: DEFAULT_AUTO_RENAME_MODEL };
      }
      const parsed = JSON.parse(raw);
      return {
        enabled: Boolean(parsed?.enabled),
        apiUrl: String(parsed?.apiUrl || '').trim(),
        apiKey: String(parsed?.apiKey || '').trim(),
        model: String(parsed?.model || DEFAULT_AUTO_RENAME_MODEL).trim() || DEFAULT_AUTO_RENAME_MODEL,
      };
    } catch {
      return { enabled: false, apiUrl: '', apiKey: '', model: DEFAULT_AUTO_RENAME_MODEL };
    }
  }

  function saveAutoRenameConfig(cfg) {
    const clean = {
      enabled: Boolean(cfg?.enabled),
      apiUrl: String(cfg?.apiUrl || '').trim(),
      apiKey: String(cfg?.apiKey || '').trim(),
      model: String(cfg?.model || DEFAULT_AUTO_RENAME_MODEL).trim() || DEFAULT_AUTO_RENAME_MODEL,
    };
    safeSetStorage(STORAGE_KEYS.autoRename, JSON.stringify(clean));
    return clean;
  }

  function hasValidAutoRenameConfig(cfg = loadAutoRenameConfig()) {
    return Boolean(cfg && cfg.enabled && String(cfg.apiKey || '').trim());
  }

  function loadPersistedAutoRenamedIds() {
    try {
      const raw = safeGetStorage(STORAGE_KEYS.autoRenamedIds);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function hasAutoRenameAttempted(convId) {
    const id = normalizeConversationId(convId);
    if (!id) return true;
    if (autoRenamedSessionIds.has(id)) return true;
    const map = loadPersistedAutoRenamedIds();
    return Boolean(map[id]);
  }

  function markAutoRenameAttempted(convId, status = 'done') {
    const id = normalizeConversationId(convId);
    if (!id) return;
    autoRenamedSessionIds.add(id);
    try {
      const map = loadPersistedAutoRenamedIds();
      map[id] = { at: Date.now(), status };
      const keys = Object.keys(map);
      if (keys.length > 300) {
        keys
          .sort((a, b) => (Number(map[a]?.at) || 0) - (Number(map[b]?.at) || 0))
          .slice(0, keys.length - 300)
          .forEach((k) => delete map[k]);
      }
      safeSetStorage(STORAGE_KEYS.autoRenamedIds, JSON.stringify(map));
    } catch {
      // Ignore storage quota errors
    }
  }

  function normalizeTitleCompareText(raw) {
    return String(raw || '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stripLeadingMentions(raw) {
    return normalizeTitleCompareText(raw)
      .replace(/^(?:@(?:Executor|Gemini\s+Dev|[A-Za-z0-9_.-]+)\s*)+/i, '')
      .trim();
  }

  function compactCompareChars(raw) {
    return normalizeTitleCompareText(raw)
      .replace(/(?:\.\.\.|…)+$/g, '')
      .replace(/[\s\p{P}\p{S}]+/gu, '')
      .toLowerCase();
  }

  function shouldAutoRenameTitle(title, firstPrompt) {
    const cleanPrompt = normalizeTitleCompareText(firstPrompt);
    if (cleanPrompt.length < 4) return false;

    const cleanTitle = normalizeTitleCompareText(title);
    if (!cleanTitle) return true;

    // Generic / placeholder titles
    if (/^(?:new chat|untitled|untitled chat|gemini|google gemini|gemini conversation|新对话|未命名对话|未命名|chat\s+[a-f0-9]{4,}|对话\s+[a-f0-9]{4,})$/i.test(cleanTitle)) {
      return true;
    }

    // Raw mention tags or URLs leaked into title
    if (/(?:^|\s)@(?:Executor|Gemini\s+Dev)\b/i.test(cleanTitle) || /https?:\/\//i.test(cleanTitle)) {
      return true;
    }

    const titleStripped = cleanTitle.replace(/(?:\.\.\.|…)+$/g, '').trim();
    const titleCompact = compactCompareChars(titleStripped);
    const promptCompact = compactCompareChars(cleanPrompt);
    const promptNoMentionCompact = compactCompareChars(stripLeadingMentions(cleanPrompt));

    if (titleCompact.length < 4) return false;

    const candidates = [promptCompact, promptNoMentionCompact].filter((c) => c.length >= 4);
    for (const cand of candidates) {
      // Direct prefix match: Gemini copied the start of the first prompt verbatim
      if (cand.startsWith(titleCompact) && (titleCompact.length >= 6 || titleCompact === cand)) {
        return true;
      }
      // Title contains the entire short/medium first prompt verbatim
      if (titleCompact.startsWith(cand) && cand.length >= 8) {
        return true;
      }
      // Truncated title with ellipsis sharing the first 12+ chars of the prompt
      if (/(?:\.\.\.|…)$/.test(cleanTitle) && titleCompact.length >= 10) {
        const prefixLen = Math.min(12, titleCompact.length, cand.length);
        if (cand.slice(0, prefixLen) === titleCompact.slice(0, prefixLen)) {
          return true;
        }
      }
    }

    return false;
  }

  function resolveAutoRenameEndpoint(cfg) {
    const model = String(cfg?.model || DEFAULT_AUTO_RENAME_MODEL).trim() || DEFAULT_AUTO_RENAME_MODEL;
    const apiKey = String(cfg?.apiKey || '').trim();
    const rawUrl = String(cfg?.apiUrl || '').trim();

    if (!rawUrl || /generativelanguage\.googleapis\.com/i.test(rawUrl) || /:generateContent\b/i.test(rawUrl) || /\/v1beta\/models/i.test(rawUrl)) {
      let url = rawUrl || DEFAULT_GEMINI_API_BASE;
      if (!/:generateContent\b/i.test(url)) {
        url = url.replace(/\/+$/, '');
        if (/\/models$/i.test(url)) {
          url = `${url}/${encodeURIComponent(model)}:generateContent`;
        } else if (/\/v1(?:beta)?$/i.test(url)) {
          url = `${url}/models/${encodeURIComponent(model)}:generateContent`;
        } else {
          url = `${url}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        }
      }
      if (apiKey && !/[?&]key=/.test(url)) {
        url += (url.includes('?') ? '&' : '?') + `key=${encodeURIComponent(apiKey)}`;
      }
      return { mode: 'gemini', url, model };
    }

    let url = rawUrl.replace(/\/+$/, '');
    if (!/\/chat\/completions$/i.test(url)) {
      if (/\/v1$/i.test(url)) {
        url = `${url}/chat/completions`;
      } else {
        url = `${url}/v1/chat/completions`;
      }
    }
    return { mode: 'openai', url, model };
  }

  function sanitizeGeneratedTitle(raw) {
    let text = String(raw || '').trim();
    if (!text) return '';
    // Strip markdown code fences or thinking tags if any model emits them
    text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const firstLine = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0) || '';
    let clean = firstLine
      .replace(/^(?:title|标题|会话标题)\s*[:：]\s*/i, '')
      .replace(/^["'`「『《【*#>\-–—\s]+/, '')
      .replace(/["'`」』》】*\s。．.!?！？]+$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (clean.length > 50) {
      clean = clean.slice(0, 50).trim();
    }
    return clean;
  }

  async function generateAiConversationTitle(cfg, firstPrompt, firstReply = '') {
    const cleanPrompt = normalizeTitleCompareText(firstPrompt).slice(0, 600);
    const cleanReply = normalizeTitleCompareText(firstReply).slice(0, 400);
    if (!cleanPrompt) throw new Error('Empty prompt');

    const endpoint = resolveAutoRenameEndpoint(cfg);
    const systemPrompt =
      'Generate a concise, clear conversation title summarizing the topic. ' +
      'Match the language of the user message (Chinese <= 16 chars, English <= 6 words). ' +
      'Output ONLY the title text — no quotes, no markdown, no prefixes, no trailing punctuation.';
    const userContent = cleanReply
      ? `User message:\n${cleanPrompt}\n\nAssistant reply snippet:\n${cleanReply}`
      : `User message:\n${cleanPrompt}`;

    const headers = { 'Content-Type': 'application/json' };
    let bodyObj;
    if (endpoint.mode === 'gemini') {
      bodyObj = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userContent }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 48 },
      };
    } else {
      if (cfg?.apiKey) headers.Authorization = `Bearer ${String(cfg.apiKey).trim()}`;
      bodyObj = {
        model: endpoint.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
        temperature: 0.2,
        max_tokens: 48,
      };
    }

    const res = await webdavRequest('POST', endpoint.url, headers, JSON.stringify(bodyObj));
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status}: ${String(res.text || '').slice(0, 140)}`);
    }
    const data = JSON.parse(res.text || '{}');
    let rawTitle = '';
    if (endpoint.mode === 'gemini') {
      const parts = data?.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        rawTitle = parts.map((p) => p?.text || '').join('').trim();
      }
    } else {
      rawTitle = data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || '';
    }
    const finalTitle = sanitizeGeneratedTitle(rawTitle);
    if (!finalTitle) throw new Error('Empty title returned by model');
    return finalTitle;
  }

  function isVisibleElement(el) {
    if (!el || !el.isConnected) return false;
    try {
      const st = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
      if (st && (st.display === 'none' || st.visibility === 'hidden')) return false;
    } catch {}
    const r = el.getBoundingClientRect?.();
    if (r && r.width === 0 && r.height === 0) return false;
    return true;
  }

  function findNativeRenameDialogInput() {
    const selectors = [
      '[role="dialog"] input[type="text"]',
      '[role="dialog"] input:not([type])',
      '.mat-mdc-dialog-container input',
      'mat-dialog-container input',
      '[data-base-ui-portal] [role="dialog"] input',
      '[data-base-ui-portal] input[type="text"]',
      '[data-base-ui-portal] input:not([type])',
    ];
    for (const sel of selectors) {
      const els = Array.from(document.querySelectorAll?.(sel) || []);
      const hit = els.find((el) => el && !el.closest?.('#gxu-project-modal') && isVisibleElement(el));
      if (hit) return hit;
    }
    return null;
  }

  function setNativeInputValue(inputEl, value) {
    try {
      const proto = Object.getPrototypeOf(inputEl);
      const desc =
        Object.getOwnPropertyDescriptor(proto, 'value') ||
        (typeof HTMLInputElement !== 'undefined' && Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'));
      if (desc && typeof desc.set === 'function') {
        desc.set.call(inputEl, value);
      } else {
        inputEl.value = value;
      }
    } catch {
      inputEl.value = value;
    }
    try {
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    } catch {
      // Ignore
    }
  }

  function updateLocalProjectConversationTitle(convId, newTitle) {
    const id = normalizeConversationId(convId);
    const clean = String(newTitle || '').trim();
    if (!id || !clean) return false;
    const state = loadProjectState();
    let changed = false;
    for (const proj of state.projects || []) {
      for (const item of proj.items || []) {
        if (item.convId === id && item.title !== clean) {
          item.title = clean;
          changed = true;
        }
      }
    }
    if (changed) {
      saveProjectState();
      renderProjectsSection(false);
    }
    return changed;
  }

  async function renameConversationNatively(convId, newTitle) {
    const id = normalizeConversationId(convId);
    const cleanTitle = sanitizeGeneratedTitle(newTitle);
    if (!id || !cleanTitle || autoRenameInFlight) return false;

    autoRenameInFlight = true;
    const rootEl = document.documentElement;
    try {
      rootEl?.classList?.add('gxu-autorename-stealth');

      // Locate native overflow button (sidebar hover reveal or top-bar menu)
      let triggerBtn = findNativeConversationMenuButton(id);
      if (!triggerBtn) {
        const nativeRow = findNativeConversationRow(id);
        if (nativeRow) {
          const link = findNativeConversationLink(id);
          for (const t of [nativeRow, link].filter(Boolean)) {
            try {
              if (typeof PointerEvent === 'function') {
                t.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
                t.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' }));
              }
              if (typeof MouseEvent === 'function') {
                t.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
                t.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
              }
            } catch {}
          }
          triggerBtn = await waitForDomCondition(() => findNativeConversationMenuButton(id), 450);
        }
      }
      if (!triggerBtn) {
        const cur = getCurrentConversationInfo();
        if (cur && cur.convId === id) {
          triggerBtn = findTopBarConversationMenuButton();
        }
      }
      if (!triggerBtn) return false;

      triggerBtn.click();

      const menuEl = await waitForDomCondition(() => {
        const menus = Array.from(
          document.querySelectorAll?.('[role="menu"], .mat-mdc-menu-panel, .mat-menu-panel') || []
        );
        return menus.find((m) => isVisibleElement(m) && (m.querySelectorAll?.('button, [role="menuitem"]').length || 0) > 0) || null;
      }, 900);
      if (!menuEl) {
        closeActiveMenuOverlay();
        return false;
      }

      const clickedRename = clickNativeMenuAction(menuEl, 'rename');
      if (!clickedRename) {
        closeActiveMenuOverlay();
        return false;
      }

      const inputEl = await waitForDomCondition(() => findNativeRenameDialogInput(), 1200);
      if (!inputEl) return false;

      inputEl.focus?.();
      setNativeInputValue(inputEl, cleanTitle);

      // Give Angular/React a microtask to enable the confirm button
      await new Promise((r) => setTimeout(r, 60));

      const dialog = inputEl.closest?.('[role="dialog"], .mat-mdc-dialog-container, mat-dialog-container, [data-base-ui-portal]') || document.body;
      const confirmBtn = Array.from(dialog.querySelectorAll?.('button') || []).find((b) => {
        if (b.disabled || b.getAttribute?.('aria-disabled') === 'true') return false;
        const txt = (b.textContent || b.getAttribute?.('aria-label') || '').trim();
        return /^(?:rename|save|confirm|ok|重命名|保存|确定)$/i.test(txt);
      });

      if (confirmBtn) {
        confirmBtn.click();
      } else if (typeof KeyboardEvent === 'function') {
        inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      }

      await waitForDomCondition(() => (!findNativeRenameDialogInput() ? true : null), 1200);
      updateLocalProjectConversationTitle(id, cleanTitle);
      return true;
    } catch (err) {
      console.warn?.('[Gemini Companion] Native rename failed:', err);
      closeActiveMenuOverlay();
      return false;
    } finally {
      rootEl?.classList?.remove('gxu-autorename-stealth');
      autoRenameInFlight = false;
    }
  }

  let companionToastTimer = null;

  function showCompanionToast(text, { isError = false, loading = false, durationMs = 2800 } = {}) {
    if (!text || !document.body) return;
    let el = document.getElementById('gxu-toast');
    if (!el) {
      el = h('div', { id: 'gxu-toast', className: 'gxu-m3-toast', role: 'status', 'aria-live': 'polite' });
      document.body.appendChild(el);
    }
    el.setAttribute('data-state', isError ? 'error' : loading ? 'loading' : 'done');
    el.textContent = String(text);
    el.style.opacity = '1';
    el.style.display = 'inline-flex';
    clearTimeout(companionToastTimer);
    companionToastTimer = setTimeout(() => {
      if (el) {
        el.style.opacity = '0';
        el.style.display = 'none';
      }
    }, durationMs);
  }

  async function runAiRenameForConversation(convId, { force = false, fallbackTitle = '' } = {}) {
    const cfg = loadAutoRenameConfig();
    if (!force && !hasValidAutoRenameConfig(cfg)) return { ok: false, reason: 'disabled' };
    if (!String(cfg.apiKey || '').trim()) {
      if (force) openAutoRenameModal();
      return { ok: false, reason: 'no_api_key' };
    }

    const cur = getCurrentConversationInfo();
    const targetId = normalizeConversationId(convId || cur?.convId || '');
    if (!targetId) return { ok: false, reason: 'no_conv' };
    const isActive = Boolean(cur && cur.convId === targetId);
    if (!force && !isActive) return { ok: false, reason: 'not_active' };
    if (!force && hasAutoRenameAttempted(targetId)) return { ok: false, reason: 'already_attempted' };
    if (autoRenameInFlight) return { ok: false, reason: 'in_flight' };
    if (!force && findStopControl()) return { ok: false, reason: 'generating' };

    const sidebarTitle = (findNativeConversationLink(targetId)?.textContent || '').trim();
    const currentTitle = isActive
      ? String(cur.title || fallbackTitle || sidebarTitle || '').trim()
      : String(fallbackTitle || sidebarTitle || '').trim();

    let promptText = '';
    let replyText = '';
    if (isActive) {
      const messages = collectConversationMessages();
      const firstUser = messages.find((m) => m.role === 'user' && m.text && m.text !== uiText('[Attachment]', '[附件]'));
      const firstAssistant = messages.find((m) => m.role === 'assistant' && m.text);
      if (!force && !firstUser) return { ok: false, reason: 'no_prompt' };
      if (!force && !firstAssistant) return { ok: false, reason: 'no_reply' };
      promptText = firstUser?.text || currentTitle;
      replyText = firstAssistant?.text || '';
    } else {
      promptText = currentTitle;
    }
    if (!promptText) {
      if (force) showCompanionToast(uiText('No prompt text found for this chat', '未找到该对话的文本内容'), { isError: true });
      return { ok: false, reason: 'no_prompt' };
    }

    if (!force && !shouldAutoRenameTitle(currentTitle, promptText)) {
      markAutoRenameAttempted(targetId, 'ok_title');
      return { ok: false, reason: 'title_already_good' };
    }

    markAutoRenameAttempted(targetId, 'pending');
    if (force) showCompanionToast(uiText('AI renaming…', '正在 AI 重命名…'), { loading: true, durationMs: 12000 });
    try {
      const newTitle = await generateAiConversationTitle(cfg, promptText, replyText);
      if (!newTitle || normalizeTitleCompareText(newTitle) === normalizeTitleCompareText(currentTitle)) {
        markAutoRenameAttempted(targetId, 'unchanged');
        if (force) showCompanionToast(uiText('Title unchanged', '标题无需更改'));
        return { ok: false, reason: 'unchanged' };
      }
      const renamed = await renameConversationNatively(targetId, newTitle);
      markAutoRenameAttempted(targetId, renamed ? 'renamed' : 'rename_ui_failed');
      if (force) {
        if (renamed) {
          showCompanionToast(uiText(`Renamed: ${newTitle}`, `已重命名：${newTitle}`));
        } else {
          showCompanionToast(uiText(`Generated "${newTitle}" (native rename failed)`, `已生成「${newTitle}」（原生重命名失败）`), { isError: true, durationMs: 4200 });
        }
      }
      return { ok: renamed, title: newTitle };
    } catch (err) {
      markAutoRenameAttempted(targetId, 'error');
      const msg = err?.message || 'error';
      if (force) showCompanionToast(uiText(`AI rename failed: ${msg}`, `AI 重命名失败：${msg}`), { isError: true, durationMs: 4200 });
      return { ok: false, reason: msg };
    }
  }

  function scheduleAutoRenameCheck(delayMs = 3800) {
    if (!hasValidAutoRenameConfig()) return;
    clearTimeout(autoRenameCheckTimer);
    autoRenameCheckTimer = setTimeout(() => {
      autoRenameCheckTimer = null;
      const cur = getCurrentConversationInfo();
      if (!cur || !cur.convId || hasAutoRenameAttempted(cur.convId)) return;
      runAiRenameForConversation(cur.convId, { force: false });
    }, delayMs);
  }

  function buildWebDavFileUrl(cfg, accountEmail = getAccountEmail()) {
    const base = String(cfg?.url || '').trim().replace(/\/+$/, '');
    const rawPath = String(cfg?.path || 'gemini-projects.json').trim().replace(/^\/+/, '') || 'gemini-projects.json';
    if (!base) return '';
    const slug = sanitizeEmailSlug(accountEmail);
    if (!slug) return '';
    const dotIdx = rawPath.lastIndexOf('.');
    const finalPath = dotIdx > 0
      ? `${rawPath.slice(0, dotIdx)}.${slug}${rawPath.slice(dotIdx)}`
      : `${rawPath}.${slug}`;
    return `${base}/${finalPath}`;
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
  let webdavEmailRetryCount = 0;

  function scheduleWebDavAutoSync(delayMs = 2500) {
    const cfg = loadWebDavConfig();
    if (!cfg.enabled || !cfg.autoSync || !cfg.url) return;
    if (webdavSyncTimer) clearTimeout(webdavSyncTimer);
    webdavSyncTimer = setTimeout(() => {
      webdavSyncTimer = null;
      syncProjectsWithWebDav({ silent: true });
    }, delayMs);
  }

  function projectStatesSyncEqual(a, b) {
    if (!a || !b) return false;
    const norm = (s) => JSON.stringify({
      deletedProjects: s.deletedProjects || {},
      removedChats: s.removedChats || {},
      projects: (s.projects || []).map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        icon: p.icon,
        iconId: p.iconId,
        updatedAt: p.updatedAt,
        items: (p.items || []).map((it) => ({
          convId: it.convId,
          title: it.title,
          addedAt: it.addedAt,
        })),
      })),
    });
    return norm(a) === norm(b);
  }

  async function syncProjectsWithWebDav({ silent = false } = {}) {
    if (webdavSyncInFlight) return { ok: false, message: uiText('Sync already in progress', '同步正在进行中') };
    const cfg = loadWebDavConfig();
    if (!getAccountEmail()) {
      if (silent && webdavEmailRetryCount < 3) {
        webdavEmailRetryCount += 1;
        scheduleWebDavAutoSync(4000);
      }
      return { ok: false, message: uiText('Account email not detected; skipping WebDAV sync', '未检测到当前账号邮箱，已跳过 WebDAV 同步') };
    }
    webdavEmailRetryCount = 0;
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

      const syncAccountKey = getProjectAccountKey();
      const local = ensureProjectStateLoaded();
      const seqBeforePut = projectStateMutationSeq;
      const merged = remoteState ? mergeProjectStates(local, remoteState) : local;
      projectState = merged;

      const payload = JSON.stringify(merged, null, 2);
      const needsPut = !remoteState || !projectStatesSyncEqual(merged, remoteState);
      if (needsPut) {
        const putRes = await webdavRequest('PUT', targetUrl, { ...headers, 'Content-Type': 'application/json; charset=utf-8' }, payload);
        if (putRes.status < 200 || putRes.status >= 300) {
          return { ok: false, message: uiText(`PUT failed (HTTP ${putRes.status})`, `写入失败（HTTP ${putRes.status}）`) };
        }
      }

      if (projectStateAccount === syncAccountKey) {
        if (projectStateMutationSeq !== seqBeforePut) {
          // Concurrent local edit occurred while PUT was in flight: re-merge instead of overwriting with stale payload
          const latestLocal = ensureProjectStateLoaded();
          const reconciled = mergeProjectStates(latestLocal, merged);
          projectState = reconciled;
          safeSetStorage(STORAGE_KEYS.projectsPrefix + syncAccountKey, JSON.stringify(reconciled));
          scheduleWebDavAutoSync(500);
        } else {
          safeSetStorage(STORAGE_KEYS.projectsPrefix + syncAccountKey, payload);
        }
      }
      cfg.lastSyncAt = Date.now();
      saveWebDavConfig(cfg);
      renderProjectsSection(true);
      syncNativeConversationDots(true);
      return { ok: true, message: uiText(`Synced ${merged.projects.length} projects`, `已同步 ${merged.projects.length} 个项目`) };
    } catch (err) {
      return { ok: false, message: err?.message || uiText('WebDAV sync failed', 'WebDAV 同步失败') };
    } finally {
      webdavSyncInFlight = false;
    }
  }

  function saveProjectState() {
    const state = ensureProjectStateLoaded();
    projectStateMutationSeq += 1;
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
    const now = Date.now();
    const state = ensureProjectStateLoaded();
    const chosenColor = PROJECT_COLORS.includes(color)
      ? color
      : PROJECT_COLORS[state.projects.length % PROJECT_COLORS.length];
    const chosenIcon = resolveProjectIconKey(icon);
    const proj = {
      id: `proj_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      color: chosenColor,
      icon: chosenIcon,
      iconId: getAndroidIconIdForKey(chosenIcon),
      collapsed: false,
      updatedAt: now,
      items: [],
    };
    state.projects.push(proj);
    state.sectionCollapsed = false;
    state.updatedAt = now;
    if (state.deletedProjects) {
      delete state.deletedProjects[proj.id];
      delete state.deletedProjects[projectTombstoneNameKey(clean)];
    }
    saveProjectState();
    renderProjectsSection(true);
    syncNativeConversationDots(true);
    return proj;
  }

  function updateProject(projectId, { name, color, icon } = {}) {
    const state = ensureProjectStateLoaded();
    const proj = state.projects.find((p) => p.id === projectId);
    if (!proj) return false;
    const now = Date.now();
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
    proj.updatedAt = now;
    state.updatedAt = now;
    if (state.deletedProjects) {
      delete state.deletedProjects[proj.id];
      delete state.deletedProjects[projectTombstoneNameKey(proj.name)];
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
    const [removed] = state.projects.splice(idx, 1);
    const now = Date.now();
    state.updatedAt = now;
    if (!state.deletedProjects || typeof state.deletedProjects !== 'object') {
      state.deletedProjects = {};
    }
    if (removed) {
      state.deletedProjects[removed.id] = Math.max(state.deletedProjects[removed.id] || 0, now);
      const nameKey = projectTombstoneNameKey(removed.name);
      state.deletedProjects[nameKey] = Math.max(state.deletedProjects[nameKey] || 0, now);
    }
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
    const now = Date.now();
    const prevRemAt = Number(state.removedChats?.[convId]) || 0;
    const effectiveAddedAt = Math.max(now, prevRemAt + 1);
    targetProj.items.unshift({
      convId,
      href: buildConversationHref(convId),
      title: cleanTitle,
      addedAt: effectiveAddedAt,
    });
    if (state.removedChats) {
      delete state.removedChats[convId];
    }
    targetProj.collapsed = false;
    targetProj.updatedAt = now;
    state.sectionCollapsed = false;
    state.updatedAt = now;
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
      const now = Date.now();
      if (!state.removedChats || typeof state.removedChats !== 'object') {
        state.removedChats = {};
      }
      state.removedChats[id] = Math.max(state.removedChats[id] || 0, now);
      state.updatedAt = now;
      saveProjectState();
      renderProjectsSection(true);
      syncNativeConversationDots(true);
    }
    return changed;
  }

  function exportProjectsJson() {
    const state = ensureProjectStateLoaded();
    const json = JSON.stringify(state, null, 2);
    const emailSlug = sanitizeEmailSlug(getAccountEmail());
    const filename = emailSlug
      ? `gemini-projects.${emailSlug}.json`
      : `gemini-projects-u${getAccountIndex() || '0'}.json`;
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
    const mergedRemovedChats = { ...(state.removedChats || {}) };
    for (const [k, ts] of Object.entries(incoming.removedChats || {})) {
      if (k && Number.isFinite(ts) && ts > 0) {
        mergedRemovedChats[k] = Math.max(mergedRemovedChats[k] || 0, ts);
      }
    }
    const isChatRemoved = (it) => {
      const remAt = mergedRemovedChats[it.convId] || 0;
      return remAt > 0 && remAt >= (Number(it.addedAt) || 0);
    };
    const byName = new Map(state.projects.map((p) => [p.name.toLowerCase(), p]));
    for (const p of incoming.projects) {
      const filteredItems = p.items.filter((it) => !isChatRemoved(it));
      const existing = byName.get(p.name.toLowerCase());
      if (existing) {
        for (const it of filteredItems) {
          const existingItem = existing.items.find((x) => x.convId === it.convId);
          if (!existingItem) {
            existing.items.push(it);
          } else if ((Number(it.addedAt) || 0) > (Number(existingItem.addedAt) || 0)) {
            existingItem.title = it.title || existingItem.title;
            existingItem.href = it.href || existingItem.href;
            existingItem.addedAt = it.addedAt;
          }
        }
      } else {
        const addedProj = { ...p, items: filteredItems };
        state.projects.push(addedProj);
        byName.set(p.name.toLowerCase(), addedProj);
      }
      if (state.deletedProjects) {
        delete state.deletedProjects[p.id];
        delete state.deletedProjects[projectTombstoneNameKey(p.name)];
      }
    }
    state.removedChats = mergedRemovedChats;
    state.projects = deduplicateChatsAcrossProjects(state.projects);
    state.updatedAt = Math.max(Number(state.updatedAt) || 0, Date.now());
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

  function makeProjectIconSvg(iconKey, color, size = 18) {
    const def = PROJECT_ICON_MAP.get(resolveProjectIconKey(iconKey)) || PROJECT_ICONS[0];
    return svg(
      'svg',
      {
        viewBox: '0 0 960 960',
        width: String(size),
        height: String(size),
        fill: color || 'currentColor',
        'aria-hidden': 'true',
      },
      def.paths.map((d) => svg('path', { d }))
    );
  }

  function makeFolderSvg(color, iconKey = 'folder') {
    return makeProjectIconSvg(iconKey, color, 18);
  }

  // Authentic Google Lumi "gemini_chat" 960x960 vector icon (zero font ligature dependency)
  function makeNewChatSvg(size = 15) {
    return svg(
      'svg',
      {
        viewBox: '0 0 960 960',
        width: String(size),
        height: String(size),
        fill: 'currentColor',
        'aria-hidden': 'true',
      },
      NEW_CHAT_ICON_PATHS.map((d) => svg('path', { d }))
    );
  }

  let pendingNewChatProject = null;
  let pendingNewChatWatchId = null;
  const PENDING_NEW_CHAT_KEY = 'gxu_ut_pending_new_chat_proj_v1';
  const PENDING_NEW_CHAT_TTL_MS = 10 * 60 * 1000;

  function collectKnownConversationIds() {
    const ids = new Set();
    const state = ensureProjectStateLoaded();
    for (const proj of state.projects || []) {
      for (const it of proj.items || []) {
        if (it?.convId) ids.add(it.convId);
      }
    }
    const links = Array.from(document.querySelectorAll?.('a[href*="/app/"], [data-conversation-id]') || []);
    for (const el of links) {
      if (projectsSectionEl?.contains?.(el)) continue;
      const cid = normalizeConversationId(el.getAttribute?.('href') || el.getAttribute?.('data-conversation-id') || '');
      if (cid) ids.add(cid);
    }
    return Array.from(ids).slice(0, 200);
  }

  function stopPendingNewChatWatcher() {
    if (pendingNewChatWatchId) {
      clearInterval(pendingNewChatWatchId);
      pendingNewChatWatchId = null;
    }
  }

  function loadPendingNewChatProject() {
    const acct = getAccountIndex();
    if (pendingNewChatProject) {
      if (Date.now() - pendingNewChatProject.at < PENDING_NEW_CHAT_TTL_MS && (!pendingNewChatProject.accountIndex || pendingNewChatProject.accountIndex === acct)) {
        return pendingNewChatProject;
      }
      if (Date.now() - pendingNewChatProject.at >= PENDING_NEW_CHAT_TTL_MS) {
        pendingNewChatProject = null;
      }
    }
    const readRaw = () => {
      try {
        const sRaw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(PENDING_NEW_CHAT_KEY) : null;
        if (sRaw) return sRaw;
      } catch {}
      return safeGetStorage(PENDING_NEW_CHAT_KEY);
    };
    try {
      const raw = readRaw();
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.projectId && Date.now() - Number(parsed.at || 0) < PENDING_NEW_CHAT_TTL_MS) {
        if (parsed.accountIndex && parsed.accountIndex !== acct) return null;
        pendingNewChatProject = parsed;
        return parsed;
      }
      try { sessionStorage?.removeItem?.(PENDING_NEW_CHAT_KEY); } catch {}
      try { if (typeof localStorage !== 'undefined') localStorage.removeItem(PENDING_NEW_CHAT_KEY); } catch {}
    } catch {}
    return null;
  }

  function setPendingNewChatProject(projectId) {
    const cur = getCurrentConversationInfo();
    const payload = projectId
      ? {
          projectId,
          accountIndex: getAccountIndex(),
          fromConvId: cur?.convId || '',
          knownConvIds: collectKnownConversationIds(),
          at: Date.now(),
        }
      : null;
    pendingNewChatProject = payload;
    try {
      if (payload) sessionStorage?.setItem?.(PENDING_NEW_CHAT_KEY, JSON.stringify(payload));
      else sessionStorage?.removeItem?.(PENDING_NEW_CHAT_KEY);
    } catch {}
    try {
      if (payload) safeSetStorage(PENDING_NEW_CHAT_KEY, JSON.stringify(payload));
      else if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') localStorage.removeItem(PENDING_NEW_CHAT_KEY);
      else safeSetStorage(PENDING_NEW_CHAT_KEY, '');
    } catch {}
    if (payload) ensurePendingNewChatWatcher();
    else stopPendingNewChatWatcher();
  }

  function ensurePendingNewChatWatcher() {
    if (pendingNewChatWatchId) return;
    pendingNewChatWatchId = setInterval(() => {
      const pending = loadPendingNewChatProject();
      if (!pending) {
        stopPendingNewChatWatcher();
        return;
      }
      if (location.href !== lastHref) {
        handleUrlTransitionIfNeeded();
      }
      const cur = getCurrentConversationInfo();
      if (cur && maybeAssignPendingNewChat(cur)) {
        stopPendingNewChatWatcher();
      }
    }, 400);
  }

  function findNativeNewChatButton() {
    const acct = getAccountIndex();
    const sideNav = getSideNavRoot() || document;
    const explicit = Array.from(sideNav.querySelectorAll?.('[data-test-id="new-chat-button"] a, [data-test-id="new-chat-button"] button, [data-test-id="new-chat-button"], a[href$="/app"], a[href*="/app?"]') || []);
    const sameAcct = explicit.find((el) => {
      if (projectsSectionEl?.contains?.(el)) return false;
      const href = el.getAttribute?.('href') || '';
      if (href && getAccountIndex(new URL(href, ORIGIN).toString()) !== acct) return false;
      return isElementRendered(el);
    });
    if (sameAcct) return sameAcct.matches?.('a, button') ? sameAcct : (sameAcct.querySelector?.('a, button') || sameAcct);
    const byLabel = Array.from(sideNav.querySelectorAll?.('a, button') || []).find((el) => {
      if (projectsSectionEl?.contains?.(el) || !isElementRendered(el)) return false;
      const aria = String(el.getAttribute?.('aria-label') || '').trim();
      const txt = stripMaterialIconLigatures(el.innerText || el.textContent || '').trim();
      return /^(?:new chat|发起新对话|新对话)$/i.test(aria) || /^(?:new chat|发起新对话|新对话)$/i.test(txt);
    });
    return byLabel || explicit[0] || null;
  }

  function startNewChatInProject(projectId) {
    const state = ensureProjectStateLoaded();
    const targetProj = state.projects.find((p) => p.id === projectId);
    if (targetProj) {
      targetProj.collapsed = false;
      state.sectionCollapsed = false;
      saveProjectState();
    }
    setPendingNewChatProject(projectId);
    const alreadyDraft = !getCurrentConversationInfo();
    if (!alreadyDraft) {
      const nativeNewChat = findNativeNewChatButton();
      if (nativeNewChat && typeof nativeNewChat.click === 'function') {
        nativeNewChat.click();
      } else {
        const targetUrl = new URL(getAccountPrefix(getAccountIndex()) + '/app', ORIGIN).toString();
        if (typeof location.assign === 'function') location.assign(targetUrl);
      }
    } else {
      const editor = findComposerEditor?.();
      editor?.focus?.();
    }
    renderProjectsSection(true);
  }

  let assigningPendingNewChat = false;
  function maybeAssignPendingNewChat(currentConv) {
    if (assigningPendingNewChat) return false;
    const pending = loadPendingNewChatProject();
    if (!pending || !currentConv?.convId) return false;
    if (pending.fromConvId && currentConv.convId === pending.fromConvId) return false;
    if (Array.isArray(pending.knownConvIds) && pending.knownConvIds.includes(currentConv.convId)) return false;
    const state = ensureProjectStateLoaded();
    if (!state.projects.some((p) => p.id === pending.projectId)) {
      setPendingNewChatProject(null);
      return false;
    }
    assigningPendingNewChat = true;
    try {
      setPendingNewChatProject(null);
      const ok = assignConversationToProject(pending.projectId, currentConv);
    if (ok) {
      setTimeout(() => { syncProjectTitlesFromDom(); renderProjectsSection(false); }, 2500);
        setTimeout(() => { syncProjectTitlesFromDom(); renderProjectsSection(false); }, 6000);
      }
      return ok;
    } finally {
      assigningPendingNewChat = false;
    }
  }



  const LUMI_UI_ICON_PATHS = {
    add: ['M450 510H230q-12.75 0-21.37-8.63-8.63-8.63-8.63-21.38 0-12.76 8.63-21.37Q217.25 450 230 450h220V230q0-12.75 8.63-21.37 8.63-8.63 21.38-8.63 12.76 0 21.37 8.63Q510 217.25 510 230v220h220q12.75 0 21.37 8.63 8.63 8.63 8.63 21.38 0 12.76-8.63 21.37Q742.75 510 730 510H510v220q0 12.75-8.63 21.37-8.63 8.63-21.38 8.63-12.76 0-21.37-8.63Q450 742.75 450 730V510Z'],
    chevron_down: ['M480 592.31q-6 0-11.23-2.12-5.23-2.11-9.85-6.73L275.08 399.62q-8.92-8.93-8.81-21.19 0.12-12.27 9.42-21.58 9.31-9.31 21.39-9.31 12.07 0 21.38 9.31L480 518.38l161.54-161.53q8.92-8.93 21.19-8.81 12.27 0.11 21.58 9.42 9.31 9.31 9.31 21.39 0 12.07-9.31 21.38L501.08 583.46q-4.62 4.62-9.85 6.73-5.23 2.12-11.23 2.12Z'],
    chevron_right: ['M518.38 480 356.85 318.46q-8.93-8.92-8.81-21.19 0.11-12.27 9.42-21.58 9.31-9.31 21.39-9.31 12.07 0 21.38 9.31l183.85 183.85q4.61 4.61 6.73 9.84 2.11 5.23 2.11 11.23t-2.11 11.23q-2.12 5.23-6.73 9.85L400.23 684.92q-8.92 8.93-21.19 8.81-12.27-0.12-21.58-9.42-9.31-9.31-9.31-21.39 0-12.07 9.31-21.38L518.38 480Z'],
    more_vert: ['M480.23 290q-20.85 0-35.54-14.69T430 239.77q0-20.85 14.69-35.54T480.23 190q20.85 0 35.54 14.69T530.46 240.23q0 20.85-14.69 35.54T480.23 290Zm0 240q-20.85 0-35.54-14.69T430 479.77q0-20.85 14.69-35.54T480.23 430q20.85 0 35.54 14.69T530.46 480.23q0 20.85-14.69 35.54T480.23 530Zm0 240q-20.85 0-35.54-14.69T430 719.77q0-20.85 14.69-35.54T480.23 670q20.85 0 35.54 14.69T530.46 720.23q0 20.85-14.69 35.54T480.23 770Z'],
    more_horiz: ['M240.23 530q-20.85 0-35.54-14.69T190 479.77q0-20.85 14.69-35.54T240.23 430q20.85 0 35.54 14.69T290.46 480.23q0 20.85-14.69 35.54T240.23 530Zm240 0q-20.85 0-35.54-14.69T430 479.77q0-20.85 14.69-35.54T480.23 430q20.85 0 35.54 14.69T530.46 480.23q0 20.85-14.69 35.54T480.23 530Zm240 0q-20.85 0-35.54-14.69T670 479.77q0-20.85 14.69-35.54T720.23 430q20.85 0 35.54 14.69T770.46 480.23q0 20.85-14.69 35.54T720.23 530Z'],
    close: ['M480 522.46 301.23 701.23q-8.92 8.92-21.19 8.92t-21.19-8.92q-8.93-8.92-8.93-21.19t8.93-21.19L437.54 480 258.85 301.23q-8.93-8.92-8.93-21.19t8.93-21.19q8.92-8.93 21.19-8.93t21.19 8.93L480 437.54l178.77-178.69q8.92-8.93 21.19-8.93t21.19 8.93q8.93 8.92 8.93 21.19t-8.93 21.19L522.46 480l178.69 178.85q8.93 8.92 8.93 21.19t-8.93 21.19q-8.92 8.92-21.19 8.92t-21.19-8.92L480 522.46Z'],
    check: ['M382 686.92q-6 0-11.23-2.11-5.23-2.12-9.85-6.73L195.08 512.23q-8.93-8.92-8.62-21.19 0.31-12.27 9.62-21.58 9.3-9.31 21.38-9.31 12.08 0 21.39 9.31L382 612.62l339.15-339.16q8.93-8.92 21.39-8.92t21.38 8.92q8.93 8.93 8.93 21.39t-8.93 21.38L403.08 678.08q-4.62 4.61-9.85 6.73-5.23 2.11-11.23 2.11Z'],
    undo: ['M290 760q-12.75 0-21.37-8.63-8.63-8.63-8.63-21.38 0-12.76 8.63-21.37Q277.25 700 290 700h278.46q69.85 0 118.77-46.15Q736.15 607.69 736.15 538.46t-48.92-115.38Q638.31 376.92 568.46 376.92H274.92l84.31 84.31q8.92 8.92 8.81 21.08-0.12 12.15-9.42 21.46-9.31 8.69-21.19 8.69-11.89 0-21.2-8.69L180.92 368.46q-5.61-5.61-7.92-11.84-2.31-6.23-2.31-13.47 0-7.23 2.31-13.46 2.31-6.23 7.92-11.84l135.31-135.31q8.92-8.93 21.08-8.81 12.15 0.11 21.46 9.42 8.69 9.31 8.69 21.19 0 11.89-8.69 21.2l-83.85 83.84h293.54q94.62 0 161.16 63.66 66.53 63.65 66.53 155.42 0 91.77-66.53 155.89Q663.08 760 568.46 760H290Z'],
    edit: ['M200 760h50.46l409.46-409.46-50.46-50.46L200 709.54V760Zm-30 60q-12.75 0-21.37-8.63-8.63-8.63-8.63-21.37v-92.15q0-12.16 4.62-23.35 4.61-11.19 13.07-19.65L656.62 156.31q9.3-8.69 20.69-12.5 11.38-3.81 23.08-3.81 11.69 0 23.26 4.19 11.58 4.19 20.5 13.12l59.54 60.15q9.31 8.69 13.31 20.08 4 11.38 4 23.08 0 12.07-3.81 23.46-3.81 11.38-12.5 20.69L306.15 802.31q-8.46 8.46-19.65 13.07Q275.31 820 263.15 820H170Zm566.15-566.15-25.23-24.62 50.46 50.46-25.23-25.84Z'],
    share: ['M680 880q-50 0-85-35t-35-85q0-11 2-23.5T566 716L360 596q-18 18-41.5 29T280 600q-50 0-85-35t-35-85q0-50 35-85t85-35q26 0 49.5 11T360 364l206-120q-3-10-4.5-20.5T560 200q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35q-26 0-49.5-11T600 296L394 416q3 10 4.5 20.5T400 480q0 11-2 23.5T394 544l206 120q18-18 41.5-29T680 640q50 0 85 35t35 85q0 50-35 85t-85 35Zm0-600q25 0 42.5-17.5T740 200q0-25-17.5-42.5T680 140q-25 0-42.5 17.5T620 200q0 25 17.5 42.5T680 260ZM280 540q25 0 42.5-17.5T340 480q0-25-17.5-42.5T280 420q-25 0-42.5 17.5T220 480q0 25 17.5 42.5T280 540Zm400 280q25 0 42.5-17.5T740 760q0-25-17.5-42.5T680 700q-25 0-42.5 17.5T620 760q0 25 17.5 42.5T680 820Z'],
    keep: ['m640 480 80 80v80H510v240l-30 30-30-30V640H240v-80l80-80v-280h-40v-60h400v60h-40v280Zm-316 100h312l-56-56v-324H380v324l-56 56Zm156 0Z'],
    delete: ['M292.31 820q-29.92 0-51.12-21.19Q220 777.61 220 747.69V240h-20q-12.75 0-21.37-8.63-8.63-8.63-8.63-21.38 0-12.76 8.63-21.37Q187.25 180 200 180h150v-27.69q0-14.46 10.08-24.54Q370.15 117.69 384.62 117.69h190.76q14.47 0 24.54 10.08Q610 137.85 610 152.31V180h150q12.75 0 21.37 8.63 8.63 8.63 8.63 21.38 0 12.76-8.63 21.37Q772.75 240 760 240h-20v507.69q0 29.92-21.19 51.12Q697.61 820 667.69 820H292.31ZM680 240H280v507.69q0 5.39 3.46 8.85t8.85 3.46h375.38q5.39 0 8.85-3.46t3.46-8.85V240ZM386.15 670q12.77 0 21.39-8.62 8.61-8.61 8.61-21.38V350q0-12.77-8.61-21.38-8.62-8.62-21.39-8.62-12.76 0-21.38 8.62-8.62 8.61-8.62 21.38v290q0 12.77 8.62 21.38 8.62 8.62 21.38 8.62Zm187.7 0q12.76 0 21.38-8.62 8.62-8.61 8.62-21.38V350q0-12.77-8.62-21.38-8.62-8.62-21.38-8.62-12.77 0-21.39 8.62-8.61 8.61-8.61 21.38v290q0 12.77 8.61 21.38 8.62 8.62 21.39 8.62ZM280 240v520-520Z'],
    sidebar: ['M212.31 800q-29.92 0-51.12-21.19Q140 757.61 140 727.69v-495.38q0-29.92 21.19-51.12Q182.39 160 212.31 160h535.38q29.92 0 51.12 21.19Q820 202.39 820 232.31v495.38q0 29.92-21.19 51.12Q777.61 800 747.69 800H212.31ZM340 740V220H212.31q-5.39 0-8.85 3.46t-3.46 8.85v495.38q0 5.39 3.46 8.85t8.85 3.46H340Zm60 0h347.69q5.39 0 8.85-3.46t3.46-8.85v-495.38q0-5.39-3.46-8.85t-8.85-3.46H400v520Z'],
    download: ['M480 623.08q-6 0-11.23-2.12-5.23-2.11-9.85-6.73L315.08 470.38q-8.93-8.92-8.81-21.19 0.12-12.27 9.42-21.58 9.31-9.31 21.39-9.31 12.07 0 21.38 9.31L450 519.15V190q0-12.75 8.63-21.37 8.63-8.63 21.38-8.63 12.76 0 21.37 8.63Q510 177.25 510 190v329.15l91.54-91.54q8.92-8.92 21.19-8.81 12.27 0.12 21.58 9.43 9.31 9.3 9.31 21.38t-9.31 21.38L501.08 614.23q-4.62 4.62-9.85 6.73-5.23 2.12-11.23 2.12ZM252.31 800q-29.92 0-51.12-21.19Q180 757.61 180 727.69V630q0-12.75 8.63-21.37 8.63-8.63 21.38-8.63 12.76 0 21.37 8.63Q240 617.25 240 630v97.69q0 5.39 3.46 8.85t8.85 3.46h455.38q5.39 0 8.85-3.46t3.46-8.85V630q0-12.75 8.63-21.37 8.63-8.63 21.38-8.63 12.76 0 21.37 8.63Q780 617.25 780 630v97.69q0 29.92-21.19 51.12Q737.61 800 707.69 800H252.31Z'],
    upload: ['M450 630V300.85l-91.54 91.53q-8.92 8.93-21.19 8.81-12.27-0.11-21.58-9.42-9.31-9.31-9.31-21.39 0-12.07 9.31-21.38l143.23-143.23q4.62-4.62 9.85-6.73 5.23-2.12 11.23-2.12t11.23 2.12q5.23 2.11 9.85 6.73l143.84 143.85q8.93 8.92 8.81 21.19-0.11 12.27-9.42 21.58-9.31 9.31-21.39 9.31-12.07 0-21.38-9.31L510 300.85V630q0 12.75-8.63 21.37-8.63 8.63-21.38 8.63-12.76 0-21.37-8.63Q450 642.75 450 630ZM252.31 800q-29.92 0-51.12-21.19Q180 757.61 180 727.69V630q0-12.75 8.63-21.37 8.63-8.63 21.38-8.63 12.76 0 21.37 8.63Q240 617.25 240 630v97.69q0 5.39 3.46 8.85t8.85 3.46h455.38q5.39 0 8.85-3.46t3.46-8.85V630q0-12.75 8.63-21.37 8.63-8.63 21.38-8.63 12.76 0 21.37 8.63Q780 617.25 780 630v97.69q0 29.92-21.19 51.12Q737.61 800 707.69 800H252.31Z'],
  };

  function makeLumiUiSvg(kind, size = 20, extraAttrs = {}) {
    const paths = LUMI_UI_ICON_PATHS[kind] || LUMI_UI_ICON_PATHS.add;
    return svg(
      'svg',
      {
        viewBox: '0 0 960 960',
        width: String(size),
        height: String(size),
        fill: 'currentColor',
        'aria-hidden': 'true',
        ...extraAttrs,
      },
      paths.map((d) => svg('path', { d }))
    );
  }

  function makeChevronSvg() {
    return makeLumiUiSvg('chevron_down', 16, { class: 'gxu-proj-chevron' });
  }

  function makePlusSvg(size = 20) {
    return makeLumiUiSvg('add', size);
  }

  function makeDotsSvg(size = 18) {
    return makeLumiUiSvg('more_horiz', size);
  }

  function makeMoreVertSvg(size = 18) {
    return makeLumiUiSvg('more_vert', size);
  }

  function makeCloseSvg(size = 15) {
    return makeLumiUiSvg('close', size);
  }

  function findNativeConversationLink(convId) {
    const id = normalizeConversationId(convId);
    if (!id) return null;
    const byAttr = Array.from(
      document.querySelectorAll?.(
        'bard-sidenav [data-conversation-id], side-navigation-v2 [data-conversation-id], aside[data-test-id="side-nav"] [data-conversation-id], aside [data-conversation-id], nav [data-conversation-id]'
      ) || []
    ).find((el) => !projectsSectionEl?.contains?.(el) && !el.closest?.('#gxu-projects-section') && normalizeConversationId(el.getAttribute?.('data-conversation-id') || '') === id);
    if (byAttr) {
      return byAttr.matches?.('a, button') ? byAttr : (byAttr.querySelector?.('a, button') || byAttr);
    }
    const links = Array.from(
      document.querySelectorAll?.(
        'aside[data-test-id="side-nav"] a[href*="/app/"], sidenav-island-host a[href*="/app/"], bard-sidenav a[href*="/app/"], side-navigation-v2 a[href*="/app/"], conversations-list a[href*="/app/"], aside a[href*="/app/"], nav a[href*="/app/"]'
      ) || []
    );
    return (
      links.find((a) => {
        if (projectsSectionEl?.contains?.(a) || a.closest?.('#gxu-projects-section') || a.classList?.contains?.('gxu-proj-chat-link')) return false;
        const href = a.getAttribute?.('href') || '';
        return normalizeConversationId(href) === id;
      }) || null
    );
  }

  let pendingOpenNativeMenuForConv = null;

  function queryRowMenuButton(row, excludeEl) {
    if (!row) return null;
    const sel = 'button.mat-mdc-menu-trigger, button[aria-haspopup="menu"], button[aria-expanded], button[data-test-id*="menu"], button[data-test-id*="action"], button[aria-label*="More"], button[aria-label*="menu"], button[aria-label*="更多"], button[aria-label*="选项"], button[aria-label*="操作"], button.mat-mdc-icon-button';
    const direct = Array.from(row.querySelectorAll?.(sel) || []).find((b) => b !== excludeEl);
    if (direct) return direct;
    const btns = Array.from(row.querySelectorAll?.('button') || []).filter((b) => b !== excludeEl);
    return btns.find((b) => Boolean(b.querySelector?.('mat-icon[fonticon="more_vert"], svg'))) || btns[btns.length - 1] || null;
  }

  function findNativeConversationRow(convId) {
    const id = normalizeConversationId(convId);
    if (!id) return null;
    const byAttr = Array.from(
      document.querySelectorAll?.(
        'bard-sidenav [data-conversation-id], side-navigation-v2 [data-conversation-id], aside[data-test-id="side-nav"] [data-conversation-id], gem-nav-list-item[data-conversation-id], aside [data-conversation-id], nav [data-conversation-id]'
      ) || []
    ).find((el) => !projectsSectionEl?.contains?.(el) && !el.closest?.('#gxu-projects-section') && normalizeConversationId(el.getAttribute?.('data-conversation-id') || '') === id);
    const link = byAttr || findNativeConversationLink(id);
    if (!link) return null;
    const container = link.closest?.('.conversation-items-container, gem-nav-list-item, li');
    if (container && queryRowMenuButton(container, link)) return container;
    const explicit = link.closest?.('gem-nav-list-item, [data-test-id="conversation"], li');
    if (explicit && queryRowMenuButton(explicit, link)) return explicit;
    let cur = link.parentElement;
    let best = container || (explicit && explicit !== link ? explicit : null) || cur || link;
    for (let depth = 0; cur && depth < 5; depth++) {
      const tag = (cur.tagName || '').toUpperCase();
      if (tag === 'ASIDE' || tag === 'NAV' || tag === 'UL' || tag === 'OL' || tag === 'SECTION' || tag === 'BODY') break;
      const linkCount = cur.querySelectorAll?.('a[href*="/app/"], [data-conversation-id]').length || 0;
      if (linkCount > 1) break;
      best = cur;
      if (queryRowMenuButton(cur, link)) return cur;
      cur = cur.parentElement;
    }
    return best;
  }

  function findNativeConversationMenuButton(convId) {
    const row = findNativeConversationRow(convId);
    if (!row) return null;
    const link = findNativeConversationLink(convId);
    return queryRowMenuButton(row, link);
  }

  function findTopBarConversationMenuButton() {
    // Only legacy Angular exposes a genuine top-bar conversation-actions button (Share/Pin/Rename/Delete).
    // On React/Base-UI Island, top-right header/menu buttons are Export/Legal menus or Task Progress drawers
    // and must NEVER be clicked as a substitute for a sidebar conversation actions menu.
    const direct = document.querySelector?.(
      'button[data-test-id="conversation-actions-menu-icon-button"]'
    );
    if (direct) {
      const r = direct.getBoundingClientRect?.();
      if (!r || (r.width > 0 && r.height > 0)) return direct;
    }
    return null;
  }

  function repositionNativeMenuOverlay(menuEl, anchorRect) {
    if (!menuEl || !anchorRect) return;
    const portal = menuEl.closest?.('[data-base-ui-portal]');
    const cdkPane = menuEl.closest?.('.cdk-overlay-pane');
    const box = cdkPane?.parentElement?.classList?.contains?.('cdk-overlay-connected-position-bounding-box') ? cdkPane.parentElement : null;
    const rect = menuEl.getBoundingClientRect?.();
    const mw = (rect && rect.width > 0) ? rect.width : 210;
    const mh = (rect && rect.height > 0) ? rect.height : 260;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const left = Math.max(8, Math.min(vw - mw - 8, Math.round(anchorRect.right + 4)));
    const top = Math.max(8, Math.min(vh - mh - 8, Math.round(anchorRect.top)));
    if (box) {
      box.style.setProperty?.('--gxu-menu-left', left + 'px');
      box.style.setProperty?.('--gxu-menu-top', top + 'px');
      box.classList?.add?.('gxu-native-menu-anchor-box');
      box.style.inset = top + 'px auto auto ' + left + 'px';
      box.style.width = 'auto';
      box.style.height = 'auto';
      box.style.alignItems = 'flex-start';
      box.style.justifyContent = 'flex-start';
    } else if (portal) {
      let pos = menuEl.parentElement;
      while (pos && pos !== portal) {
        const st = pos.style;
        if (st && (st.position === 'fixed' || (st.transform && st.transform.includes('translate')))) break;
        pos = pos.parentElement;
      }
      const target = (pos && pos !== portal) ? pos : (menuEl.parentElement || menuEl);
      target.style.position = 'fixed';
      target.style.transform = 'none';
      target.style.inset = 'auto';
      target.style.left = left + 'px';
      target.style.top = top + 'px';
    } else if (cdkPane) {
      cdkPane.style.position = 'fixed';
      cdkPane.style.left = left + 'px';
      cdkPane.style.top = top + 'px';
    } else if (menuEl.parentElement) {
      menuEl.parentElement.style.position = 'fixed';
      menuEl.parentElement.style.left = left + 'px';
      menuEl.parentElement.style.top = top + 'px';
    }
    menuEl.style.transformOrigin = 'left top';
  }

  let clearActiveNativeMenuWatch = null;

  function clickNativeMenuAction(menuEl, actionKey) {
    if (!menuEl || !actionKey) return false;
    const matchers = {
      share: /share|分享|共享/i,
      pin: /pin|置顶|固定/i,
      rename: /rename|重命名/i,
      delete: /delete|删除|刪除/i,
    };
    const rx = matchers[actionKey];
    if (!rx) return false;
    const items = Array.from(menuEl.querySelectorAll?.('button, [role="menuitem"], a') || []);
    const hit = items.find((el) => el.id !== 'gxu-menu-project-item' && el.id !== 'gxu-menu-project-remove' && el.id !== 'gxu-menu-ai-rename' && rx.test(menuItemLabel(el)));
    if (hit && typeof hit.click === 'function') {
      hit.click();
      return true;
    }
    return false;
  }

  function triggerNativeMenuAtAnchor(nativeBtn, convInfo, anchorBtn, chatRow, autoAction) {
    closeProjectPopups();
    lastSidebarMenuConv = { info: convInfo, at: Date.now() };
    const anchorRect = anchorBtn?.getBoundingClientRect?.();
    if (chatRow) chatRow.setAttribute('data-menu-open', 'true');
    nativeBtn.click();
    let frames = 0;
    const attach = () => {
      const menu = Array.from(
        document.querySelectorAll?.('.mat-mdc-menu-panel.conversation-actions-menu, .mat-mdc-menu-panel, [data-base-ui-portal] [role="menu"], [role="menu"]') || []
      ).find((m) => !isOwnNode(m));
      if (menu && !isOwnNode(menu)) {
        if (autoAction) {
          chatRow?.removeAttribute?.('data-menu-open');
          if (clickNativeMenuAction(menu, autoAction)) return;
        }
        syncMenuProjectItem();
        repositionNativeMenuOverlay(menu, anchorRect);
        const settleTimer = setTimeout(() => {
          if (menu.isConnected) {
            syncMenuProjectItem();
            repositionNativeMenuOverlay(menu, anchorBtn?.getBoundingClientRect?.() || anchorRect);
          }
        }, 70);
        const watchClose = setInterval(() => {
          if (!menu.isConnected) clearWatch();
        }, 120);
        const expireTimer = setTimeout(() => clearWatch(), 30000);
        const clearWatch = () => {
          clearTimeout(settleTimer);
          clearInterval(watchClose);
          clearTimeout(expireTimer);
          chatRow?.removeAttribute?.('data-menu-open');
          if (clearActiveNativeMenuWatch === clearWatch) clearActiveNativeMenuWatch = null;
        };
        clearActiveNativeMenuWatch = clearWatch;
        return;
      }
      if (++frames < 24) requestAnimationFrame(attach);
      else chatRow?.removeAttribute?.('data-menu-open');
    };
    requestAnimationFrame(attach);
  }

  let pendingNativeDeleteCleanup = null;

  function armNativeDeleteConfirmWatcher(convId) {
    const id = normalizeConversationId(convId);
    if (!id) return;
    if (pendingNativeDeleteCleanup) {
      pendingNativeDeleteCleanup();
      pendingNativeDeleteCleanup = null;
    }
    const expiresAt = Date.now() + 20000;
    const onDocClick = (e) => {
      if (Date.now() > expiresAt) {
        cleanup();
        return;
      }
      const btn = e.target?.closest?.('button, [role="button"]');
      if (!btn) return;
      const inDialog = Boolean(btn.closest?.('[role="dialog"], [role="alertdialog"], mat-dialog-container, .mdc-dialog'));
      if (!inDialog) return;
      const label = menuItemLabel(btn);
      if (/^(?:delete|删除|刪除)$/i.test(label) || (MENU_DELETE_RE.test(label) && !/cancel|取消/i.test(label))) {
        cleanup();
        setTimeout(() => removeConversationFromProjects(id), 120);
      } else if (/cancel|取消/i.test(label)) {
        cleanup();
      }
    };
    const timer = setTimeout(() => cleanup(), 20500);
    const cleanup = () => {
      clearTimeout(timer);
      document.removeEventListener?.('click', onDocClick, true);
      if (pendingNativeDeleteCleanup === cleanup) pendingNativeDeleteCleanup = null;
    };
    pendingNativeDeleteCleanup = cleanup;
    document.addEventListener?.('click', onDocClick, true);
  }

  function findSidebarScrollContainer() {
    let cur = projectsSectionEl?.parentElement || null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (isScrollContainerEl(cur) || ((cur.scrollHeight || 0) > (cur.clientHeight || 0) + 8)) {
        return cur;
      }
      cur = cur.parentElement;
    }
    const sideNav =
      document.querySelector?.('aside[data-test-id="side-nav"]') ||
      document.querySelector?.('sidenav-island-host') ||
      document.querySelector?.('bard-sidenav') ||
      document.querySelector?.('side-navigation-v2');
    if (sideNav) {
      const known = sideNav.querySelector?.('infinite-scroller, .chat-history-list');
      if (known) return known;
      const all = Array.from(sideNav.querySelectorAll?.('div, nav, section') || []);
      const hit = all.find(
        (el) => !projectsSectionEl?.contains?.(el) && (isScrollContainerEl(el) || (el.scrollHeight || 0) > (el.clientHeight || 0) + 8)
      );
      if (hit) return hit;
    }
    return null;
  }

  async function revealNativeRowMenuButton(convId) {
    const direct = findNativeConversationMenuButton(convId);
    if (direct) return direct;
    const row = findNativeConversationRow(convId);
    if (!row) return null;
    try {
      const link = findNativeConversationLink(convId);
      for (const t of [row, link].filter(Boolean)) {
        if (typeof PointerEvent === 'function') {
          t.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
          t.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' }));
          t.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse' }));
        }
        if (typeof MouseEvent === 'function') {
          t.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
          t.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
        }
      }
    } catch {}
    for (let i = 0; i < 6; i++) {
      await waitMs(25);
      const revealed = findNativeConversationMenuButton(convId);
      if (revealed) return revealed;
    }
    return null;
  }

  let deferredActionInFlight = false;

  async function dispatchDeferredNativeAction(convInfo, actionKey) {
    closeProjectPopups();
    if (!convInfo?.convId) return;
    if (actionKey === 'delete') armNativeDeleteConfirmWatcher(convInfo.convId);

    const immediateBtn = await revealNativeRowMenuButton(convInfo.convId);
    if (immediateBtn) {
      triggerNativeMenuAtAnchor(immediateBtn, convInfo, null, null, actionKey);
      return;
    }

    if (deferredActionInFlight) return;
    const scroller = findSidebarScrollContainer();
    if (!scroller) {
      showCompanionToast(
        uiText('Scroll sidebar to load this chat first', '请先向下滚动侧边栏加载该会话'),
        { durationMs: 2600 }
      );
      return;
    }

    deferredActionInFlight = true;
    const origScrollTop = Number(scroller.scrollTop) || 0;
    showCompanionToast(
      uiText('Locating chat in sidebar…', '正在侧边栏历史中定位会话…'),
      { durationMs: 4000 }
    );

    let foundRow = null;
    try {
      let stalled = 0;
      const countNativeRows = () =>
        document.querySelectorAll?.(
          'aside[data-test-id="side-nav"] a[href*="/app/"], sidenav-island-host a[href*="/app/"], bard-sidenav a[href*="/app/"], [data-conversation-id]'
        ).length || 0;

      for (let step = 0; step < 24; step++) {
        foundRow = findNativeConversationRow(convInfo.convId);
        if (foundRow) break;
        const prevHeight = Number(scroller.scrollHeight) || 0;
        const prevCount = countNativeRows();
        scroller.scrollTop = prevHeight;
        try {
          if (typeof Event === 'function') scroller.dispatchEvent?.(new Event('scroll'));
        } catch {}

        for (let tick = 0; tick < 4; tick++) {
          await waitMs(80);
          foundRow = findNativeConversationRow(convInfo.convId);
          if (foundRow) break;
        }
        if (foundRow) break;

        const nextHeight = Number(scroller.scrollHeight) || 0;
        const nextCount = countNativeRows();
        if (nextHeight <= prevHeight && nextCount <= prevCount) {
          stalled++;
          if (stalled >= 3) break;
        } else {
          stalled = 0;
        }
      }

      if (foundRow) {
        try { foundRow.scrollIntoView?.({ block: 'center' }); } catch {}
        await waitMs(30);
        const btn = await revealNativeRowMenuButton(convInfo.convId);
        if (btn) {
          triggerNativeMenuAtAnchor(btn, convInfo, null, null, actionKey);
          setTimeout(() => {
            try { scroller.scrollTop = origScrollTop; } catch {}
          }, 260);
          return;
        }
      }

      try { scroller.scrollTop = origScrollTop; } catch {}
      if (actionKey === 'delete') {
        removeConversationFromProjects(convInfo.convId);
        showCompanionToast(
          uiText('Chat not in history — removed from project', '该会话已不在历史记录中，已从项目移除'),
          { durationMs: 2800 }
        );
      } else {
        showCompanionToast(
          uiText('Chat not found in sidebar history', '未在侧边栏历史中找到该会话'),
          { durationMs: 2600 }
        );
      }
    } finally {
      deferredActionInFlight = false;
    }
  }

  function openProjectChatOverflowFallback(proj, item, anchorBtn) {
    ensureProjectFloatingDOM();
    closeProjectPopups();
    clearChildren(projectActionsMenuEl);
    projectActionsMenuEl.setAttribute('data-native-chat-menu', 'true');
    const convInfo = { convId: item.convId, href: buildConversationHref(item.convId), title: item.title };
    const anchorRect = anchorBtn?.getBoundingClientRect?.() || { left: 220, right: 248, top: 200, bottom: 228 };

    const addNativeProxy = (iconKind, enLabel, zhLabel, actionKey) => {
      const btn = h('button', { type: 'button', className: 'gxu-fm-item', role: 'menuitem' }, [
        makeLumiUiSvg(iconKind, 18),
        h('span', { className: 'gxu-fm-label', textContent: uiText(enLabel, zhLabel) }),
      ]);
      btn.addEventListener('mouseenter', () => scheduleProjectSubmenuClose(80));
      btn.addEventListener('click', () => dispatchDeferredNativeAction(convInfo, actionKey));
      projectActionsMenuEl.appendChild(btn);
    };

    addNativeProxy('share', 'Share', '分享', 'share');
    addNativeProxy('keep', 'Pin', '置顶', 'pin');
    addNativeProxy('edit', 'Rename', '重命名', 'rename');

    const aiRenameBtn = h('button', { type: 'button', className: 'gxu-fm-item', role: 'menuitem' }, [
      makeProjectIconSvg('sparkle', 'currentColor', 18),
      h('span', { className: 'gxu-fm-label', textContent: uiText('AI Rename', 'AI 重命名') }),
    ]);
    aiRenameBtn.addEventListener('mouseenter', () => scheduleProjectSubmenuClose(80));
    aiRenameBtn.addEventListener('click', () => {
      closeProjectPopups();
      const cfg = loadAutoRenameConfig();
      if (!String(cfg.apiKey || '').trim()) {
        openAutoRenameModal();
        return;
      }
      runAiRenameForConversation(convInfo.convId, { force: true, fallbackTitle: convInfo.title });
    });
    projectActionsMenuEl.appendChild(aiRenameBtn);

    const moveProjBtn = h('button', { type: 'button', className: 'gxu-fm-item', role: 'menuitem' }, [
      makeProjectIconSvg('folder', 'currentColor', 18),
      h('span', { className: 'gxu-fm-label', textContent: uiText('Add to project', '添加到项目') }),
      h('span', { className: 'gxu-submenu-arrow', 'aria-hidden': 'true' }, [makeLumiUiSvg('chevron_right', 14)]),
    ]);
    const openSubPicker = () => {
      cancelProjectSubmenuClose();
      const btnRect = moveProjBtn.getBoundingClientRect?.() || anchorRect;
      const menuRect = projectActionsMenuEl.getBoundingClientRect?.();
      const subAnchor = btnRect && btnRect.width > 0
        ? {
            left: menuRect ? menuRect.left : btnRect.left,
            right: menuRect ? menuRect.right : btnRect.right,
            top: btnRect.top,
            bottom: btnRect.bottom,
          }
        : anchorRect;
      openProjectPickerForConversation(convInfo, subAnchor, { submenu: true, hostMenu: projectActionsMenuEl });
    };
    moveProjBtn.addEventListener('mouseenter', openSubPicker);
    moveProjBtn.addEventListener('mouseleave', () => scheduleProjectSubmenuClose(160));
    moveProjBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openSubPicker();
    });
    projectActionsMenuEl.appendChild(moveProjBtn);

    const removeBtn = h('button', { type: 'button', className: 'gxu-fm-item', role: 'menuitem' }, [
      makeLumiUiSvg('undo', 18),
      h('span', { className: 'gxu-fm-label', textContent: uiText('Remove from ' + proj.name, '从「' + proj.name + '」移除') }),
    ]);
    removeBtn.addEventListener('mouseenter', () => scheduleProjectSubmenuClose(80));
    removeBtn.addEventListener('click', () => {
      removeConversationFromProjects(item.convId);
      closeProjectPopups();
    });
    projectActionsMenuEl.appendChild(removeBtn);

    addNativeProxy('delete', 'Delete', '删除', 'delete');

    projectActionsMenuEl.setAttribute('data-open', 'true');
    positionFloatingMenu(projectActionsMenuEl, anchorRect);
  }

  function openProjectChatNativeMenu(proj, item, anchorBtn, chatRow) {
    const convInfo = { convId: item.convId, href: buildConversationHref(item.convId), title: item.title };
    const nativeBtn = findNativeConversationMenuButton(item.convId);
    if (nativeBtn) {
      triggerNativeMenuAtAnchor(nativeBtn, convInfo, anchorBtn, chatRow);
      return true;
    }
    const nativeRow = findNativeConversationRow(item.convId);
    if (nativeRow && (typeof PointerEvent === 'function' || typeof MouseEvent === 'function')) {
      try {
        const link = findNativeConversationLink(item.convId);
        for (const t of [nativeRow, link].filter(Boolean)) {
          if (typeof PointerEvent === 'function') {
            t.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
            t.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' }));
            t.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse' }));
          }
          if (typeof MouseEvent === 'function') {
            t.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            t.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
          }
        }
      } catch {}
      let tries = 0;
      const waitBtn = () => {
        const revealed = findNativeConversationMenuButton(item.convId);
        if (revealed) {
          triggerNativeMenuAtAnchor(revealed, convInfo, anchorBtn, chatRow);
          return;
        }
        if (++tries < 8) { requestAnimationFrame(waitBtn); return; }
        openProjectChatOverflowFallback(proj, item, anchorBtn);
      };
      requestAnimationFrame(waitBtn);
      return true;
    }
    openProjectChatOverflowFallback(proj, item, anchorBtn);
    return false;
  }

  function consumePendingOpenNativeMenu() {
    const pending = pendingOpenNativeMenuForConv;
    if (!pending) return;
    if (Date.now() - pending.at > 12000) { pendingOpenNativeMenuForConv = null; return; }
    const cur = getCurrentConversationInfo();
    if (!cur || cur.convId !== pending.convId) return;
    const triggerBtn = findNativeConversationMenuButton(pending.convId) || findTopBarConversationMenuButton();
    if (!triggerBtn) return;
    pendingOpenNativeMenuForConv = null;
    if (pending.action) {
      triggerNativeMenuAtAnchor(triggerBtn, pending.info, null, null, pending.action);
      return;
    }
    const row = projectsSectionEl?.querySelector?.('.gxu-proj-chat-row[data-conv-id="' + pending.convId + '"]');
    const btn = row?.querySelector?.('.gxu-proj-chat-more');
    if (btn) triggerNativeMenuAtAnchor(triggerBtn, pending.info, btn, row);
    else { lastSidebarMenuConv = { info: pending.info, at: Date.now() }; triggerBtn.click(); }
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
    if (clearActiveNativeMenuWatch) clearActiveNativeMenuWatch();
    cancelProjectSubmenuClose();
    projectSubmenuHostMenu = null;
    if (projectPickerEl) {
      projectPickerEl.setAttribute('data-open', 'false');
      projectPickerEl.removeAttribute('data-submenu');
    }
    if (projectActionsMenuEl) {
      projectActionsMenuEl.setAttribute('data-open', 'false');
      projectActionsMenuEl.removeAttribute('data-native-chat-menu');
    }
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

    const selectedColor = project?.color || PROJECT_COLORS[ensureProjectStateLoaded().projects.length % PROJECT_COLORS.length];
    let selectedIcon = resolveProjectIconKey(project?.icon, project?.iconId);
    const titleText = mode === 'rename' ? uiText('Edit project', '编辑项目') : uiText('New project', '新建项目');

    const input = h('input', {
      type: 'text',
      className: 'gxu-modal-input',
      placeholder: uiText('Project name (e.g. Android, VPS, Serverless)', '项目名称（例如：Android、VPS）'),
      maxlength: '60',
    });
    input.value = project?.name || '';

    let iconDrawerOpen = false;
    const initialDef = PROJECT_ICON_MAP.get(selectedIcon) || PROJECT_ICONS[0];
    const iconTriggerBtn = h('button', {
      type: 'button',
      className: 'gxu-modal-icon-trigger',
      'data-open': 'false',
      title: uiText(`Choose icon (${initialDef.label})`, `选择图标（${initialDef.label}）`),
      'aria-label': uiText('Choose icon', '选择图标'),
    }, [makeProjectIconSvg(selectedIcon, 'currentColor', 20)]);

    const iconCaptionEl = h('div', {
      className: 'gxu-modal-icon-caption',
      textContent: uiText(`Icon · ${initialDef.label}`, `图标 · ${initialDef.label}`),
    });

    const iconDrawerEl = h('div', {
      className: 'gxu-modal-icon-drawer',
      'data-open': 'false',
    });

    const setIconDrawerOpen = (open) => {
      iconDrawerOpen = Boolean(open);
      iconTriggerBtn.setAttribute('data-open', iconDrawerOpen ? 'true' : 'false');
      iconDrawerEl.setAttribute('data-open', iconDrawerOpen ? 'true' : 'false');
    };

    const iconSwatches = [];
    const renderIconSwatches = () => {
      const def = PROJECT_ICON_MAP.get(selectedIcon) || PROJECT_ICONS[0];
      iconCaptionEl.textContent = uiText(`Icon · ${def.label}`, `图标 · ${def.label}`);
      iconTriggerBtn.title = uiText(`Choose icon (${def.label})`, `选择图标（${def.label}）`);
      clearChildren(iconTriggerBtn);
      iconTriggerBtn.appendChild(makeProjectIconSvg(selectedIcon, 'currentColor', 20));
      for (const entry of iconSwatches) {
        entry.btn.setAttribute('data-selected', entry.key === selectedIcon ? 'true' : 'false');
      }
    };

    iconTriggerBtn.addEventListener('click', () => {
      setIconDrawerOpen(!iconDrawerOpen);
    });

    for (const ic of PROJECT_ICONS) {
      const btn = h('button', {
        type: 'button',
        className: 'gxu-icon-swatch',
        'data-icon': ic.key,
        'data-selected': ic.key === selectedIcon ? 'true' : 'false',
        title: ic.label,
        'aria-label': ic.label,
      }, [makeProjectIconSvg(ic.key, 'currentColor', 20)]);
      btn.addEventListener('click', () => {
        selectedIcon = ic.key;
        renderIconSwatches();
        setIconDrawerOpen(false);
        input.focus?.();
      });
      iconSwatches.push({ key: ic.key, btn });
    }

    iconDrawerEl.appendChild(iconCaptionEl);
    iconDrawerEl.appendChild(h('div', { className: 'gxu-modal-icons' }, iconSwatches.map((x) => x.btn)));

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

    const inputRow = h('div', { className: 'gxu-modal-input-row' }, [iconTriggerBtn, input]);

    const card = h('div', { className: 'gxu-modal-card', role: 'dialog', 'aria-modal': 'true' }, [
      h('div', { className: 'gxu-modal-title', textContent: titleText }),
      inputRow,
      iconDrawerEl,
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
    else if (projectActionsMenuEl && hostMenu !== projectActionsMenuEl) {
      projectActionsMenuEl.setAttribute('data-open', 'false');
    }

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
        h('div', { className: 'gxu-fm-head', textContent: uiText('Add to project', '添加到项目') })
      );
    }

    if (state.projects.length === 0) {
      projectPickerEl.appendChild(
        h('div', { className: 'gxu-proj-empty', textContent: uiText('No projects yet', '还没有项目') })
      );
    } else {
      for (const proj of state.projects) {
        const isMember = currentProj?.id === proj.id;
        const itemBtn = h(
          'button',
          {
            type: 'button',
            className: 'gxu-fm-item',
            'data-selected': isMember ? 'true' : 'false',
          },
          [
            makeProjectIconSvg(proj.icon, 'currentColor', 20),
            h('span', { className: 'gxu-fm-label', textContent: proj.name }),
            isMember ? h('span', { className: 'gxu-fm-check' }, [makeLumiUiSvg('check', 18)]) : null,
          ]
        );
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
      const removeBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
        makeLumiUiSvg('undo', 20),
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
      makePlusSvg(20),
      h('span', { className: 'gxu-fm-label', textContent: uiText('New project & move here', '新建项目并移入') }),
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
      makeNewChatSvg(20),
      h('span', { className: 'gxu-fm-label', textContent: uiText('New chat in project', '在此项目中新建对话') }),
    ]);
    newChatMenuBtn.addEventListener('click', () => {
      closeProjectPopups();
      startNewChatInProject(proj.id);
    });
    projectActionsMenuEl.appendChild(newChatMenuBtn);

    const currentConv = getCurrentConversationInfo();
    if (currentConv) {
      const alreadyIn = proj.items.some((it) => it.convId === currentConv.convId);
      const addCurBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
        alreadyIn ? makeLumiUiSvg('undo', 20) : makePlusSvg(20),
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
    }

    const renameBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      makeLumiUiSvg('edit', 20),
      h('span', { className: 'gxu-fm-label', textContent: uiText('Rename & change icon', '重命名与更换图标') }),
    ]);
    renameBtn.addEventListener('click', () => {
      openProjectModal({ mode: 'rename', project: proj });
    });
    projectActionsMenuEl.appendChild(renameBtn);

    projectActionsMenuEl.appendChild(h('div', { className: 'gxu-fm-sep' }));

    const deleteBtn = h('button', { type: 'button', className: 'gxu-fm-item', 'data-danger': 'true' }, [
      makeLumiUiSvg('delete', 20),
      h('span', { className: 'gxu-fm-label', textContent: uiText('Delete', '删除') }),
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

  function openAutoRenameModal() {
    ensureProjectFloatingDOM();
    closeProjectPopups();
    clearChildren(projectModalBackdropEl);

    const cfg = loadAutoRenameConfig();
    const enabledCheckbox = h('input', { type: 'checkbox' });
    enabledCheckbox.checked = Boolean(cfg.enabled);

    const urlInput = h('input', {
      type: 'url',
      className: 'gxu-modal-input',
      placeholder: uiText('Leave empty for Gemini API, or enter OpenAI /v1 URL', '留空直连 Gemini API，或填写 OpenAI /v1 地址'),
      value: cfg.apiUrl,
    });
    const keyInput = h('input', {
      type: 'password',
      className: 'gxu-modal-input',
      placeholder: uiText('API Key (Gemini or OpenAI-compatible)', 'API Key（支持 Gemini 或 OpenAI 兼容接口）'),
      value: cfg.apiKey,
    });
    const modelInput = h('input', {
      type: 'text',
      className: 'gxu-modal-input',
      placeholder: DEFAULT_AUTO_RENAME_MODEL,
      value: cfg.model || DEFAULT_AUTO_RENAME_MODEL,
    });

    const statusEl = h('div', {
      className: 'gxu-webdav-status',
      textContent: uiText(
        'Auto-fixes chats when Gemini copies your first prompt as the title.',
        '当 Gemini 把首条消息原样截断为标题时，自动调用 AI 生成标题并写入服务端。'
      ),
    });

    const closeModal = () => projectModalBackdropEl.setAttribute('data-open', 'false');
    const persistCfg = () =>
      saveAutoRenameConfig({
        enabled: Boolean(enabledCheckbox.checked),
        apiUrl: urlInput.value.trim(),
        apiKey: keyInput.value.trim(),
        model: modelInput.value.trim() || DEFAULT_AUTO_RENAME_MODEL,
      });

    const cancelBtn = h('button', { type: 'button', className: 'gxu-modal-btn', textContent: uiText('Close', '关闭') });
    cancelBtn.addEventListener('click', closeModal);

    const testBtn = h('button', { type: 'button', className: 'gxu-modal-btn', textContent: uiText('Test', '测试') });
    testBtn.addEventListener('click', async () => {
      const next = persistCfg();
      if (!next.apiKey) {
        setLocalizedTextValue(statusEl, uiText('Please enter an API Key first.', '请先填写 API Key。'));
        statusEl.setAttribute('data-error', 'true');
        return;
      }
      setLocalizedTextValue(statusEl, uiText('Testing API…', '正在测试接口…'));
      statusEl.removeAttribute('data-error');
      try {
        const sample = await generateAiConversationTitle(
          next,
          '帮我排查 OnePlus 12 上 Tailscale 无线 ADB 连接超时的问题',
          '请检查 5555 端口监听和 Clash 路由规则。'
        );
        setLocalizedTextValue(statusEl, uiText(`OK → "${sample}"`, `测试成功 →「${sample}」`));
      } catch (err) {
        setLocalizedTextValue(statusEl, uiText(`Failed: ${err?.message || err}`, `测试失败：${err?.message || err}`));
        statusEl.setAttribute('data-error', 'true');
      }
    });

    const saveBtn = h('button', { type: 'button', className: 'gxu-modal-btn', 'data-primary': 'true', textContent: uiText('Save', '保存') });
    saveBtn.addEventListener('click', () => {
      const next = persistCfg();
      if (next.enabled && next.apiKey) {
        scheduleAutoRenameCheck(1000);
      }
      closeModal();
    });

    const card = h('div', { className: 'gxu-modal-card', role: 'dialog', 'aria-modal': 'true' }, [
      h('div', { className: 'gxu-modal-title', textContent: uiText('AI Auto-Rename', 'AI 自动重命名') }),
      h('label', { className: 'gxu-webdav-check' }, [
        enabledCheckbox,
        h('span', { textContent: uiText('Enable AI Auto-Rename', '启用 AI 自动重命名') }),
      ]),
      h('div', { className: 'gxu-webdav-field' }, [
        h('span', { className: 'gxu-webdav-label', textContent: uiText('API URL (optional)', 'API 地址（留空默认 Gemini 官方）') }),
        urlInput,
      ]),
      h('div', { className: 'gxu-webdav-field' }, [
        h('span', { className: 'gxu-webdav-label', textContent: 'API Key' }),
        keyInput,
      ]),
      h('div', { className: 'gxu-webdav-field' }, [
        h('span', { className: 'gxu-webdav-label', textContent: uiText('Model ID', '模型 ID') }),
        modelInput,
      ]),
      statusEl,
      h('div', { className: 'gxu-modal-actions' }, [cancelBtn, testBtn, saveBtn]),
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
      makeLumiUiSvg('sidebar', 20),
      h('span', { className: 'gxu-fm-label', textContent: uiText('Replace Notebooks', '替换笔记本') }),
      replaceOn ? h('span', { className: 'gxu-fm-check' }, [makeLumiUiSvg('check', 18)]) : null,
    ]);
    replaceBtn.addEventListener('click', () => {
      setReplaceNotebooksEnabled(!replaceOn);
      closeProjectPopups();
    });

    const compactNavOn = isCompactTopNavEnabled();
    const compactNavBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      makeProjectIconSvg('extension', 'currentColor', 20),
      h('span', { className: 'gxu-fm-label', textContent: uiText('Compact top menu + Connectors', '折叠顶部菜单 + 连接器') }),
      compactNavOn ? h('span', { className: 'gxu-fm-check' }, [makeLumiUiSvg('check', 18)]) : null,
    ]);
    compactNavBtn.addEventListener('click', () => {
      setCompactTopNavEnabled(!compactNavOn);
      closeProjectPopups();
    });

    const webdavCfg = loadWebDavConfig();
    const webdavBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      makeProjectIconSvg('cloud', 'currentColor', 20),
      h('span', { className: 'gxu-fm-label', textContent: uiText('WebDAV Sync…', 'WebDAV 同步…') }),
    ]);
    webdavBtn.addEventListener('click', () => {
      openWebDavModal();
    });

    const autoRenameOn = hasValidAutoRenameConfig();
    const autoRenameBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      makeProjectIconSvg('sparkle', 'currentColor', 20),
      h('span', { className: 'gxu-fm-label', textContent: uiText('AI Auto-Rename…', 'AI 自动重命名…') }),
      autoRenameOn ? h('span', { className: 'gxu-fm-check' }, [makeLumiUiSvg('check', 18)]) : null,
    ]);
    autoRenameBtn.addEventListener('click', () => {
      openAutoRenameModal();
    });

    const quickMentionOn = isQuickMentionEnabled();
    const quickMentionBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      makeQuickMentionAtSvg(18),
      h('span', { className: 'gxu-fm-label', textContent: uiText('Quick @ tools button', '快捷 @ 工具按钮') }),
      quickMentionOn ? h('span', { className: 'gxu-fm-check' }, [makeLumiUiSvg('check', 18)]) : null,
    ]);
    quickMentionBtn.addEventListener('click', () => {
      setQuickMentionEnabled(!quickMentionOn);
      closeProjectPopups();
    });

    projectActionsMenuEl.appendChild(replaceBtn);
    projectActionsMenuEl.appendChild(compactNavBtn);
    projectActionsMenuEl.appendChild(quickMentionBtn);
    projectActionsMenuEl.appendChild(autoRenameBtn);
    projectActionsMenuEl.appendChild(webdavBtn);
    if (webdavCfg.enabled && webdavCfg.url) {
      const syncNowBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
        makeProjectIconSvg('cloud_sync', 'currentColor', 20),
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
      makeLumiUiSvg('download', 20),
      h('span', { className: 'gxu-fm-label', textContent: uiText('Export projects (JSON)', '导出项目（JSON）') }),
    ]);
    exportBtn.addEventListener('click', () => {
      exportProjectsJson();
      closeProjectPopups();
    });

    const importBtn = h('button', { type: 'button', className: 'gxu-fm-item' }, [
      makeLumiUiSvg('upload', 20),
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

    const menuHeaderBtn = h(
      'button',
      {
        type: 'button',
        className: 'gxu-proj-icon-btn',
        id: 'gxu-proj-backup-btn',
        title: uiText('Projects & WebDAV sync', '项目与 WebDAV 同步'),
      },
      [makeDotsSvg(18)]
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
            menuHeaderBtn,
          ]),
        ]),
        projectsListEl,
      ]
    );

    ensureProjectFloatingDOM();
  }

  function isScrollContainerEl(el) {
    if (!el || typeof getComputedStyle !== 'function') return false;
    try {
      const oy = getComputedStyle(el)?.overflowY || '';
      return oy === 'auto' || oy === 'scroll' || oy === 'overlay';
    } catch {
      return false;
    }
  }

  function isSidebarShellGridEl(el) {
    if (!el) return false;
    const testId = (el.getAttribute?.('data-test-id') || '').toLowerCase();
    if (testId === 'overflow-container') return true;
    const cls = typeof el.className === 'string' ? el.className : '';
    if (/\b(?:overflow-container|sidenav-with-history-container)\b/.test(cls)) return true;
    if (typeof getComputedStyle === 'function') {
      try {
        const cs = getComputedStyle(el);
        if (cs?.display === 'grid' && cs?.overflowY === 'hidden') return true;
      } catch {
        // Ignore
      }
    }
    return false;
  }

  function resolveHrefPathname(rawHref) {
    const raw = (rawHref || '').trim();
    if (!raw) return '';
    try {
      const base = (typeof document !== 'undefined' && document.baseURI && /^https?:/i.test(document.baseURI))
        ? document.baseURI
        : ORIGIN;
      return new URL(raw, base).pathname;
    } catch {
      return raw;
    }
  }

  function containsTopNavItems(el) {
    if (!el) return false;
    if (el.matches?.('.top-action-list, .top-action-list-scrollable, .top-action-list-pinned')) return true;
    if (el.querySelector?.('.top-action-list, .top-action-list-scrollable, [data-test-id="new-chat-button"]')) return true;
    const links = Array.from(el.querySelectorAll?.('a[href], button') || []);
    for (const node of links) {
      if (projectsSectionEl?.contains?.(node)) continue;
      const href = (node.getAttribute?.('href') || '').trim();
      if (href) {
        const p = resolveHrefPathname(href);
        if (/^\/(?:u\/\d+\/)?(?:app|library|images|scheduled|customize|daily-brief|daily_brief|brief|mystuff)(?:\/)?$/i.test(p)) {
          return true;
        }
      }
      const aria = (node.getAttribute?.('aria-label') || '').trim();
      if (/^(?:new chat|发起新对话|新对话)$/i.test(aria)) return true;
      const txt = stripMaterialIconLigatures(node.innerText || node.textContent || '').trim();
      if (/^(?:new chat|发起新对话|新对话)$/i.test(txt)) return true;
    }
    return false;
  }

  function getSectionMountUnit(sec, stopEl) {
    if (!sec) return null;
    let target = sec;
    for (let depth = 0; depth < 5; depth++) {
      const p = target.parentElement;
      if (!p || p === stopEl || p.tagName?.toLowerCase() === 'nav' || p.tagName?.toLowerCase() === 'aside' || p.tagName?.toLowerCase() === 'infinite-scroller') break;
      // Never walk up out of a scrollable container, into a CSS Grid shell, or into a wrapper containing top-nav items!
      if (isScrollContainerEl(p) || isSidebarShellGridEl(p) || containsTopNavItems(p)) break;
      const nonInjectedChildren = Array.from(p.children || []).filter((c) => c !== projectsSectionEl);
      if (nonInjectedChildren.length === 1 && p.parentElement && p.parentElement.tagName?.toLowerCase() !== 'nav' && p.parentElement.tagName?.toLowerCase() !== 'aside') {
        target = p;
      } else {
        break;
      }
    }
    return target;
  }

  function getSideNavRoot() {
    return (
      document.querySelector?.('aside[data-test-id="side-nav"]') ||
      document.querySelector?.('sidenav-island-host') ||
      document.querySelector?.('.sidenav-island-root') ||
      document.querySelector?.('bard-sidenav') ||
      document.querySelector?.('side-navigation-content') ||
      document.querySelector?.('side-navigation-v2') ||
      null
    );
  }

  function isInsideMainChatPane(el) {
    if (!el) return false;
    // Explicitly treat both React Island side-nav AND Angular <bard-sidenav> / <side-navigation-content>
    // (including Angular lr26's sidebar <infinite-scroller>) as inside the sidebar, NEVER main chat pane!
    if (
      el.closest?.('aside[data-test-id="side-nav"], sidenav-island-host, .sidenav-island-root, bard-sidenav, side-navigation-content') &&
      !el.closest?.('bard-sidenav-content')
    ) {
      return false;
    }
    if (el.closest?.('article, bard-sidenav-content, chat-window, .conversation-container, infinite-scroller')) {
      return true;
    }
    const r = el.getBoundingClientRect?.();
    if (r && r.width > 0 && (r.left > 400 || r.width > 480)) return true;
    return false;
  }

  function findNativeConversationsSection(sideNav, nbSec) {
    if (!sideNav) return null;
    const isValidConvContainer = (el) => {
      if (!el || el === sideNav || el === document.body) return false;
      if (el === projectsSectionEl || projectsSectionEl?.contains?.(el) || el.contains?.(projectsSectionEl)) return false;
      if (el === nbSec || (nbSec && el.contains?.(nbSec))) return false;
      if (isInsideMainChatPane(el)) return false;
      if (containsTopNavItems(el)) return false;
      return true;
    };

    const convNodes = Array.from(
      sideNav.querySelectorAll?.('[data-test-id="conversation"], a[href*="/app/"]') || []
    ).filter((el) => {
      if (projectsSectionEl?.contains?.(el) || isInsideMainChatPane(el)) return false;
      const href = (el.getAttribute?.('href') || '').trim();
      // Exclude "New chat" link (/app or /u/N/app without conversation ID)
      if (href && /^\/(?:u\/\d+\/)?app\/?$/i.test(href)) return false;
      return true;
    });

    for (const el of convNodes) {
      const sec = el.closest?.('section');
      if (sec && isValidConvContainer(sec)) {
        return sec;
      }
    }

    const sections = Array.from(sideNav.querySelectorAll?.('section') || []).filter((s) => isValidConvContainer(s));
    for (const sec of sections) {
      const headText = (sec.querySelector?.('header, h2, h3, [role="heading"], button, span')?.textContent || '').trim();
      if (/^(?:all|chats|recent|全部|对话|近期)(?:\b|keyboard_arrow|expand_|arrow_drop|filter_alt|$)/i.test(headText)) {
        return sec;
      }
    }

    // Fallback when Conversations ("All") is in a div rather than its own <section> (e.g. single outer section/nav):
    // locate the "All"/"Chats"/"Recent" heading and walk up strictly while not broad and not a scroll container.
    const headings = Array.from(sideNav.querySelectorAll?.('header, h2, h3, [role="heading"], button, span, div') || []);
    for (const hEl of headings) {
      if (hEl === projectsSectionEl || projectsSectionEl?.contains?.(hEl) || isInsideMainChatPane(hEl)) continue;
      if (hEl.children && hEl.children.length > 2) continue;
      const t = (hEl.textContent || '').trim();
      if (/^(?:all|chats|recent|全部|对话|近期)(?:\b|keyboard_arrow|expand_|arrow_drop|filter_alt|$)/i.test(t)) {
        let best = hEl;
        let cur = hEl.parentElement;
        for (let d = 0; d < 5 && cur && cur !== sideNav; d++) {
          if (!isValidConvContainer(cur) || isScrollContainerEl(cur)) break;
          best = cur;
          cur = cur.parentElement;
        }
        if (best && isValidConvContainer(best)) return best;
      }
    }

    // Never blindly return sections[sections.length - 1] (during initial page load that is the top-nav section
    // containing "New chat", which mounts Projects above New chat and breaks sidebar flex/scroll!).
    return null;
  }

  function findProjectsMountAnchor() {
    // 1. React / Base-UI Island (`aside[data-test-id="side-nav"]` OR `sidenav-island-host` inside `<bard-sidenav>`)
    const reactSideNav =
      document.querySelector?.('aside[data-test-id="side-nav"]') ||
      document.querySelector?.('sidenav-island-host') ||
      document.querySelector?.('.sidenav-island-root');
    if (reactSideNav) {
      const navRect = reactSideNav.getBoundingClientRect?.();
      const collapsed = Boolean(navRect && navRect.width > 0 && navRect.width < 170);

      const nbSec = findNotebooksSectionElement();
      const convSection = findNativeConversationsSection(reactSideNav, nbSec);
      const replaceNb = isReplaceNotebooksEnabled();

      const safeAnchor = (parent, before) => {
        if (!parent || !reactSideNav.contains?.(parent)) return null;
        if (before && containsTopNavItems(before)) return null;
        // Never insert as a direct child of the outer <aside> shell (breaks 3-row flex/scroll layout!)
        if (parent === reactSideNav && parent.tagName?.toLowerCase() === 'aside') return null;
        return { parent, before, collapsed };
      };

      if (replaceNb && nbSec && reactSideNav.contains?.(nbSec)) {
        const nbUnit = getSectionMountUnit(nbSec, reactSideNav);
        const a = nbUnit && safeAnchor(nbUnit.parentElement, nbUnit);
        if (a) return a;
      }

      if (convSection && reactSideNav.contains?.(convSection)) {
        const convUnit = getSectionMountUnit(convSection, reactSideNav);
        const a = convUnit && safeAnchor(convUnit.parentElement, convUnit);
        if (a) return a;
      }

      if (nbSec && reactSideNav.contains?.(nbSec)) {
        const nbUnit = getSectionMountUnit(nbSec, reactSideNav);
        if (nbUnit && nbUnit.parentElement && reactSideNav.contains?.(nbUnit.parentElement)) {
          let afterNb = nbUnit.nextElementSibling;
          if (afterNb === projectsSectionEl) {
            const a = safeAnchor(nbUnit.parentElement, projectsSectionEl.nextElementSibling || null);
            if (a) return a;
          }
          const a = safeAnchor(nbUnit.parentElement, replaceNb ? nbUnit : (afterNb || null));
          if (a) return a;
        }
      }
      // Never fall through to Angular / main-pane selectors while React sidenav-island-host is present
      return null;
    }

    // 2. Angular (both modern lr26 <bard-sidenav> -> <infinite-scroller> -> <expandable-section>
    //    and legacy <conversations-list> inside .chat-history-list).
    //    CRITICAL: NEVER mount inside .overflow-container or .sidenav-with-history-container (CSS Grids
    //    with overflow-y: hidden — inserting there shifts grid rows, pushes the avatar footer offscreen,
    //    places Projects above New chat, and prevents scrolling!).
    const angularSideNav =
      document.querySelector?.('bard-sidenav') ||
      document.querySelector?.('side-navigation-content') ||
      document.querySelector?.('side-navigation-v2');
    const isAngularCollapsed = () => {
      const histWrap = angularSideNav?.querySelector?.('.sidenav-with-history-container');
      if (histWrap && !histWrap.classList?.contains?.('expanded')) {
        const wr = histWrap.getBoundingClientRect?.();
        if (wr && wr.width > 0 && wr.width < 165) return true;
      }
      const sr = angularSideNav?.getBoundingClientRect?.();
      if (sr && sr.width > 0 && sr.width < 165) return true;
      const gear = findSettingsGearButton();
      const gearRect = gear?.getBoundingClientRect?.();
      return Boolean(gearRect && gearRect.width > 0 && gearRect.right < 165);
    };

    const replaceNb = isReplaceNotebooksEnabled();
    const nbExpandable =
      document.getElementById('sidenav-section-content-notebooks')?.closest?.('expandable-section') ||
      (angularSideNav ? findNotebooksSectionElement() : null);
    const chatsExpandable =
      document.querySelector?.('expandable-section[data-test-id="chats-expandable-section"]') ||
      document.getElementById('sidenav-section-content-chats')?.closest?.('expandable-section') ||
      document.querySelector?.('conversations-list, [data-test-id="all-conversations"]');

    if (
      replaceNb &&
      nbExpandable &&
      nbExpandable.parentElement &&
      !isInsideMainChatPane(nbExpandable) &&
      !isSidebarShellGridEl(nbExpandable.parentElement) &&
      !containsTopNavItems(nbExpandable)
    ) {
      return { parent: nbExpandable.parentElement, before: nbExpandable, collapsed: isAngularCollapsed() };
    }

    if (
      chatsExpandable &&
      chatsExpandable.parentElement &&
      !isInsideMainChatPane(chatsExpandable) &&
      !isSidebarShellGridEl(chatsExpandable.parentElement) &&
      !containsTopNavItems(chatsExpandable)
    ) {
      return { parent: chatsExpandable.parentElement, before: chatsExpandable, collapsed: isAngularCollapsed() };
    }

    if (
      nbExpandable &&
      nbExpandable.parentElement &&
      !isInsideMainChatPane(nbExpandable) &&
      !isSidebarShellGridEl(nbExpandable.parentElement) &&
      !containsTopNavItems(nbExpandable)
    ) {
      let afterNb = nbExpandable.nextElementSibling;
      if (afterNb?.classList?.contains?.('section-divider')) {
        afterNb = afterNb.nextElementSibling;
      }
      if (afterNb === projectsSectionEl) {
        afterNb = projectsSectionEl.nextElementSibling || null;
      }
      return {
        parent: nbExpandable.parentElement,
        before: replaceNb ? nbExpandable : (afterNb || null),
        collapsed: isAngularCollapsed(),
      };
    }

    // Fallback strictly inside scrollable .chat-history-list or sidebar <infinite-scroller> AFTER top-action-list-scrollable
    const angularScroller = document.querySelector?.(
      'bard-sidenav infinite-scroller, side-navigation-content infinite-scroller, side-navigation-v2 .chat-history-list, bard-sidenav .chat-history-list'
    );
    if (angularScroller && !isInsideMainChatPane(angularScroller) && !isSidebarShellGridEl(angularScroller)) {
      // Wait if the initial loading spinner is still active and sections haven't mounted yet
      const spinner = angularScroller.querySelector?.('.loading-content-spinner-container');
      if (spinner && typeof getComputedStyle === 'function' && getComputedStyle(spinner)?.display !== 'none') {
        return null;
      }
      const topNavScrollList = angularScroller.querySelector?.('.top-action-list-scrollable');
      if (topNavScrollList && topNavScrollList.parentElement === angularScroller) {
        let afterTopNav = topNavScrollList.nextElementSibling;
        while (afterTopNav && (afterTopNav === spinner || afterTopNav === projectsSectionEl)) {
          afterTopNav = afterTopNav.nextElementSibling;
        }
        return { parent: angularScroller, before: afterTopNav || null, collapsed: isAngularCollapsed() };
      }
      return { parent: angularScroller, before: angularScroller.firstChild || null, collapsed: isAngularCollapsed() };
    }

    return null;
  }

  const NATIVE_SIDEBAR_LINK_SELECTOR = [
    'aside[data-test-id="side-nav"] a[href*="/app/"]',
    'aside[data-test-id="side-nav"] [data-conversation-id]',
    'aside[data-test-id="side-nav"] [data-test-id="conversation"]',
    'aside[data-test-id="side-nav"] [data-testid="conversation"]',
    'sidenav-island-host a[href*="/app/"]',
    'sidenav-island-host [data-conversation-id]',
    'sidenav-island-host [data-test-id="conversation"]',
    'sidenav-island-host [data-testid="conversation"]',
    'bard-sidenav a[href*="/app/"]',
    'bard-sidenav [data-conversation-id]',
    'bard-sidenav [data-test-id="conversation"]',
    'side-navigation-v2 a[href*="/app/"]',
    'side-navigation-v2 [data-conversation-id]',
    'side-navigation-v2 [data-test-id="conversation"]',
    'conversations-list a[href*="/app/"]',
    'conversations-list [data-conversation-id]',
    'conversations-list [data-test-id="conversation"]',
    'aside a[href*="/app/"]',
    'aside [data-conversation-id]',
    'nav a[href*="/app/"]',
    'nav [data-conversation-id]',
  ].join(', ');

  let lastTitleSyncAt = 0;
  const cachedSidebarOrderByAccount = new Map();

  function extractConvIdFromSidebarElement(el) {
    if (!el) return '';
    const direct = normalizeConversationId(
      el.getAttribute?.('href') || el.getAttribute?.('data-conversation-id') || ''
    );
    if (direct) return direct;
    const nestedLink = el.querySelector?.('a[href*="/app/"]');
    if (nestedLink) {
      const fromNestedLink = normalizeConversationId(nestedLink.getAttribute?.('href') || '');
      if (fromNestedLink) return fromNestedLink;
    }
    const nestedAttr = el.querySelector?.('[data-conversation-id]');
    if (nestedAttr) {
      const fromNestedAttr = normalizeConversationId(nestedAttr.getAttribute?.('data-conversation-id') || '');
      if (fromNestedAttr) return fromNestedAttr;
    }
    const jslog = el.getAttribute?.('jslog') || '';
    if (jslog) {
      const m = jslog.match(/["'\[]c_([0-9a-fA-F]{10,32})["'\],]/);
      if (m) return normalizeConversationId(m[1]);
    }
    return '';
  }

  function buildNativeSidebarConvMap() {
    const map = new Map();
    const links = document.querySelectorAll?.(NATIVE_SIDEBAR_LINK_SELECTOR) || [];
    for (const el of links) {
      if (
        projectsSectionEl?.contains?.(el) ||
        el.closest?.('#gxu-projects-section') ||
        el.classList?.contains?.('gxu-proj-chat-link')
      ) {
        continue;
      }
      if (el.getAttribute?.('data-gxu-proj-dot')) el.removeAttribute?.('data-gxu-proj-dot');
      if (el.getAttribute?.('data-gxu-dot-host')) el.removeAttribute?.('data-gxu-dot-host');
      const convId = extractConvIdFromSidebarElement(el);
      if (!convId || map.has(convId)) continue;
      // Always prefer the inner <a href="/app/..."> over an outer [data-test-id="conversation"] wrapper
      // so injecting .gxu-all-proj-icon never inserts a sibling before a block-level <a> and wraps the title.
      const canonical = el.matches?.('a[href*="/app/"]')
        ? el
        : el.querySelector?.('a[href*="/app/"]') || el;
      map.set(convId, canonical);
    }
    return map;
  }

  function resolveFastSidebarRow(link) {
    if (!link) return null;
    return (
      link.closest?.(
        '[data-test-id="conversation"], [data-testid="conversation"], .conversation-items-container, gem-nav-list-item, li'
      ) ||
      link.parentElement ||
      link
    );
  }

  function syncProjectTitlesFromDom(convMap = null, force = false) {
    const now = Date.now();
    if (!force && now - lastTitleSyncAt < 3000) return false;
    lastTitleSyncAt = now;

    const state = ensureProjectStateLoaded();
    if (state.projects.length === 0) return false;
    const linkMap = convMap instanceof Map ? convMap : buildNativeSidebarConvMap();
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
        const link = linkMap.get(item.convId);
        if (link) {
          const titleHost =
            link.querySelector?.('[data-test-id="conversation-title"], [data-testid="conversation-title"], .conversation-title') ||
            link;
          const liveTitle = stripMaterialIconLigatures(titleHost.textContent || '');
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

  function isFastVisibleIndicator(el) {
    if (!el || el.closest?.('button') || el.closest?.('.gxu-all-proj-icon')) return false;
    if (el.hidden || el.style?.display === 'none' || el.style?.visibility === 'hidden' || el.style?.opacity === '0') {
      return false;
    }
    return isElementRendered(el);
  }

  function isConversationRunningInSidebar(convId, activeConvId, convMap = null) {
    const id = normalizeConversationId(convId);
    if (!id) return false;
    if (activeConvId && id === activeConvId && isCurrentlyGenerating()) return true;
    const link = convMap instanceof Map ? convMap.get(id) : null;
    const row = link ? resolveFastSidebarRow(link) : findNativeConversationRow(id);
    if (!row) return false;

    const explicitSpinners =
      row.querySelectorAll?.(
        'mat-progress-spinner, [role="progressbar"], .progress-spinner, mat-icon[fonticon="progress_activity"], [data-mat-icon-name="progress_activity"]'
      ) || [];
    for (const sp of explicitSpinners) {
      if (isFastVisibleIndicator(sp)) return true;
    }

    const ariaIndicators = row.querySelectorAll?.('[aria-label]') || [];
    for (const el of ariaIndicators) {
      if (!isFastVisibleIndicator(el)) continue;
      const aria = String(el.getAttribute?.('aria-label') || '').trim();
      if (/^(?:in progress|running|generating|正在进行|正在运行|生成中)\b/i.test(aria)) {
        return true;
      }
    }

    // Zero-reflow check for React/Base-UI <Spinner> (<Icon name="progressActivity"> -> 'progress_activity' ligature)
    const rawText = row.textContent || '';
    if (rawText.includes('progress_activity')) {
      const titleEl = row.querySelector?.('[data-test-id="conversation-title"], [data-testid="conversation-title"], .conversation-title');
      const icons = row.querySelectorAll?.('span, i, mat-icon') || [];
      for (const ic of icons) {
        if (ic.children?.length > 0) continue;
        if (titleEl && (ic === titleEl || titleEl.contains?.(ic))) continue;
        if ((ic.textContent || '').trim() === 'progress_activity' && isFastVisibleIndicator(ic)) {
          return true;
        }
      }
    }

    const animatedSvg = row.querySelector?.('svg animateTransform, svg animate');
    if (animatedSvg && isFastVisibleIndicator(animatedSvg.closest?.('svg') || animatedSvg)) {
      return true;
    }
    return false;
  }

  function makeRunningSpinnerSvg(size = 15) {
    return svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: String(size),
        height: String(size),
        fill: 'none',
        'aria-hidden': 'true',
      },
      [
        svg('circle', {
          cx: '12',
          cy: '12',
          r: '8.5',
          stroke: 'currentColor',
          'stroke-width': '2.4',
          'stroke-linecap': 'round',
          'stroke-dasharray': '38 18',
        }),
      ]
    );
  }

  function renderProjectsSection(force = false, convMap = null) {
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

    const sidebarMap = convMap instanceof Map ? convMap : buildNativeSidebarConvMap();
    const sidebarOrderMap = new Map();
    const orderAcctKey = projectStateAccount || getProjectAccountKey();
    const prevCachedOrder = cachedSidebarOrderByAccount.get(orderAcctKey);
    let sidebarOrderIdx = 0;
    for (const cid of sidebarMap.keys()) {
      sidebarOrderMap.set(cid, sidebarOrderIdx++);
    }
    if (prevCachedOrder instanceof Map) {
      const liveCount = sidebarOrderIdx;
      for (const [cid, prevRank] of prevCachedOrder.entries()) {
        if (!sidebarOrderMap.has(cid)) {
          sidebarOrderMap.set(cid, liveCount + 1 + prevRank);
        }
      }
    }
    if (sidebarOrderMap.size > 0) {
      const compactCache = new Map();
      let r = 0;
      for (const [cid] of Array.from(sidebarOrderMap.entries()).sort((a, b) => a[1] - b[1]).slice(0, 500)) {
        compactCache.set(cid, r++);
      }
      cachedSidebarOrderByAccount.set(orderAcctKey, compactCache);
    }
    const runningConvIds = new Set();
    for (const proj of state.projects) {
      for (const item of proj.items) {
        if (isConversationRunningInSidebar(item.convId, activeConvId, sidebarMap)) {
          runningConvIds.add(item.convId);
        }
      }
    }

    const sortProjectItems = (items) =>
      items
        .map((it, idx) => ({
          it,
          idx,
          running: runningConvIds.has(it.convId) ? 0 : 1,
          recencyRank: sidebarOrderMap.has(it.convId) ? sidebarOrderMap.get(it.convId) : Number.MAX_SAFE_INTEGER,
          addedAt: Number.isFinite(Number(it?.addedAt)) ? Number(it.addedAt) : 0,
        }))
        .sort((a, b) => {
          if (a.running !== b.running) return a.running - b.running;
          if (a.recencyRank !== b.recencyRank) return a.recencyRank - b.recencyRank;
          if (a.addedAt !== b.addedAt) return b.addedAt - a.addedAt;
          return a.idx - b.idx;
        })
        .map((entry) => entry.it);

    const orderedItemsByProjId = new Map();
    for (const proj of state.projects) {
      orderedItemsByProjId.set(proj.id, sortProjectItems(proj.items));
    }

    const renderSig = JSON.stringify({
      acct: projectStateAccount,
      activeConvId,
      pendingProjectId: pendingProj?.projectId || '',
      runningIds: Array.from(runningConvIds).sort(),
      sectionCollapsed: state.sectionCollapsed,
      projects: state.projects.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        icon: p.icon || 'folder',
        collapsed: p.collapsed,
        items: (orderedItemsByProjId.get(p.id) || p.items).map((it) => `${it.convId}:${it.title}`),
      })),
    });
    if (!force && renderSig === lastProjectsRenderSig) return;
    lastProjectsRenderSig = renderSig;

    setAttrIfChanged(projectsChevronEl, 'data-collapsed', state.sectionCollapsed ? 'true' : 'false');
    setAttrIfChanged(projectsListEl, 'data-hidden', state.sectionCollapsed ? 'true' : 'false');

    clearChildren(projectsListEl);

    // Native Gemini "+ New project" full-width pill row right below header (matches "+ New notebook" 1:1)
    const newRow = h(
      'button',
      {
        type: 'button',
        className: 'gxu-proj-new-row',
        id: state.projects.length === 0 ? 'gxu-proj-empty-new' : 'gxu-proj-new-row',
      },
      [makePlusSvg(20), h('span', { textContent: uiText('New project', '新建项目') })]
    );
    newRow.addEventListener('click', (e) => {
      e.stopPropagation();
      openProjectModal({ mode: 'create' });
    });
    projectsListEl.appendChild(newRow);

    if (state.projects.length === 0) {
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
        [makeNewChatSvg(16)]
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
        [makeDotsSvg(16)]
      );
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openProjectFolderMenu(proj, moreBtn.getBoundingClientRect?.());
      });

      const rowActions = h('div', { className: 'gxu-proj-row-actions' }, [newChatBtn, moreBtn]);

      const isActiveProj = Boolean(activeProj && activeProj.id === proj.id);
      const isRunningProj = proj.items.some((it) => runningConvIds.has(it.convId));
      const countText = proj.items.length > 0 ? `·  ${proj.items.length}` : '';
      const rowMain = h('div', { className: 'gxu-proj-row-main' }, [
        h('span', { className: 'gxu-proj-folder-icon' }, [makeProjectIconSvg(proj.icon, 'currentColor', 20)]),
        h('span', { className: 'gxu-proj-title-group' }, [
          h('span', { className: 'gxu-proj-name', textContent: proj.name, title: proj.name }),
          countText ? h('span', { className: 'gxu-proj-count', textContent: countText }) : null,
        ]),
      ]);

      const row = h(
        'div',
        {
          className: 'gxu-proj-row',
          role: 'button',
          tabindex: '0',
          'data-active': isActiveProj ? 'true' : 'false',
          'data-running': isRunningProj ? 'true' : 'false',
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

      const isPendingProj = Boolean(pendingProj && pendingProj.projectId === proj.id);
      if (isPendingProj) {
        const cancelBtn = h('button', { type: 'button', className: 'gxu-proj-icon-btn', title: uiText('Cancel', '取消'), 'aria-label': uiText('Cancel', '取消') }, [makeCloseSvg(13)]);
        cancelBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          setPendingNewChatProject(null);
          renderProjectsSection(true);
        });
        const armedRow = h('div', { className: 'gxu-proj-chat-row', 'data-pending-new-chat': 'true' }, [
          h('span', { className: 'gxu-proj-chat-title', textContent: uiText('Next new chat saves here…', '下一个新对话将自动归入…') }),
          cancelBtn,
        ]);
        itemsContainer.appendChild(armedRow);
      }
      if (proj.items.length === 0 && !isPendingProj) {
        itemsContainer.appendChild(
          h('div', { className: 'gxu-proj-empty', textContent: uiText('Use ⋯ on any chat to add here', '通过对话旁的 ⋯ 添加到此项目') })
        );
      } else {
        const orderedItems = orderedItemsByProjId.get(proj.id) || sortProjectItems(proj.items);
        for (const item of orderedItems) {
          const isCurrent = activeConvId && item.convId === activeConvId;
          const isRunning = runningConvIds.has(item.convId);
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

          const spinnerEl = isRunning
            ? h('span', { className: 'gxu-proj-chat-spinner', 'aria-label': uiText('Running', '正在运行'), title: uiText('Running', '正在运行') }, [makeRunningSpinnerSvg(15)])
            : null;

          const moreBtn = h(
            'button',
            {
              type: 'button',
              className: 'gxu-proj-icon-btn gxu-proj-chat-more',
              'aria-label': uiText('More options for ' + item.title, '更多操作：' + item.title),
              'aria-haspopup': 'menu',
              title: uiText('More options', '更多操作'),
            },
            [makeMoreVertSvg(18)]
          );
          const chatRow = h(
            'div',
            {
              className: 'gxu-proj-chat-row',
              'data-active': isCurrent ? 'true' : 'false',
              'data-running': isRunning ? 'true' : 'false',
              'data-conv-id': item.convId,
            },
            [link, spinnerEl, moreBtn]
          );
          moreBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            openProjectChatNativeMenu(proj, item, moreBtn, chatRow);
          });
          itemsContainer.appendChild(chatRow);
        }
      }

      folderEl.appendChild(row);
      folderEl.appendChild(itemsContainer);
      projectsListEl.appendChild(folderEl);
    }
  }

  function findNotebooksSectionElement() {
    const sideNav = getSideNavRoot();
    if (!sideNav) return null;

    const isContainerTooBroad = (el) => {
      if (!el || el === sideNav || el === document.body) return true;
      if (isInsideMainChatPane(el)) return true;
      if (el === projectsSectionEl || projectsSectionEl?.contains?.(el) || el.contains?.(projectsSectionEl)) {
        return true;
      }
      if (el.querySelector?.('[data-test-id="conversation"]')) return true;
      const txt = (el.textContent || '').trim();
      if (/\bnew chat\b|发起新对话|新对话/i.test(txt)) return true;
      const headings = Array.from(el.querySelectorAll?.('header, h2, h3, [role="heading"]') || []);
      if (headings.some((hEl) => /^(?:all|chats|recent|全部|对话|近期)(?:\b|keyboard_arrow|expand_|arrow_drop|filter_alt|$)/i.test((hEl.textContent || '').trim()))) {
        return true;
      }
      return false;
    };

    // 0. Angular lr26 explicit Notebooks <expandable-section>
    const lr26Nb = sideNav.querySelector?.('#sidenav-section-content-notebooks')?.closest?.('expandable-section');
    if (lr26Nb && !isContainerTooBroad(lr26Nb)) {
      return lr26Nb;
    }

    // 1. Fast path: semantic section / expandable-section / region / data-test-id strictly inside sideNav
    const sections = Array.from(
      sideNav.querySelectorAll?.('expandable-section, nav section, section, [role="region"], [data-test-id*="notebook"]') || []
    );
    for (const sec of sections) {
      if (isContainerTooBroad(sec)) continue;
      const headText = (sec.querySelector?.('header, h2, h3, [role="heading"], button, span, div')?.textContent || sec.textContent || '').trim();
      if (
        /^(?:notebooks|笔记本)(?:\b|keyboard_arrow|expand_|arrow_drop|$)/i.test(headText) ||
        /\bnew notebook\b|新建笔记本/i.test(sec.textContent || '')
      ) {
        return sec;
      }
    }

    // 2. Fallback: locate the "Notebooks" heading or "+ New notebook" button in any div/React wrapper and walk up
    const candidates = Array.from(sideNav.querySelectorAll?.('h2, h3, header, [role="heading"], button, a, span, div') || []);
    let anchorEl = null;
    for (const el of candidates) {
      if (el === projectsSectionEl || projectsSectionEl?.contains?.(el) || isInsideMainChatPane(el)) continue;
      if (el.children && el.children.length > 2) continue;
      const t = (el.textContent || '').trim();
      if (
        /^(?:notebooks|笔记本)(?:\b|keyboard_arrow|expand_|arrow_drop|$)/i.test(t) ||
        /^(?:\+\s*|add_2\s*)?(?:new notebook|新建笔记本)$/i.test(t)
      ) {
        anchorEl = el;
        break;
      }
    }
    if (!anchorEl) return null;

    let best = anchorEl;
    let cur = anchorEl.parentElement;
    for (let depth = 0; depth < 6 && cur && cur !== sideNav; depth++) {
      if (isContainerTooBroad(cur)) break;
      const txt = cur.textContent || '';
      if (/notebooks|笔记本/i.test(txt) && (/new notebook|新建笔记本/i.test(txt) || cur.tagName === 'SECTION')) {
        best = cur;
      } else if (best === anchorEl) {
        best = cur;
      }
      cur = cur.parentElement;
    }
    return best !== anchorEl ? best : anchorEl.parentElement;
  }

  function collectNotebooksElementsToHide(nbSec, sideNav) {
    const out = new Set();
    if (!nbSec) return out;
    const nbUnit = getSectionMountUnit(nbSec, sideNav);
    out.add(nbSec);
    if (nbUnit && nbUnit !== nbSec) out.add(nbUnit);
    const dividerCandidate = (nbUnit || nbSec)?.nextElementSibling;
    if (dividerCandidate?.classList?.contains?.('section-divider')) {
      out.add(dividerCandidate);
    }

    // If Notebooks is rendered as a flat list (heading + "+ New notebook" + notebook links as siblings
    // inside the same parent container), also collect following siblings up to the "All"/conversations boundary.
    const unitText = (nbUnit?.textContent || nbSec.textContent || '').trim();
    const anchor = nbUnit || nbSec;
    if (anchor.parentElement && !/\bnew notebook\b|新建笔记本/i.test(unitText)) {
      let cur = anchor.nextElementSibling;
      let steps = 0;
      while (cur && steps < 30) {
        steps += 1;
        if (cur === projectsSectionEl || cur.contains?.(projectsSectionEl)) {
          cur = cur.nextElementSibling;
          continue;
        }
        if (cur.querySelector?.('[data-test-id="conversation"]')) break;
        const headText = (cur.querySelector?.('header, h2, h3, [role="heading"]')?.textContent || cur.textContent || '').trim();
        if (/^(?:all|chats|recent|gems|explore|settings|全部|对话|近期|设置)\b/i.test(headText)) break;
        if (/\bnew chat\b|发起新对话/i.test(headText)) break;
        out.add(cur);
        cur = cur.nextElementSibling;
      }
    }
    return out;
  }

  function syncNotebooksReplacement() {
    const replace = isReplaceNotebooksEnabled();
    const prevHidden = Array.from(document.querySelectorAll?.('[data-gxu-nb-hidden="true"]') || []);
    const sideNav = getSideNavRoot();
    const nbSec = findNotebooksSectionElement();
    const targets = replace ? collectNotebooksElementsToHide(nbSec, sideNav) : new Set();

    // Also catch any orphaned "+ New notebook" row if the "Notebooks" header scrolled out or wasn't wrapped
    if (replace && sideNav) {
      const nbBtns = Array.from(sideNav.querySelectorAll?.('button, a, [role="button"], [role="listitem"]') || []);
      for (const el of nbBtns) {
        if (el === projectsSectionEl || projectsSectionEl?.contains?.(el)) continue;
        const t = (el.textContent || '').trim();
        if (/^(?:\+\s*)?(?:new notebook|新建笔记本)$/i.test(t)) {
          const unit = getSectionMountUnit(el, sideNav) || el;
          targets.add(unit);
          // Collect following sibling notebook items until "All" / conversation list
          let cur = unit.nextElementSibling;
          let steps = 0;
          while (cur && steps < 25) {
            steps += 1;
            if (cur === projectsSectionEl || cur.contains?.(projectsSectionEl)) {
              cur = cur.nextElementSibling;
              continue;
            }
            if (cur.querySelector?.('[data-test-id="conversation"]')) break;
            const headText = (cur.querySelector?.('header, h2, h3, [role="heading"]')?.textContent || cur.textContent || '').trim();
            if (/^(?:all|chats|recent|gems|explore|settings|全部|对话|近期|设置)\b/i.test(headText)) break;
            targets.add(cur);
            cur = cur.nextElementSibling;
          }
        }
      }
    }

    for (const el of prevHidden) {
      // Do not touch menu items managed by syncMenuProjectItem
      if (el.closest?.('[role="menu"], .mat-mdc-menu-panel, .mat-menu-panel')) continue;
      if (!replace || !targets.has(el)) {
        el.removeAttribute?.('data-gxu-nb-hidden');
      }
    }
    if (replace) {
      for (const el of targets) {
        setAttrIfChanged(el, 'data-gxu-nb-hidden', 'true');
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Compact Top Sidebar Nav (fold Library/Images/Customize into More + Connectors)
  // ---------------------------------------------------------------------------

  const TOP_NAV_FOLD_PATH_RE = /^\/(?:u\/\d+\/)?(?:library|images|customize|daily-brief|daily_brief|brief|mystuff|videos|labs|gems\/view)(?:\/)?$/i;
  const TOP_NAV_SCHEDULED_PATH_RE = /^\/(?:u\/\d+\/)?scheduled(?:\/)?$/i;
  const TOP_NAV_CONNECTORS_PATH_RE = /^\/(?:u\/\d+\/)?customize\/connectors(?:\/|$)/i;
  let foldedTopNavItems = [];

  function isCompactTopNavEnabled() {
    const raw = safeGetStorage(STORAGE_KEYS.compactTopNav);
    return raw !== '0';
  }

  function setCompactTopNavEnabled(enabled) {
    safeSetStorage(STORAGE_KEYS.compactTopNav, enabled ? '1' : '0');
    syncCompactTopNav();
    syncMoreNavPopup();
    mountProjectsSection();
  }

  function getNavRowContainer(el, navBoundary) {
    if (!el) return null;
    let cur = el;
    for (let depth = 0; depth < 3; depth++) {
      const p = cur.parentElement;
      if (!p || p === navBoundary || p === document.body) break;
      const siblingLinks = Array.from(p.children || []).filter(
        (c) => c !== cur && (c.tagName === 'A' || c.tagName === 'BUTTON' || c.querySelector?.('a, button'))
      );
      if (siblingLinks.length === 0) {
        cur = p;
      } else {
        break;
      }
    }
    return cur;
  }

  function extractVisibleNavLabel(el) {
    if (!el) return '';
    if (typeof document.createTreeWalker === 'function') {
      const walker = document.createTreeWalker(el, 4);
      const parts = [];
      while (walker.nextNode()) {
        const n = walker.currentNode;
        if (n.parentElement?.closest?.('svg, mat-icon, .google-symbols, .luminous-symbols, .material-symbols-rounded, [aria-hidden="true"]')) {
          continue;
        }
        const t = (n.textContent || '').trim();
        if (t) parts.push(t);
      }
      if (parts.length > 0) return parts.join(' ').trim();
    }
    return stripMaterialIconLigatures(el.getAttribute?.('aria-label') || el.innerText || el.textContent || '').trim();
  }

  function updateMenuOrNavLabelSafely(rootEl, labelText) {
    const labelEl = rootEl.querySelector?.('.mat-mdc-menu-item-text, .mdc-list-item__primary-text');
    if (labelEl && !labelEl.querySelector?.('svg, mat-icon, gem-icon, [aria-hidden="true"]')) {
      labelEl.textContent = labelText;
      return true;
    }
    if (labelEl) {
      const leafSpan = Array.from(labelEl.querySelectorAll?.('span') || []).find(
        (s) => !s.querySelector?.('svg, mat-icon, gem-icon, [aria-hidden="true"]') && (s.textContent || '').trim().length > 0
      );
      if (leafSpan) {
        leafSpan.textContent = labelText;
        return true;
      }
    }
    if (typeof document.createTreeWalker === 'function') {
      const walker = document.createTreeWalker(rootEl, 4);
      const textNodes = [];
      while (walker.nextNode()) {
        const n = walker.currentNode;
        if (n.parentElement?.closest?.('svg, mat-icon, gem-icon, .lumi-symbols, .google-symbols, .luminous-symbols, .material-symbols-rounded, [aria-hidden="true"]')) {
          continue;
        }
        if ((n.textContent || '').trim()) textNodes.push(n);
      }
      if (textNodes.length > 0) {
        textNodes[0].textContent = labelText;
        for (let i = 1; i < textNodes.length; i++) textNodes[i].textContent = '';
        return true;
      }
    }
    return false;
  }

  function replaceClonedItemIconAndLabel(clonedEl, labelText, iconNode) {
    if (!clonedEl) return;
    clonedEl.setAttribute('aria-label', labelText);

    const origSvg = clonedEl.querySelector?.('svg');
    const origMatIcon = clonedEl.querySelector?.('mat-icon');
    const origIconHost = origMatIcon || clonedEl.querySelector?.(
      '.lumi-symbols, .google-symbols, .luminous-symbols, .material-symbols-rounded, [aria-hidden="true"]'
    );
    if (iconNode) {
      const srcMatIcon = iconNode.tagName?.toLowerCase() === 'mat-icon'
        ? iconNode
        : iconNode.querySelector?.('mat-icon');
      const srcFontIcon = srcMatIcon?.getAttribute?.('fonticon') || srcMatIcon?.getAttribute?.('data-mat-icon-name') || '';
      if (origMatIcon && srcMatIcon && (srcFontIcon || (srcMatIcon.textContent || '').trim())) {
        // Native Angular Material <mat-icon> -> <mat-icon> copy: preserves exact _ngcontent host sizing in gem-menu-item!
        if (srcFontIcon) {
          origMatIcon.setAttribute('fonticon', srcFontIcon);
          origMatIcon.setAttribute('data-mat-icon-name', srcFontIcon);
        } else {
          origMatIcon.removeAttribute?.('fonticon');
          origMatIcon.removeAttribute?.('data-mat-icon-name');
        }
        origMatIcon.textContent = srcMatIcon.textContent || '';
        const parentGemIcon = origMatIcon.closest?.('gem-icon');
        if (parentGemIcon && srcFontIcon && parentGemIcon.hasAttribute?.('fonticonname')) {
          parentGemIcon.setAttribute('fonticonname', srcFontIcon);
        }
      } else if (origSvg && origSvg.parentElement) {
        const cls = origSvg.getAttribute?.('class');
        if (cls && iconNode.tagName?.toLowerCase() === 'svg') iconNode.setAttribute('class', cls);
        origSvg.parentElement.insertBefore(iconNode, origSvg);
        origSvg.remove();
      } else if (origIconHost) {
        if (iconNode.tagName?.toLowerCase() === 'svg') {
          origIconHost.removeAttribute?.('fonticon');
          origIconHost.removeAttribute?.('data-mat-icon-name');
          clearChildren(origIconHost);
          iconNode.style.width = '1em';
          iconNode.style.height = '1em';
          iconNode.style.display = 'block';
          iconNode.style.color = 'currentColor';
          origIconHost.appendChild(iconNode);
        } else if (origIconHost.parentElement) {
          origIconHost.removeAttribute?.('fonticon');
          origIconHost.removeAttribute?.('data-mat-icon-name');
          origIconHost.parentElement.insertBefore(iconNode, origIconHost);
          origIconHost.remove();
        }
      }
    }

    updateMenuOrNavLabelSafely(clonedEl, labelText);
  }

  function syncCompactTopNav() {
    const enabled = isCompactTopNavEnabled();
    const prevFolded = Array.from(document.querySelectorAll?.('[data-gxu-nav-folded="true"]') || []);
    const existingConnRow =
      document.querySelector?.('[data-gxu-connectors-row="true"]') ||
      document.getElementById('gxu-nav-connectors-item');

    const sideNav = getSideNavRoot();
    if (!enabled || !sideNav) {
      for (const el of prevFolded) el.removeAttribute?.('data-gxu-nav-folded');
      existingConnRow?.remove?.();
      foldedTopNavItems = [];
      return;
    }

    const allLinks = Array.from(sideNav.querySelectorAll?.('a[href]') || []).filter(
      (a) =>
        a.id !== 'gxu-nav-connectors-item' &&
        !a.closest?.('[data-gxu-connectors-row="true"]') &&
        !a.closest?.('.top-action-list-pinned') &&
        !projectsSectionEl?.contains?.(a) &&
        !isInsideMainChatPane(a) &&
        !a.closest?.('[role="menu"], [data-base-ui-portal], gem-menu')
    );

    const scheduledLink = allLinks.find((a) => {
      const href = a.getAttribute('href') || '';
      const p = resolveHrefPathname(href);
      return TOP_NAV_SCHEDULED_PATH_RE.test(p);
    }) || null;

    const moreBtn = Array.from(sideNav.querySelectorAll?.('button') || []).find((b) => {
      if (projectsSectionEl?.contains?.(b) || isInsideMainChatPane(b) || b.closest?.('.top-action-list-pinned')) return false;
      const aria = (b.getAttribute('aria-label') || '').trim();
      const txt = stripMaterialIconLigatures(b.innerText || b.textContent || '').trim();
      return /more navigation|更多导航/i.test(aria) || /^(?:more|更多)$/i.test(aria) || /^(?:more|更多)$/i.test(txt);
    }) || null;

    // Only fold when we have a More button (or Scheduled link) in the sidebar top nav
    if (!moreBtn && !scheduledLink) {
      for (const el of prevFolded) el.removeAttribute?.('data-gxu-nav-folded');
      existingConnRow?.remove?.();
      foldedTopNavItems = [];
      return;
    }

    const nextFolded = [];
    const foldTargets = new Set();
    for (const link of allLinks) {
      const href = link.getAttribute('href') || '';
      const pathname = resolveHrefPathname(href);
      if (!TOP_NAV_FOLD_PATH_RE.test(pathname) || TOP_NAV_CONNECTORS_PATH_RE.test(pathname)) continue;
      const row = getNavRowContainer(link, sideNav) || link;
      foldTargets.add(row);
      const label = extractVisibleNavLabel(link);
      const iconHost = link.querySelector?.('svg, gem-icon, mat-icon, .lumi-symbols, .google-symbols, .luminous-symbols, .material-symbols-rounded, [aria-hidden="true"]') || null;
      nextFolded.push({
        href,
        pathname: pathname.replace(/^\/u\/\d+/i, '').toLowerCase(),
        label: label || pathname.replace(/^\//, ''),
        sourceEl: link,
        iconHost,
      });
    }

    foldedTopNavItems = nextFolded;

    for (const el of prevFolded) {
      if (!foldTargets.has(el)) el.removeAttribute?.('data-gxu-nav-folded');
    }
    for (const el of foldTargets) {
      setAttrIfChanged(el, 'data-gxu-nav-folded', 'true');
    }

    // Inject custom "Connectors" row right after Scheduled (or right before More)
    const schedRow = scheduledLink ? (getNavRowContainer(scheduledLink, sideNav) || scheduledLink) : null;
    const moreRow = moreBtn ? (getNavRowContainer(moreBtn, sideNav) || moreBtn) : null;
    const templateRow = schedRow || (nextFolded[0]?.sourceEl ? getNavRowContainer(nextFolded[0].sourceEl, sideNav) : null);
    if (!templateRow || typeof templateRow.cloneNode !== 'function') return;

    const connHref = `${getAccountPrefix(getAccountIndex())}/customize/connectors`;
    const connLabel = uiText('Connectors', '连接器');
    const isConnActive = TOP_NAV_CONNECTORS_PATH_RE.test(location.pathname || '');

    let connRow = existingConnRow;
    let connLink = connRow?.id === 'gxu-nav-connectors-item' ? connRow : connRow?.querySelector?.('#gxu-nav-connectors-item');
    if (!connRow || !sideNav.contains?.(connRow) || !connLink) {
      connRow?.remove?.();
      connRow = templateRow.cloneNode(true);
      connRow.setAttribute('data-gxu-connectors-row', 'true');
      connRow.removeAttribute?.('data-gxu-nav-folded');
      connRow.removeAttribute?.('data-test-id');
      if (connRow.hasAttribute?.('title')) connRow.setAttribute('title', connLabel);
      connLink = connRow.tagName === 'A' ? connRow : connRow.querySelector?.('a[href]') || connRow;
      connLink.id = 'gxu-nav-connectors-item';
      connLink.removeAttribute?.('data-gxu-nav-folded');
      connLink.removeAttribute?.('data-test-id');
      connLink.removeAttribute?.('jslog');
      connLink.classList?.remove?.('mdc-list-item--activated', 'active');
      connLink.setAttribute('href', connHref);
      const iconSvg = makeProjectIconSvg('extension', 'currentColor', 20);
      iconSvg.style.width = '1em';
      iconSvg.style.height = '1em';
      iconSvg.style.display = 'block';
      replaceClonedItemIconAndLabel(connLink, connLabel, iconSvg);
      connLink.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
        e.preventDefault();
        e.stopPropagation();
        const targetUrl = `${ORIGIN}${getAccountPrefix(getAccountIndex())}/customize/connectors`;
        if (location.href !== targetUrl) {
          location.assign(targetUrl);
        }
      });
    } else {
      setAttrIfChanged(connLink, 'href', connHref);
    }
    if (isConnActive) {
      setAttrIfChanged(connLink, 'aria-current', 'page');
    } else {
      connLink.removeAttribute?.('aria-current');
    }

    try {
      if (schedRow && schedRow.parentElement) {
        const afterSched = schedRow.nextElementSibling;
        if (connRow.parentElement !== schedRow.parentElement || afterSched !== connRow) {
          schedRow.parentElement.insertBefore(connRow, afterSched);
        }
      } else if (moreRow && moreRow.parentElement) {
        if (connRow.parentElement !== moreRow.parentElement || connRow.nextElementSibling !== moreRow) {
          moreRow.parentElement.insertBefore(connRow, moreRow);
        }
      }
    } catch {
      // Ignore mid-reconciliation DOM errors
    }
  }

  function syncMoreNavPopup() {
    if (!isCompactTopNavEnabled() || foldedTopNavItems.length === 0) return;
    const menus = Array.from(
      document.querySelectorAll?.('gem-menu[role="menu"], [role="menu"], [data-base-ui-portal] [role="menu"], [data-base-ui-portal]') || []
    );
    for (const menu of menus) {
      if (!menu || isOwnNode(menu)) continue;
      const nativeMoreLink = menu.querySelector?.('a[href*="/videos"], a[href*="/labs"], a[href*="/customize"]');
      if (!nativeMoreLink || !nativeMoreLink.parentElement) continue;

      const templateMenuItem = nativeMoreLink.closest?.('gem-menu-item, [role="menuitem"]') || nativeMoreLink;
      const listContainer = templateMenuItem.parentElement;
      if (!listContainer) continue;

      const existingHrefs = new Set(
        Array.from(listContainer.querySelectorAll?.('a[href]') || []).map((a) =>
          resolveHrefPathname(a.getAttribute('href') || '').replace(/^\/u\/\d+/i, '').toLowerCase()
        )
      );

      for (const item of foldedTopNavItems) {
        if (existingHrefs.has(item.pathname)) continue;
        if (listContainer.querySelector?.(`[data-gxu-more-path="${item.pathname}"]`)) continue;
        const cloned = templateMenuItem.cloneNode(true);
        cloned.setAttribute('data-gxu-more-folded', 'true');
        cloned.setAttribute('data-gxu-more-path', item.pathname);
        cloned.removeAttribute?.('data-gxu-nav-folded');
        cloned.removeAttribute?.('jslog');
        cloned.classList?.remove?.('active');
        if (cloned.hasAttribute?.('data-active')) cloned.setAttribute('data-active', 'false');

        const clonedLink = cloned.tagName === 'A' ? cloned : (cloned.querySelector?.('a[href]') || cloned);
        clonedLink.setAttribute('href', item.href);
        clonedLink.removeAttribute?.('jslog');
        const clonedIcon = item.iconHost ? item.iconHost.cloneNode(true) : null;
        replaceClonedItemIconAndLabel(cloned, item.label, clonedIcon);
        cloned.addEventListener('click', (e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
          e.preventDefault();
          e.stopPropagation();
          closeActiveMenuOverlay();
          if (item.sourceEl && item.sourceEl.isConnected) {
            item.sourceEl.click();
          } else {
            const base = (typeof document !== 'undefined' && document.baseURI && /^https?:/i.test(document.baseURI))
              ? document.baseURI
              : ORIGIN;
            location.assign(new URL(item.href, base).href);
          }
        });
        listContainer.insertBefore(cloned, templateMenuItem);
        existingHrefs.add(item.pathname);
      }
    }
  }

  function mountProjectsSection() {
    createProjectsSectionDOM();
    for (const dup of Array.from(document.querySelectorAll?.('#gxu-projects-section') || [])) {
      if (dup !== projectsSectionEl) dup.remove?.();
    }
    ensureProjectStateLoaded();
    syncCompactTopNav();
    syncNotebooksReplacement();
    const anchor = findProjectsMountAnchor();
    if (!anchor) {
      setAttrIfChanged(projectsSectionEl, 'data-hidden', 'true');
      if (projectsSectionEl?.parentElement) {
        try {
          projectsSectionEl.remove();
        } catch {
          // Ignore
        }
      }
      return false;
    }

    setAttrIfChanged(projectsSectionEl, 'data-hidden', anchor.collapsed ? 'true' : 'false');
    try {
      const desiredNext = anchor.before || null;
      if (
        desiredNext !== projectsSectionEl &&
        (projectsSectionEl.parentElement !== anchor.parent || projectsSectionEl.nextElementSibling !== desiredNext)
      ) {
        if (!desiredNext || desiredNext.parentElement === anchor.parent) {
          anchor.parent.insertBefore(projectsSectionEl, desiredNext);
        }
      }
    } catch {
      // Avoid interfering with mid-reconciliation DOM transitions
    }
    const convMap = buildNativeSidebarConvMap();
    syncProjectTitlesFromDom(convMap, false);
    renderProjectsSection(false, convMap);
    syncNativeConversationDots(convMap);
    return true;
  }

  let legacyDotsCleaned = false;

  function syncNativeConversationDots(convMapOrFlag = null) {
    if (!legacyDotsCleaned || convMapOrFlag === true) {
      const decorated = document.querySelectorAll?.('[data-gxu-proj-dot], [data-gxu-dot-host]') || [];
      for (const el of decorated) {
        el.removeAttribute?.('data-gxu-proj-dot');
        el.removeAttribute?.('data-gxu-dot-host');
        el.style?.removeProperty?.('--gxu-proj-color');
      }
      legacyDotsCleaned = true;
    }

    const state = ensureProjectStateLoaded();
    const projByConvId = new Map();
    for (const p of state.projects) {
      for (const it of p.items) {
        if (it.convId) projByConvId.set(it.convId, p);
      }
    }

    // Purge any stray .gxu-all-proj-icon inside #gxu-projects-section (icons belong ONLY on All chats)
    for (const stray of Array.from(document.querySelectorAll?.('#gxu-projects-section .gxu-all-proj-icon') || [])) {
      stray.remove?.();
    }

    const links =
      convMapOrFlag instanceof Map
        ? Array.from(convMapOrFlag.values())
        : Array.from(buildNativeSidebarConvMap().values());
    for (const rawLink of links) {
      const link = rawLink.matches?.('a[href*="/app/"]')
        ? rawLink
        : rawLink.querySelector?.('a[href*="/app/"]') || rawLink;
      if (
        projectsSectionEl?.contains?.(link) ||
        link.closest?.('#gxu-projects-section') ||
        link.classList?.contains?.('gxu-proj-chat-link')
      ) {
        continue;
      }
      if (link.getAttribute?.('data-gxu-proj-dot')) link.removeAttribute?.('data-gxu-proj-dot');
      if (link.getAttribute?.('data-gxu-dot-host')) link.removeAttribute?.('data-gxu-dot-host');
      const convId = extractConvIdFromSidebarElement(link);
      const proj = convId ? projByConvId.get(convId) || null : null;
      const titleHost =
        link.querySelector?.('[data-test-id="conversation-title"], [data-testid="conversation-title"], .conversation-title') ||
        link;
      // Clean up any stray icon placed on an outer wrapper outside titleHost
      const outerRow = link.closest?.('[data-test-id="conversation"], [data-testid="conversation"]');
      if (outerRow && outerRow !== titleHost) {
        for (const stray of Array.from(outerRow.querySelectorAll?.('.gxu-all-proj-icon') || [])) {
          if (stray.parentElement !== titleHost) stray.remove?.();
        }
      }
      const existing = titleHost.querySelector?.('.gxu-all-proj-icon') || null;
      if (!proj) {
        if (existing) existing.remove?.();
        continue;
      }
      const iconKey = proj.icon || 'folder';
      if (
        existing &&
        existing.getAttribute?.('data-gxu-all-proj-icon') === proj.id &&
        existing.getAttribute?.('data-gxu-icon-key') === iconKey &&
        existing.getAttribute?.('title') === proj.name
      ) {
        continue;
      }
      if (existing) existing.remove?.();
      const badge = h(
        'span',
        {
          className: 'gxu-all-proj-icon',
          'data-gxu-all-proj-icon': proj.id,
          'data-gxu-icon-key': iconKey,
          title: proj.name,
          'aria-hidden': 'true',
        },
        [makeProjectIconSvg(iconKey, 'currentColor', 14)]
      );
      if (titleHost.firstChild) {
        titleHost.insertBefore(badge, titleHost.firstChild);
      } else {
        titleHost.appendChild(badge);
      }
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

  const MENU_NOTEBOOK_RE = /(?:add to notebook|move to notebook|remove from notebook|添加到笔记本|移至笔记本|从笔记本中?移除)/i;

  function buildNativeProjectMenuRow(id, labelText, iconSvgEl, { withSubmenuArrow = false, templateItem = null } = {}) {
    if (templateItem && typeof templateItem.cloneNode === 'function') {
      const btn = templateItem.cloneNode(true);
      btn.id = id;
      btn.classList?.add?.('gxu-cloned-menu-item');
      btn.removeAttribute?.('data-test-id');
      btn.removeAttribute?.('jslog');
      btn.removeAttribute?.('aria-describedby');
      btn.removeAttribute?.('aria-labelledby');
      btn.removeAttribute?.('data-gxu-nb-hidden');
      btn.setAttribute('aria-label', labelText);
      if (withSubmenuArrow) {
        btn.setAttribute('aria-haspopup', 'menu');
      }

      // 1. Replace icon in-place while preserving exact native icon size (1em matches Luminous/Google Symbols 20px)
      const origSvg = btn.querySelector?.('svg');
      const origIconHost = btn.querySelector?.('mat-icon, .lumi-symbols, .google-symbols, .luminous-symbols, .material-symbols-rounded, [aria-hidden="true"]');
      if (origSvg && origSvg.parentElement) {
        const cls = origSvg.getAttribute?.('class');
        if (cls) iconSvgEl.setAttribute('class', cls);
        iconSvgEl.setAttribute('width', '20');
        iconSvgEl.setAttribute('height', '20');
        iconSvgEl.style.width = '1em';
        iconSvgEl.style.height = '1em';
        iconSvgEl.style.display = 'block';
        iconSvgEl.style.color = 'currentColor';
        origSvg.parentElement.replaceChild(iconSvgEl, origSvg);
      } else if (origIconHost) {
        origIconHost.removeAttribute?.('fonticon');
        origIconHost.removeAttribute?.('data-mat-icon-name');
        clearChildren(origIconHost);
        iconSvgEl.setAttribute('width', '20');
        iconSvgEl.setAttribute('height', '20');
        iconSvgEl.style.width = '1em';
        iconSvgEl.style.height = '1em';
        iconSvgEl.style.display = 'block';
        iconSvgEl.style.color = 'currentColor';
        origIconHost.appendChild(iconSvgEl);
      }

      // 2. Replace visible label text node in-place WITHOUT clobbering <gem-icon> inside .mat-mdc-menu-item-text
      if (!updateMenuOrNavLabelSafely(btn, labelText)) {
        const textChild = Array.from(btn.children || []).find(
          (c) => c !== iconSvgEl && !c.contains?.(iconSvgEl) && (c.textContent || '').trim().length > 0
        );
        if (textChild) {
          textChild.textContent = labelText;
        } else {
          btn.appendChild(h('span', { className: 'gxu-native-menu-label', textContent: labelText }));
        }
      }

      if (withSubmenuArrow) {
        const rowHost = btn.querySelector?.('[data-base-ui-tooltip-trigger], .mat-mdc-menu-item-text') || btn.firstElementChild || btn;
        rowHost.appendChild(
          h('span', { className: 'gxu-submenu-arrow', 'aria-hidden': 'true' }, [
            makeLumiUiSvg('chevron_right', 14),
          ])
        );
      }
      return btn;
    }

    // Fallback if no native template item exists
    const children = [
      iconSvgEl,
      h('span', { className: 'gxu-native-menu-label', textContent: labelText }),
    ];
    if (withSubmenuArrow) {
      children.push(
        h('span', { className: 'gxu-submenu-arrow', 'aria-hidden': 'true' }, [
          makeLumiUiSvg('chevron_right', 14),
        ])
      );
    }
    const btn = h(
      'div',
      {
        id,
        className: 'gxu-menu-project-fallback',
        role: 'menuitem',
        tabindex: '0',
        'aria-label': labelText,
      },
      children
    );
    if (withSubmenuArrow) {
      btn.setAttribute('aria-haspopup', 'menu');
    }
    return btn;
  }

  function syncMenuProjectItem() {
    consumePendingOpenNativeMenu();
    if (projectSubmenuHostMenu && !projectSubmenuHostMenu.isConnected) {
      closeProjectPopups();
    }
    const menus = Array.from(
      document.querySelectorAll?.('[role="menu"], .mat-mdc-menu-panel, .mat-menu-panel') || []
    );
    const replaceNb = isReplaceNotebooksEnabled();
    for (const menu of menus) {
      let container = menu.querySelector?.('.mat-mdc-menu-content, .mat-menu-content') || menu;
      for (let d = 0; d < 3; d++) {
        const ch = Array.from(container.children || []);
        if (
          ch.length === 1 &&
          !ch[0].matches?.('button, a, [role="menuitem"]') &&
          (ch[0].querySelectorAll?.('button, a, [role="menuitem"]').length || 0) > 1
        ) {
          container = ch[0];
        } else {
          break;
        }
      }
      const existingItems = Array.from(container.children || []);

      // Hide/show native "Add to notebook" item according to Replace Notebooks setting
      for (const el of existingItems) {
        if (el.id === 'gxu-menu-project-item' || el.id === 'gxu-menu-project-remove' || el.id === 'gxu-menu-ai-rename') continue;
        if (MENU_NOTEBOOK_RE.test(menuItemLabel(el))) {
          if (replaceNb) {
            setAttrIfChanged(el, 'data-gxu-nb-hidden', 'true');
          } else {
            el.removeAttribute?.('data-gxu-nb-hidden');
          }
        }
      }

      if (container.querySelector?.('#gxu-menu-project-item')) continue;

      let convInfo = null;
      if (isTopRightConversationMenu(menu)) {
        convInfo = getCurrentConversationInfo();
      } else if (isSidebarConversationMenu(menu) && lastSidebarMenuConv && Date.now() - lastSidebarMenuConv.at < 8000) {
        convInfo = lastSidebarMenuConv.info;
      }
      if (!convInfo) continue;

      const deleteItem = existingItems.find((el) => MENU_DELETE_RE.test(menuItemLabel(el)));
      const notebookItem = existingItems.find((el) => MENU_NOTEBOOK_RE.test(menuItemLabel(el)));
      const templateItem =
        existingItems.find(
          (el) =>
            el !== deleteItem &&
            el !== notebookItem &&
            !MENU_DELETE_RE.test(menuItemLabel(el)) &&
            menuItemLabel(el).length > 0
        ) ||
        existingItems[0] ||
        null;

      const currentProj = findProjectByConversation(convInfo.convId);
      const label = uiText('Add to project', '添加到项目');
      const itemBtn = buildNativeProjectMenuRow(
        'gxu-menu-project-item',
        label,
        makeProjectIconSvg('folder', 'currentColor', 16),
        { withSubmenuArrow: true, templateItem }
      );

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

      for (const sibling of existingItems) {
        sibling.addEventListener?.('mouseenter', () => scheduleProjectSubmenuClose(80));
      }

      const insertBeforeTarget = deleteItem || null;
      if (insertBeforeTarget) {
        container.insertBefore(itemBtn, insertBeforeTarget);
      } else {
        container.appendChild(itemBtn);
      }

      if (currentProj) {
        const removeLabel = uiText(`Remove from ${currentProj.name}`, `从「${currentProj.name}」移除`);
        const removeItem = buildNativeProjectMenuRow(
          'gxu-menu-project-remove',
          removeLabel,
          makeLumiUiSvg('undo', 16),
          { templateItem }
        );
        removeItem.addEventListener('mouseenter', () => scheduleProjectSubmenuClose(80));
        removeItem.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          removeConversationFromProjects(convInfo.convId);
          closeProjectPopups();
          closeActiveMenuOverlay();
        });
        if (insertBeforeTarget) {
          container.insertBefore(removeItem, insertBeforeTarget);
        } else {
          container.appendChild(removeItem);
        }
      }

      if (!container.querySelector?.('#gxu-menu-ai-rename')) {
        const aiRenameItem = buildNativeProjectMenuRow(
          'gxu-menu-ai-rename',
          uiText('AI Rename', 'AI 重命名'),
          makeProjectIconSvg('sparkle', 'currentColor', 16),
          { templateItem }
        );
        aiRenameItem.addEventListener('mouseenter', () => scheduleProjectSubmenuClose(80));
        aiRenameItem.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          closeProjectPopups();
          closeActiveMenuOverlay();
          const cfg = loadAutoRenameConfig();
          if (!String(cfg.apiKey || '').trim()) {
            openAutoRenameModal();
            return;
          }
          setTimeout(() => runAiRenameForConversation(convInfo.convId, { force: true, fallbackTitle: convInfo.title }), 120);
        });
        const renameIdx = existingItems.findIndex((el) => /rename|重命名/i.test(menuItemLabel(el)));
        if (renameIdx >= 0) {
          const afterRenameTarget = existingItems[renameIdx + 1] || null;
          if (afterRenameTarget) {
            container.insertBefore(aiRenameItem, afterRenameTarget);
          } else {
            container.appendChild(aiRenameItem);
          }
        } else if (insertBeforeTarget) {
          container.insertBefore(aiRenameItem, insertBeforeTarget);
        } else {
          container.appendChild(aiRenameItem);
        }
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
      const convKey = extractConversationKey();
      if (convKey && !isDraftConversationKey(convKey)) {
        const btn = findModePickerButton();
        if (btn) saveConvModelForConv(convKey, extractModeButtonMeta(btn).modelBase);
      }
    } else if (!nowGenerating && isGenerating) {
      isGenerating = false;
      setTimeout(() => refreshQuota({ force: true }), 1200);
      scheduleAutoRenameCheck(3800);
    }
  }

  // ---------------------------------------------------------------------------
  // Quick @ Connector Preset Button & Native Mention Chip Inserter
  // ---------------------------------------------------------------------------

  const DEFAULT_QUICK_MENTION_PRESETS = [
    { id: 'dual', label: 'Executor + Gemini Dev', tools: ['Executor', 'Gemini Dev'] },
    { id: 'executor', label: 'Executor', tools: ['Executor'] },
    { id: 'gemini_dev', label: 'Gemini Dev', tools: ['Gemini Dev'] },
  ];

  let quickMentionBtnEl = null;
  let quickMentionMenuEl = null;
  let quickMentionInFlight = false;
  let quickMentionLongPressTimer = null;
  let quickMentionLongPressFired = false;
  let quickMentionDoneTimer = null;

  function normalizeMentionName(raw) {
    return String(raw || '')
      .trim()
      .replace(/^@+/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function cloneDefaultQuickMentionPresets() {
    return DEFAULT_QUICK_MENTION_PRESETS.map((p) => ({
      id: p.id,
      label: p.label,
      tools: [...p.tools],
    }));
  }

  function normalizeQuickMentionPresets(raw) {
    if (!Array.isArray(raw)) return cloneDefaultQuickMentionPresets();
    const out = [];
    const seen = new Set();
    for (let i = 0; i < raw.length; i++) {
      const entry = raw[i];
      if (!entry || typeof entry !== 'object') continue;
      const tools = Array.isArray(entry.tools)
        ? entry.tools.map((t) => String(t || '').replace(/^@+/, '').trim()).filter(Boolean)
        : [];
      const dedupTools = [];
      const seenTools = new Set();
      for (const t of tools) {
        const key = normalizeMentionName(t);
        if (!key || seenTools.has(key)) continue;
        seenTools.add(key);
        dedupTools.push(t);
      }
      if (dedupTools.length === 0) continue;
      const label = String(entry.label || '').trim() || dedupTools.join(' + ');
      const id = String(entry.id || `preset_${i + 1}`).trim() || `preset_${i + 1}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, label, tools: dedupTools });
    }
    return out.length > 0 ? out : cloneDefaultQuickMentionPresets();
  }

  function isQuickMentionEnabled() {
    const raw = safeGetStorage(STORAGE_KEYS.quickMentionEnabled);
    if (raw === '0' || raw === 'false') return false;
    return true;
  }

  function setQuickMentionEnabled(enabled) {
    safeSetStorage(STORAGE_KEYS.quickMentionEnabled, enabled ? '1' : '0');
    if (!enabled) closeQuickMentionMenu();
    syncQuickMentionButton();
  }

  function loadQuickMentionPresets() {
    const raw = safeGetStorage(STORAGE_KEYS.quickMentionPresets);
    if (!raw) return cloneDefaultQuickMentionPresets();
    try {
      return normalizeQuickMentionPresets(JSON.parse(raw));
    } catch {
      return cloneDefaultQuickMentionPresets();
    }
  }

  function saveQuickMentionPresets(presets) {
    const normalized = normalizeQuickMentionPresets(presets);
    safeSetStorage(STORAGE_KEYS.quickMentionPresets, JSON.stringify(normalized));
    updateQuickMentionButtonState();
    return normalized;
  }

  function parseQuickMentionPresetsText(text) {
    const lines = String(text || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed = [];
    lines.forEach((line, idx) => {
      const colonIdx = line.indexOf(':');
      const cnColonIdx = line.indexOf('：');
      const splitIdx =
        colonIdx >= 0 && cnColonIdx >= 0
          ? Math.min(colonIdx, cnColonIdx)
          : Math.max(colonIdx, cnColonIdx);
      let label = '';
      let toolsPart = line;
      if (splitIdx > 0) {
        label = line.slice(0, splitIdx).trim();
        toolsPart = line.slice(splitIdx + 1).trim();
      }
      const tools = toolsPart
        .split(/[,，+|]+/)
        .map((t) => t.trim().replace(/^@+/, '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      if (tools.length === 0) return;
      parsed.push({
        id: `preset_${idx + 1}`,
        label: label || tools.join(' + '),
        tools,
      });
    });
    return normalizeQuickMentionPresets(parsed);
  }

  function formatQuickMentionPresetsText(presets) {
    return normalizeQuickMentionPresets(presets)
      .map((p) => `${p.label}: ${p.tools.join(', ')}`)
      .join('\n');
  }

  function makeQuickMentionAtSvg(size = 18) {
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
        'aria-hidden': 'true',
      },
      [
        svg('circle', { cx: '12', cy: '12', r: '4' }),
        svg('path', { d: 'M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94' }),
      ]
    );
  }

  function pickPreferredVisibleElement(selector) {
    if (typeof document.querySelectorAll !== 'function') {
      return document.querySelector?.(selector) || null;
    }
    const list = Array.from(document.querySelectorAll(selector));
    if (list.length === 0) return null;
    if (list.length === 1) return list[0];
    for (const el of list) {
      if (!el.isConnected) continue;
      const rect = el.getBoundingClientRect?.();
      if (rect && rect.width > 0 && rect.height > 0) return el;
    }
    return list[list.length - 1];
  }

  function findComposerEditor() {
    return (
      pickPreferredVisibleElement('[data-test-id="prompt-input"][contenteditable="true"]') ||
      pickPreferredVisibleElement('[data-lexical-editor="true"][contenteditable="true"]') ||
      pickPreferredVisibleElement('input-area-v2 .ql-editor[contenteditable="true"]') ||
      pickPreferredVisibleElement('rich-textarea .ql-editor[contenteditable="true"]') ||
      pickPreferredVisibleElement('[role="textbox"][contenteditable="true"]') ||
      null
    );
  }

  function findComposerInputArea() {
    const editor = findComposerEditor();
    const fromEditor = editor?.closest?.('input-area-v2, .input-area-container, fieldset, .text-input-field, form, [class*="input-area"]');
    if (fromEditor) return fromEditor;
    return (
      pickPreferredVisibleElement('input-area-v2') ||
      pickPreferredVisibleElement('.input-area-container') ||
      null
    );
  }

  function isLexicalEditor(editor) {
    return Boolean(
      editor && (
        editor.getAttribute?.('data-lexical-editor') === 'true' ||
        editor.getAttribute?.('data-test-id') === 'prompt-input'
      )
    );
  }

  function isMentionChipElement(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.getAttribute?.('data-at-mention-chip') === 'true') return true;
    if (node.classList?.contains?.('inline-chip')) return true;
    return false;
  }

  function isWhitespaceOnlyMentionGap(node) {
    if (!node || isMentionChipElement(node)) return false;
    if (node.nodeType !== 3 && node.getAttribute?.('data-lexical-text') !== 'true') return false;
    const txt = node.textContent || '';
    return txt.length > 0 && txt.trim().length === 0;
  }

  function getAttachedMentionTitles(editor = findComposerEditor()) {
    const titles = new Set();
    if (!editor?.querySelectorAll) return titles;
    const chips = editor.querySelectorAll('[data-at-mention-chip="true"], .inline-chip[data-chip-raw-text], .inline-chip-pill');
    for (const chip of chips) {
      const label =
        chip.getAttribute?.('data-doc-chip-title') ||
        chip.querySelector?.('.inline-chip-label')?.textContent ||
        (chip.getAttribute?.('data-chip-raw-text') || '').replace(/^@+/, '') ||
        (chip.getAttribute?.('data-at-mention-chip') === 'true' ? (chip.textContent || '').trim() : '');
      const norm = normalizeMentionName(label);
      if (norm) titles.add(norm);
    }
    return titles;
  }

  function countAttachedMentions(editor = findComposerEditor()) {
    if (!editor?.querySelectorAll) return 0;
    const outerChips = editor.querySelectorAll('.inline-chip[data-chip-raw-text]');
    if (outerChips.length > 0) return outerChips.length;
    return editor.querySelectorAll('[data-at-mention-chip="true"]').length;
  }

  function nextMentionFrame(delayMs = 0) {
    return new Promise((resolve) => {
      if (delayMs > 0) {
        setTimeout(resolve, delayMs);
      } else if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 0);
      }
    });
  }

  function waitForDomCondition(checkFn, timeoutMs = 800, observeTarget = document.body) {
    let initial = null;
    try {
      initial = checkFn();
    } catch {
      initial = null;
    }
    if (initial) return Promise.resolve(initial);
    return new Promise((resolve) => {
      let settled = false;
      let mo = null;
      let pollTimer = null;
      let timeoutId = null;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        try {
          mo?.disconnect();
        } catch {
          // Ignore
        }
        if (pollTimer !== null) clearTimeout(pollTimer);
        if (timeoutId !== null) clearTimeout(timeoutId);
        resolve(val);
      };
      const probe = () => {
        if (settled) return;
        try {
          const val = checkFn();
          if (val) finish(val);
        } catch {
          // Ignore transient probe errors
        }
      };
      if (typeof MutationObserver === 'function' && observeTarget) {
        try {
          mo = new MutationObserver(probe);
          mo.observe(observeTarget, { childList: true, subtree: true, attributes: true });
        } catch {
          mo = null;
        }
      }
      const tick = () => {
        if (settled) return;
        probe();
        if (!settled) pollTimer = setTimeout(tick, 12);
      };
      pollTimer = setTimeout(tick, 12);
      timeoutId = setTimeout(() => finish(null), timeoutMs);
    });
  }

  function findMentionPanel() {
    const direct = document.getElementById('at-mentions-v2-panel');
    if (direct) return direct;
    const panels = document.querySelectorAll?.(
      '.cdk-overlay-pane.at-mentions-menu-redesign-panel [role="menu"], .at-mentions-v2-panel, [data-base-ui-portal] [role="listbox"], [data-base-ui-portal] [role="menu"], [role="listbox"], [role="menu"]'
    ) || [];
    for (const p of panels) {
      if (p.id && p.id.startsWith('gxu-')) continue;
      if (p.closest?.('#gxu-project-modal, #gxu-quick-mention-menu, #gxu-projects-section')) continue;
      if (p.querySelector?.('button.at-mentions-v2-item, [data-item-key], [role="menuitem"], [role="option"]')) {
        if (
          p.id === 'at-mentions-v2-panel' ||
          p.classList?.contains?.('at-mentions-v2-panel') ||
          p.querySelector?.('button.at-mentions-v2-item, [data-item-key]') ||
          (p.getAttribute?.('role') === 'listbox' && p.querySelector?.('[role="option"]'))
        ) {
          return p;
        }
      }
    }
    return null;
  }

  function extractMentionItemTitleCandidates(btn) {
    const titles = [];
    const explicitTitle = btn.querySelector?.('.at-mentions-v2-item-title, [data-test-id="at-mention-title"]')?.textContent || '';
    if (explicitTitle.trim()) titles.push(explicitTitle);
    const ariaLabel = btn.getAttribute?.('aria-label') || '';
    if (ariaLabel.trim()) {
      const ariaHead = ariaLabel.split(/[,，\n]/)[0] || '';
      if (ariaHead.trim()) titles.push(ariaHead);
    }
    const key = btn.getAttribute?.('data-item-key') || '';
    if (key.includes('::')) {
      const keyTail = key.split('::').pop() || '';
      if (keyTail.trim()) titles.push(keyTail);
    }
    if (titles.length === 0) {
      const leafText = Array.from(btn.querySelectorAll?.('span, div, p') || [])
        .map((el) => ((el.children?.length || 0) === 0 ? (el.textContent || '').trim() : ''))
        .find((t) => t.length > 0);
      if (leafText) {
        titles.push(leafText);
      } else {
        const firstLine = String(btn.innerText || btn.textContent || '')
          .split(/\r?\n/)
          .map((s) => s.trim())
          .find(Boolean) || '';
        if (firstLine) titles.push(firstLine);
      }
    }
    return titles.map(normalizeMentionName).filter(Boolean);
  }

  function findMentionMenuItem(panel, toolName, { allowPartial = false } = {}) {
    if (!panel) return null;
    const target = normalizeMentionName(toolName);
    if (!target) return null;
    const buttons = Array.from(
      panel.querySelectorAll?.('button.at-mentions-v2-item, button[role="menuitem"], [role="menuitem"], [role="option"]') || []
    );
    let prefixMatch = null;
    for (const btn of buttons) {
      const candidates = extractMentionItemTitleCandidates(btn);
      if (candidates.some((c) => c === target)) {
        return btn;
      }
      if (allowPartial && !prefixMatch && candidates.some((c) => c.startsWith(target))) {
        prefixMatch = btn;
      }
    }
    return allowPartial ? prefixMatch : null;
  }

  function insertEditorText(editor, text) {
    if (!editor) return false;
    editor.focus?.();
    try {
      if (typeof document.execCommand === 'function' && document.execCommand('insertText', false, text)) {
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      if (typeof InputEvent === 'function') {
        editor.dispatchEvent?.(
          new InputEvent('beforeinput', {
            bubbles: true,
            cancelable: true,
            inputType: 'insertText',
            data: text,
          })
        );
      }
    } catch {
      // Ignore
    }
    const targetBlock = editor.querySelector?.('p') || editor;
    if (typeof document.createTextNode === 'function' && targetBlock.appendChild) {
      targetBlock.appendChild(document.createTextNode(text));
    } else {
      targetBlock.textContent = (targetBlock.textContent || '') + text;
    }
    try {
      editor.dispatchEvent?.(
        typeof InputEvent === 'function'
          ? new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })
          : new Event('input', { bubbles: true })
      );
    } catch {
      // Ignore
    }
    return true;
  }

  function deleteEditorCharsBeforeCaret(editor, count) {
    if (!editor || count <= 0) return;
    editor.focus?.();
    if (typeof document.execCommand === 'function') {
      for (let i = 0; i < count; i++) {
        try {
          document.execCommand('delete', false);
        } catch {
          break;
        }
      }
      return;
    }
    const targetBlock = editor.querySelector?.('p') || editor;
    const cur = targetBlock.textContent || '';
    if (cur.length >= count) {
      targetBlock.textContent = cur.slice(0, cur.length - count);
    }
  }

  async function moveCaretToMentionSlot(editor) {
    if (!editor) return { addedGuardSpace: false };
    editor.focus?.();
    const paragraphs = editor.querySelectorAll?.('p');
    const lastP = paragraphs && paragraphs.length > 0 ? paragraphs[paragraphs.length - 1] : editor;
    if (typeof window.getSelection === 'function' && typeof document.createRange === 'function') {
      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.selectNodeContents(lastP);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
    const nodes = Array.from(lastP.childNodes || []).filter((n) => !(n.nodeType === 1 && n.tagName === 'BR'));
    let needsSpace = false;
    if (nodes.length > 0) {
      const tail = nodes[nodes.length - 1];
      if (isMentionChipElement(tail)) {
        needsSpace = true;
      } else {
        const txt = (tail.textContent || '').split(String.fromCharCode(8203)).join('');
        if (txt.length > 0 && txt[txt.length - 1].trim().length > 0) {
          needsSpace = true;
        }
      }
    }
    if (needsSpace) {
      insertEditorText(editor, ' ');
      await nextMentionFrame(0);
    }
    return { addedGuardSpace: needsSpace };
  }



  function moveCaretToEnd(editor) {
    if (!editor) return;
    editor.focus?.();
    if (typeof window.getSelection !== 'function' || typeof document.createRange !== 'function') return;
    const sel = window.getSelection();
    if (!sel) return;
    const paragraphs = editor.querySelectorAll?.('p');
    const target = paragraphs && paragraphs.length > 0 ? paragraphs[paragraphs.length - 1] : editor;
    const range = document.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  async function insertSingleMentionTool(editor, toolName, { isLast = false } = {}) {
    const targetNorm = normalizeMentionName(toolName);
    const { addedGuardSpace } = await moveCaretToMentionSlot(editor);
    const chipsBefore = countAttachedMentions(editor);
    let typedChars = 1;
    insertEditorText(editor, '@');

    let panel = await waitForDomCondition(() => findMentionPanel(), 850);
    if (!panel) {
      deleteEditorCharsBeforeCaret(editor, typedChars);
      if (addedGuardSpace) deleteEditorCharsBeforeCaret(editor, 1);
      return false;
    }

    let itemBtn = findMentionMenuItem(panel, toolName, { allowPartial: false });
    if (!itemBtn) {
      // Filter the mention list by typing the connector name so virtualized/long lists surface it
      insertEditorText(editor, toolName);
      typedChars += toolName.length;
      itemBtn = await waitForDomCondition(() => {
        const livePanel = findMentionPanel();
        return livePanel ? findMentionMenuItem(livePanel, toolName, { allowPartial: false }) : null;
      }, 650);
      if (!itemBtn) {
        const livePanel = findMentionPanel();
        itemBtn = livePanel ? findMentionMenuItem(livePanel, toolName, { allowPartial: true }) : null;
      }
    }

    if (!itemBtn) {
      deleteEditorCharsBeforeCaret(editor, typedChars);
      if (addedGuardSpace) deleteEditorCharsBeforeCaret(editor, 1);
      return false;
    }

    itemBtn.click?.();
    const attachedOk = Boolean(
      await waitForDomCondition(
        () =>
          getAttachedMentionTitles(editor).has(targetNorm) || countAttachedMentions(editor) > chipsBefore
            ? true
            : null,
        700,
        editor
      )
    );
    if (!isLast) {
      await waitForDomCondition(() => (!findMentionPanel() ? true : null), 200);
    }
    return attachedOk;
  }

  async function insertQuickMentionTools(toolNames) {
    const requested = (Array.isArray(toolNames) ? toolNames : [])
      .map((t) => String(t || '').replace(/^@+/, '').trim())
      .filter(Boolean);
    if (requested.length === 0) return { ok: false, reason: 'empty', inserted: [], skipped: [], missing: [] };
    if (quickMentionInFlight) return { ok: false, reason: 'busy', inserted: [], skipped: [], missing: [] };

    const editor = findComposerEditor();
    if (!editor) return { ok: false, reason: 'no_editor', inserted: [], skipped: [], missing: requested };

    closeQuickMentionMenu();
    const existing = getAttachedMentionTitles(editor);
    const skipped = [];
    const pending = [];
    for (const name of requested) {
      const norm = normalizeMentionName(name);
      if (existing.has(norm)) {
        skipped.push(name);
      } else {
        existing.add(norm);
        pending.push(name);
      }
    }

    if (pending.length === 0) {
      moveCaretToEnd(editor);
      flashQuickMentionDone();
      updateQuickMentionButtonState();
      return { ok: true, inserted: [], skipped, missing: [] };
    }

    quickMentionInFlight = true;
    setAttrIfChanged(quickMentionBtnEl, 'data-busy', 'true');
    document.documentElement?.classList?.add('gxu-quick-mention-stealth');

    const inserted = [];
    const missing = [];
    try {
      for (let i = 0; i < pending.length; i++) {
        const toolName = pending[i];
        const ok = await insertSingleMentionTool(editor, toolName, { isLast: i === pending.length - 1 });
        if (ok) inserted.push(toolName);
        else missing.push(toolName);
      }
      moveCaretToEnd(editor);
    } finally {
      document.documentElement?.classList?.remove('gxu-quick-mention-stealth');
      quickMentionInFlight = false;
      setAttrIfChanged(quickMentionBtnEl, 'data-busy', 'false');
      updateQuickMentionButtonState();
    }

    if (inserted.length > 0 && missing.length === 0) {
      flashQuickMentionDone();
    }
    return { ok: missing.length === 0, inserted, skipped, missing };
  }

  function flashQuickMentionDone() {
    if (!quickMentionBtnEl) return;
    if (quickMentionDoneTimer) clearTimeout(quickMentionDoneTimer);
    setAttrIfChanged(quickMentionBtnEl, 'data-done', 'true');
    quickMentionDoneTimer = setTimeout(() => {
      setAttrIfChanged(quickMentionBtnEl, 'data-done', 'false');
    }, 650);
  }

  function updateQuickMentionButtonState() {
    if (!quickMentionBtnEl) return;
    const attached = getAttachedMentionTitles();
    const presets = loadQuickMentionPresets();
    const primaryTools = presets[0]?.tools || [];
    const hasAllPrimary =
      primaryTools.length > 0 && primaryTools.every((t) => attached.has(normalizeMentionName(t)));
    const hasAny = attached.size > 0;
    setAttrIfChanged(quickMentionBtnEl, 'data-active', hasAllPrimary || hasAny ? 'true' : 'false');
  }

  function closeQuickMentionMenu() {
    if (quickMentionMenuEl) {
      setAttrIfChanged(quickMentionMenuEl, 'data-open', 'false');
    }
    if (quickMentionBtnEl) {
      setAttrIfChanged(quickMentionBtnEl, 'data-open', 'false');
      setAttrIfChanged(quickMentionBtnEl, 'aria-expanded', 'false');
    }
  }

  function ensureQuickMentionMenuDOM() {
    if (!quickMentionMenuEl) {
      quickMentionMenuEl = h('div', {
        className: 'gxu-floating-menu gxu-quick-mention-menu',
        id: 'gxu-quick-mention-menu',
        role: 'menu',
        'data-open': 'false',
      });
      quickMentionMenuEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      quickMentionMenuEl.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      quickMentionMenuEl.addEventListener('click', (e) => e.stopPropagation());
    }
    if (document.body && quickMentionMenuEl.parentElement !== document.body) {
      document.body.appendChild(quickMentionMenuEl);
    }
  }

  function renameToolAcrossQuickMentionPresets(presets, oldName, newName) {
    const oldClean = String(oldName || '').replace(/^@+/, '').trim();
    const newClean = String(newName || '').replace(/^@+/, '').trim();
    const oldNorm = normalizeMentionName(oldClean);
    if (!oldNorm || !newClean) return presets;
    return (Array.isArray(presets) ? presets : []).map((preset) => {
      const oldTools = Array.isArray(preset.tools) ? preset.tools : [];
      let changed = false;
      const seen = new Set();
      const nextTools = [];
      for (const t of oldTools) {
        const replaced = normalizeMentionName(t) === oldNorm ? newClean : t;
        if (normalizeMentionName(t) === oldNorm) changed = true;
        const norm = normalizeMentionName(replaced);
        if (norm && !seen.has(norm)) {
          seen.add(norm);
          nextTools.push(replaced);
        }
      }
      if (!changed) return preset;
      const oldAutoLabel = oldTools.join(' + ');
      const curLabel = String(preset.label || '').trim();
      const nextLabel =
        !curLabel || curLabel === oldAutoLabel
          ? nextTools.join(' + ')
          : curLabel.replace(new RegExp(oldClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), newClean);
      return { ...preset, label: nextLabel, tools: nextTools };
    });
  }

  function openQuickMentionPresetsModal() {
    ensureProjectFloatingDOM();
    closeQuickMentionMenu();
    closeProjectPopups();
    clearChildren(projectModalBackdropEl);

    let draftPresets = loadQuickMentionPresets().map((p) => ({
      id: p.id || `preset_${Math.random().toString(36).slice(2, 8)}`,
      label: p.label || (p.tools || []).join(' + '),
      tools: Array.isArray(p.tools) ? p.tools.slice() : [],
    }));
    let renamingTool = null;

    const collectPoolTools = () => {
      const pool = [];
      const seen = new Set();
      for (const p of draftPresets) {
        for (const t of p.tools) {
          const norm = normalizeMentionName(t);
          if (norm && !seen.has(norm)) {
            seen.add(norm);
            pool.push(t);
          }
        }
      }
      return pool;
    };

    const poolBox = h('div', { className: 'gxu-qm-pool', id: 'gxu-qm-tool-pool' });
    const listBox = h('div', { className: 'gxu-qm-list', id: 'gxu-qm-preset-list' });

    const renderEditor = () => {
      clearChildren(poolBox);
      const pool = collectPoolTools();
      poolBox.appendChild(
        h('div', {
          className: 'gxu-qm-section-label',
          textContent: uiText(
            'Tools (click any tool to rename across all presets)',
            '工具列表（点击任意工具即可一键批量改名，自动同步所有预设）'
          ),
        })
      );
      const poolRow = h('div', { className: 'gxu-qm-chip-row' });
      for (const tool of pool) {
        const chip = h('button', {
          type: 'button',
          className: 'gxu-qm-chip',
          'data-pool-tool': tool,
          'data-selected': renamingTool === tool ? 'true' : 'false',
          textContent: `@${tool} ✎`,
        });
        chip.addEventListener('click', () => {
          renamingTool = renamingTool === tool ? null : tool;
          renderEditor();
        });
        poolRow.appendChild(chip);
      }
      poolBox.appendChild(poolRow);

      if (renamingTool) {
        const renameInput = h('input', {
          type: 'text',
          className: 'gxu-qm-inline-input',
          id: 'gxu-qm-rename-input',
          value: renamingTool,
          placeholder: uiText('New tool name', '输入新工具名'),
        });
        const applyRename = () => {
          const nextName = renameInput.value.replace(/^@+/, '').trim();
          if (nextName && normalizeMentionName(nextName) !== normalizeMentionName(renamingTool)) {
            draftPresets = renameToolAcrossQuickMentionPresets(draftPresets, renamingTool, nextName);
          }
          renamingTool = null;
          renderEditor();
        };
        renameInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            applyRename();
          } else if (e.key === 'Escape') {
            renamingTool = null;
            renderEditor();
          }
        });
        const applyBtn = h('button', {
          type: 'button',
          className: 'gxu-qm-chip',
          'data-selected': 'true',
          id: 'gxu-qm-rename-apply',
          textContent: uiText('Rename all', '全部替换'),
        });
        applyBtn.addEventListener('click', applyRename);
        poolBox.appendChild(h('div', { className: 'gxu-qm-rename-row' }, [renameInput, applyBtn]));
        setTimeout(() => {
          renameInput.focus?.();
          renameInput.select?.();
        }, 10);
      }

      clearChildren(listBox);
      draftPresets.forEach((preset, idx) => {
        const autoTitle = preset.tools.length > 0 ? preset.tools.join(' + ') : uiText('(Empty preset)', '（空预设）');
        const headChildren = [h('span', { textContent: autoTitle })];
        if (idx === 0) {
          headChildren.push(h('span', { className: 'gxu-qm-row-badge', textContent: uiText('#1 Default', '#1 默认') }));
        }
        const actions = h('div', { className: 'gxu-qm-row-actions' });
        if (idx > 0) {
          const upBtn = h('button', { type: 'button', className: 'gxu-qm-icon-btn', title: uiText('Move up', '上移'), textContent: '↑' });
          upBtn.addEventListener('click', () => {
            const tmp = draftPresets[idx - 1];
            draftPresets[idx - 1] = draftPresets[idx];
            draftPresets[idx] = tmp;
            renderEditor();
          });
          actions.appendChild(upBtn);
        }
        if (idx < draftPresets.length - 1) {
          const downBtn = h('button', { type: 'button', className: 'gxu-qm-icon-btn', title: uiText('Move down', '下移'), textContent: '↓' });
          downBtn.addEventListener('click', () => {
            const tmp = draftPresets[idx + 1];
            draftPresets[idx + 1] = draftPresets[idx];
            draftPresets[idx] = tmp;
            renderEditor();
          });
          actions.appendChild(downBtn);
        }
        if (draftPresets.length > 1) {
          const delBtn = h('button', { type: 'button', className: 'gxu-qm-icon-btn', title: uiText('Delete preset', '删除预设'), textContent: '×' });
          delBtn.addEventListener('click', () => {
            draftPresets.splice(idx, 1);
            renderEditor();
          });
          actions.appendChild(delBtn);
        }

        const chipsRow = h('div', { className: 'gxu-qm-chip-row' });
        const selectedNorms = new Set(preset.tools.map(normalizeMentionName));
        for (const t of preset.tools) {
          const chip = h(
            'button',
            {
              type: 'button',
              className: 'gxu-qm-chip',
              'data-selected': 'true',
              title: uiText('Click to remove', '点击移除'),
            },
            [h('span', { textContent: `@${t}` }), h('span', { className: 'gxu-qm-chip-x', textContent: '×' })]
          );
          chip.addEventListener('click', () => {
            preset.tools = preset.tools.filter((x) => normalizeMentionName(x) !== normalizeMentionName(t));
            preset.label = preset.tools.join(' + ');
            renderEditor();
          });
          chipsRow.appendChild(chip);
        }
        // Quick-add pills for other tools already in the pool
        for (const poolTool of pool) {
          if (selectedNorms.has(normalizeMentionName(poolTool))) continue;
          const addPoolChip = h('button', {
            type: 'button',
            className: 'gxu-qm-chip',
            title: uiText('Click to add to this preset', '点击加入此预设'),
            textContent: `+ ${poolTool}`,
          });
          addPoolChip.addEventListener('click', () => {
            preset.tools.push(poolTool);
            preset.label = preset.tools.join(' + ');
            renderEditor();
          });
          chipsRow.appendChild(addPoolChip);
        }

        const addToolInput = h('input', {
          type: 'text',
          className: 'gxu-qm-inline-input',
          placeholder: uiText('+ Type tool name & Enter', '+ 输入工具名回车添加'),
        });
        const commitNewTool = () => {
          const parts = addToolInput.value
            .split(/[,，+]+/)
            .map((s) => s.replace(/^@+/, '').trim())
            .filter(Boolean);
          if (!parts.length) return;
          for (const part of parts) {
            if (!preset.tools.some((x) => normalizeMentionName(x) === normalizeMentionName(part))) {
              preset.tools.push(part);
            }
          }
          preset.label = preset.tools.join(' + ');
          addToolInput.value = '';
          renderEditor();
        };
        addToolInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            commitNewTool();
          }
        });
        addToolInput.addEventListener('blur', commitNewTool);
        chipsRow.appendChild(addToolInput);

        const rowEl = h('div', { className: 'gxu-qm-row', 'data-preset-index': String(idx) }, [
          h('div', { className: 'gxu-qm-row-head' }, [
            h('div', { className: 'gxu-qm-row-title' }, headChildren),
            actions,
          ]),
          chipsRow,
        ]);
        listBox.appendChild(rowEl);
      });
    };

    const addPresetBtn = h('button', {
      type: 'button',
      className: 'gxu-qm-add-preset',
      id: 'gxu-qm-add-preset',
      textContent: uiText('+ Add preset', '+ 新增预设'),
    });
    addPresetBtn.addEventListener('click', () => {
      draftPresets.push({ id: `preset_${Date.now()}`, label: '', tools: [] });
      renderEditor();
    });

    const closeModal = () => {
      projectModalBackdropEl.setAttribute('data-open', 'false');
    };

    const resetBtn = h('button', {
      type: 'button',
      className: 'gxu-modal-btn',
      textContent: uiText('Reset defaults', '恢复默认'),
    });
    resetBtn.addEventListener('click', () => {
      draftPresets = cloneDefaultQuickMentionPresets().map((p) => ({ ...p, tools: p.tools.slice() }));
      renamingTool = null;
      renderEditor();
    });

    const cancelBtn = h('button', {
      type: 'button',
      className: 'gxu-modal-btn',
      textContent: uiText('Cancel', '取消'),
    });
    cancelBtn.addEventListener('click', closeModal);

    const saveBtn = h('button', {
      type: 'button',
      className: 'gxu-modal-btn',
      'data-primary': 'true',
      id: 'gxu-qm-save-btn',
      textContent: uiText('Save', '保存'),
    });
    saveBtn.addEventListener('click', () => {
      const cleaned = draftPresets
        .filter((p) => p.tools.length > 0)
        .map((p, i) => ({
          id: p.id || `preset_${i + 1}`,
          label: p.tools.join(' + '),
          tools: p.tools.slice(),
        }));
      saveQuickMentionPresets(cleaned.length > 0 ? cleaned : cloneDefaultQuickMentionPresets());
      closeModal();
    });

    renderEditor();

    const card = h('div', { className: 'gxu-modal-card gxu-qm-modal-card', role: 'dialog', 'aria-modal': 'true' }, [
      h('div', { className: 'gxu-modal-title', textContent: uiText('Quick @ tool presets', '快捷 @ 工具预设') }),
      poolBox,
      listBox,
      addPresetBtn,
      h('div', { className: 'gxu-modal-actions' }, [resetBtn, cancelBtn, saveBtn]),
    ]);
    card.addEventListener('pointerdown', (e) => e.stopPropagation());
    card.addEventListener('click', (e) => e.stopPropagation());

    projectModalBackdropEl.appendChild(card);
    projectModalBackdropEl.setAttribute('data-open', 'true');
  }

  const DEFAULT_QUICK_PROMPT_PRESETS = [];

  function makeQuickPromptPreset(label, text) {
    if (typeof text !== 'string' || !text.trim()) return null;
    const trimmed = text.trim();
    return {
      label: (typeof label === 'string' && label.trim()) || Array.from(trimmed).slice(0, 14).join(''),
      text: trimmed,
    };
  }

  function loadQuickPromptPresets() {
    try {
      const raw = JSON.parse(safeGetStorage(STORAGE_KEYS.quickPromptPresets));
      if (Array.isArray(raw)) {
        return raw.map((p) => makeQuickPromptPreset(p?.label, p?.text)).filter(Boolean);
      }
    } catch {
      // Fall back to the built-in presets if storage is unreadable.
    }
    return DEFAULT_QUICK_PROMPT_PRESETS;
  }

  function parseQuickPromptPresetsText(value) {
    return value.split(/\r?\n/).map((line) => {
      const separator = line.indexOf('|');
      return separator < 0
        ? makeQuickPromptPreset('', line)
        : makeQuickPromptPreset(line.slice(0, separator), line.slice(separator + 1));
    }).filter(Boolean);
  }

  function findQuickPromptEditor() {
    return findComposerEditor() || pickPreferredVisibleElement(
      'input-area-v2 :is([contenteditable="true"], textarea), ' +
      '.input-area-container :is([contenteditable="true"], textarea), textarea[data-test-id="prompt-input"]'
    );
  }

  function insertQuickPromptText(promptText) {
    const text = promptText.trim();
    const editor = findQuickPromptEditor();
    if (!editor || !text || editor.disabled || editor.readOnly) return false;

    const isTextarea = editor.tagName === 'TEXTAREA';
    const current = isTextarea ? editor.value : (editor.innerText ?? editor.textContent ?? '').replace(/\u200b/g, '');
    const focusEnd = () => {
      if (isTextarea) {
        editor.focus();
        editor.setSelectionRange(editor.value.length, editor.value.length);
      } else {
        editor.focus();
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
    };
    if (current.trim().includes(text)) {
      focusEnd();
      return true;
    }

    let addition = (current.trim() && !/\s$/.test(current) ? '\n' : '') + text;
    focusEnd();
    // Native editing preserves undo and lets the live editor reconcile the input event.
    try {
      // A soft break adds one newline without creating a new editor paragraph.
      if (!isTextarea && addition.startsWith('\n') && document.execCommand('insertLineBreak')) addition = text;
      if (document.execCommand('insertText', false, addition)) return true;
    } catch {
      // Fall back to a plain-text edit, never HTML or the mention flow.
    }
    if (isTextarea) {
      editor.setRangeText(addition, current.length, current.length, 'end');
    } else {
      const range = window.getSelection()?.rangeCount ? window.getSelection().getRangeAt(0) : null;
      if (!range || !editor.contains(range.endContainer)) return false;
      const fragment = document.createDocumentFragment();
      addition.split('\n').forEach((line, index) => {
        if (index) fragment.appendChild(document.createElement('br'));
        if (line) fragment.appendChild(document.createTextNode(line));
      });
      range.insertNode(fragment);
    }
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: addition }));
    focusEnd();
    return true;
  }

  function openQuickPromptPresetsModal() {
    ensureProjectFloatingDOM();
    closeQuickMentionMenu();
    closeProjectPopups();
    clearChildren(projectModalBackdropEl);

    const title = uiText('Customize prompts', '自定义提示词');
    const textarea = h('textarea', {
      className: 'gxu-qm-textarea',
      id: 'gxu-qp-presets-input',
      'aria-label': title,
      'aria-describedby': 'gxu-qp-presets-hint',
      spellcheck: 'false',
    });
    const fill = (presets) => {
      textarea.value = presets.map((p) => `${p.label} | ${p.text}`).join('\n');
    };
    fill(loadQuickPromptPresets());

    const close = () => {
      projectModalBackdropEl.setAttribute('data-open', 'false');
      quickMentionBtnEl?.focus();
    };
    const reset = h('button', { type: 'button', className: 'gxu-modal-btn', textContent: uiText('Clear', '清空') });
    reset.addEventListener('click', () => {
      fill(DEFAULT_QUICK_PROMPT_PRESETS);
      textarea.focus();
    });
    const cancel = h('button', { type: 'button', className: 'gxu-modal-btn', textContent: uiText('Cancel', '取消') });
    cancel.addEventListener('click', close);
    const save = h('button', {
      type: 'button', className: 'gxu-modal-btn', 'data-primary': 'true', textContent: uiText('Save', '保存'),
    });
    save.addEventListener('click', () => {
      safeSetStorage(STORAGE_KEYS.quickPromptPresets, JSON.stringify(parseQuickPromptPresetsText(textarea.value)));
      close();
    });
    const card = h('div', {
      className: 'gxu-modal-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'gxu-qp-presets-title',
    }, [
      h('div', { className: 'gxu-modal-title', id: 'gxu-qp-presets-title', textContent: title }),
      h('div', {
        className: 'gxu-qm-hint', id: 'gxu-qp-presets-hint',
        textContent: uiText(
          'One prompt per line: Title | Prompt. Without |, the first 14 characters become the title.',
          '每行一条，格式为「标题 | 提示词正文」。不写 | 时，取前 14 个字作标题。'
        ),
      }),
      textarea,
      h('div', { className: 'gxu-modal-actions' }, [reset, cancel, save]),
    ]);
    card.addEventListener('pointerdown', (e) => e.stopPropagation());
    card.addEventListener('click', (e) => e.stopPropagation());
    projectModalBackdropEl.appendChild(card);
    projectModalBackdropEl.setAttribute('data-open', 'true');
    textarea.focus();
  }

  function openQuickMentionMenu(anchorRect) {
    ensureQuickMentionMenuDOM();
    closeProjectPopups();
    clearChildren(quickMentionMenuEl);

    const presets = loadQuickMentionPresets();
    const attached = getAttachedMentionTitles();

    quickMentionMenuEl.appendChild(
      h('div', { className: 'gxu-qm-header' }, [
        h('span', { textContent: uiText('Quick @ connectors', '快捷 @ 连接器') }),
        h('span', { textContent: uiText('Long-press = #1', '长按 = 第1项') }),
      ])
    );

    presets.forEach((preset, idx) => {
      const allAttached =
        preset.tools.length > 0 && preset.tools.every((t) => attached.has(normalizeMentionName(t)));
      const subText = preset.tools.map((t) => `@${t}`).join('  ');
      const itemBtn = h(
        'button',
        {
          type: 'button',
          className: 'gxu-fm-item gxu-qm-item',
          role: 'menuitem',
          'data-preset-id': preset.id,
        },
        [
          makeProjectIconSvg('extension', 'currentColor', 18),
          h('span', { className: 'gxu-qm-item-body' }, [
            h('span', { className: 'gxu-fm-label gxu-qm-item-title', textContent: preset.label }),
            h('span', { className: 'gxu-qm-sub gxu-qm-item-sub', textContent: subText }),
          ]),
          allAttached
            ? h('span', { className: 'gxu-fm-check' }, [makeLumiUiSvg('check', 16)])
            : idx < 9
              ? h('span', { className: 'gxu-qm-kbd', textContent: `Alt+${idx + 1}` })
              : null,
        ]
      );
      itemBtn.addEventListener('click', () => {
        insertQuickMentionTools(preset.tools);
      });
      quickMentionMenuEl.appendChild(itemBtn);
    });

    const manageBtn = h('button', { type: 'button', className: 'gxu-fm-item', role: 'menuitem' }, [
      makeLumiUiSvg('edit', 18),
      h('span', { className: 'gxu-fm-label', textContent: uiText('Customize @ presets…', '自定义 @ 预设…') }),
    ]);
    manageBtn.addEventListener('click', () => {
      openQuickMentionPresetsModal();
    });
    quickMentionMenuEl.appendChild(manageBtn);
    quickMentionMenuEl.appendChild(h('div', { className: 'gxu-fm-sep', role: 'separator' }));
    quickMentionMenuEl.appendChild(h('div', {
      className: 'gxu-qm-header', textContent: uiText('Quick prompts', '快捷提示词'),
    }));

    loadQuickPromptPresets().forEach((preset, idx) => {
      const shortcut = idx < 9 ? 'Alt+Shift+' + (idx + 1) : null;
      const item = h('button', {
        type: 'button', className: 'gxu-fm-item gxu-qm-item', role: 'menuitem',
        ...(shortcut ? { 'aria-keyshortcuts': shortcut } : {}),
      }, [
        svg('svg', {
          viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6',
          'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
        }, [svg('path', { d: 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 0v5h5M8.5 12h7m-7 4h7' })]),
        h('span', { className: 'gxu-qm-item-body' }, [
          h('span', { className: 'gxu-fm-label gxu-qm-item-title', textContent: preset.label }),
          h('span', { className: 'gxu-qm-sub gxu-qm-item-sub', textContent: preset.text, title: preset.text }),
        ]),
        shortcut ? h('span', { className: 'gxu-qm-kbd', textContent: shortcut }) : null,
      ]);
      item.addEventListener('click', () => {
        closeQuickMentionMenu();
        insertQuickPromptText(preset.text);
      });
      quickMentionMenuEl.appendChild(item);
    });
    const managePrompts = h('button', { type: 'button', className: 'gxu-fm-item', role: 'menuitem' }, [
      makeLumiUiSvg('edit', 18),
      h('span', { className: 'gxu-fm-label', textContent: uiText('Customize prompts…', '自定义提示词…') }),
    ]);
    managePrompts.addEventListener('click', openQuickPromptPresetsModal);
    quickMentionMenuEl.appendChild(managePrompts);

    setAttrIfChanged(quickMentionMenuEl, 'data-open', 'true');
    quickMentionMenuEl.scrollTop = 0;
    if (quickMentionBtnEl) {
      setAttrIfChanged(quickMentionBtnEl, 'data-open', 'true');
      setAttrIfChanged(quickMentionBtnEl, 'aria-expanded', 'true');
    }
    positionFloatingMenu(quickMentionMenuEl, anchorRect || quickMentionBtnEl?.getBoundingClientRect?.());
  }

  function createQuickMentionButtonDOM() {
    if (quickMentionBtnEl) return quickMentionBtnEl;
    quickMentionBtnEl = h(
      'button',
      {
        type: 'button',
        id: 'gxu-quick-mention-btn',
        className: 'gxu-quick-mention-btn',
        'aria-label': uiText('Quick @ tools', '快捷 @ 工具'),
        'aria-haspopup': 'menu',
        'aria-expanded': 'false',
        title: uiText(
          'Quick @ tools · Click: presets · Long-press / Right-click: default preset',
          '快捷 @ 工具 · 单击选预设 · 长按 / 右键插默认预设'
        ),
      },
      [makeQuickMentionAtSvg(18)]
    );

    quickMentionBtnEl.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    quickMentionBtnEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.button && e.button !== 0) return;
      quickMentionLongPressFired = false;
      if (quickMentionLongPressTimer) clearTimeout(quickMentionLongPressTimer);
      quickMentionLongPressTimer = setTimeout(() => {
        quickMentionLongPressTimer = null;
        quickMentionLongPressFired = true;
        const primary = loadQuickMentionPresets()[0];
        if (primary) insertQuickMentionTools(primary.tools);
      }, 420);
    });

    const cancelLongPress = () => {
      if (quickMentionLongPressTimer) {
        clearTimeout(quickMentionLongPressTimer);
        quickMentionLongPressTimer = null;
      }
    };
    quickMentionBtnEl.addEventListener('pointerup', cancelLongPress);
    quickMentionBtnEl.addEventListener('pointercancel', cancelLongPress);
    quickMentionBtnEl.addEventListener('pointerleave', cancelLongPress);

    quickMentionBtnEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cancelLongPress();
      const primary = loadQuickMentionPresets()[0];
      if (primary) insertQuickMentionTools(primary.tools);
    });

    quickMentionBtnEl.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (quickMentionLongPressFired) {
        quickMentionLongPressFired = false;
        return;
      }
      const isOpen = quickMentionMenuEl?.getAttribute('data-open') === 'true';
      if (isOpen) {
        closeQuickMentionMenu();
      } else {
        openQuickMentionMenu(quickMentionBtnEl.getBoundingClientRect?.());
      }
    });

    return quickMentionBtnEl;
  }

  function findCarbonLeadingActionsHost(inputArea, editor) {
    if (!inputArea?.querySelectorAll) return null;
    const buttons = Array.from(inputArea.querySelectorAll('button'));
    let plusBtn = null;
    for (const b of buttons) {
      if (b.id === 'gxu-quick-mention-btn') continue;
      const dt = (b.getAttribute?.('data-test-id') || b.getAttribute?.('data-testid') || '').toLowerCase();
      if (dt === 'bard-mode-menu-button') continue;
      const aria = (b.getAttribute?.('aria-label') || '').toLowerCase();
      const txt = (b.innerText || b.textContent || '').trim().toLowerCase();
      if (
        aria.includes('input menu') ||
        aria.includes('输入菜单') ||
        aria.includes('輸入選單') ||
        aria.includes('打开菜单') ||
        aria.includes('upload') ||
        aria.includes('add file') ||
        aria.includes('attach') ||
        aria.includes('添加') ||
        aria.includes('上传') ||
        aria.includes('上傳') ||
        aria.includes('附件') ||
        aria.includes('插入') ||
        txt === 'plus' ||
        txt === 'add'
      ) {
        plusBtn = b;
        break;
      }
    }
    if (!plusBtn) {
      for (const b of buttons) {
        if (b.id === 'gxu-quick-mention-btn') continue;
        if (editor && editor.contains?.(b)) continue;
        if ((b.getAttribute?.('type') || '').toLowerCase() === 'submit') continue;
        const dt = (b.getAttribute?.('data-test-id') || b.getAttribute?.('data-testid') || '').toLowerCase();
        if (dt === 'bard-mode-menu-button' || dt.includes('send') || dt.includes('stop') || dt.includes('mic')) continue;
        const aria = (b.getAttribute?.('aria-label') || '').toLowerCase();
        if (/send|stop|mic|voice|live|submit|发送|傳送|停止|麦克风|麥克風|语音|語音/.test(aria)) continue;
        const hasPopup = b.getAttribute?.('aria-haspopup');
        if (hasPopup === 'menu' || hasPopup === 'true' || b.querySelector?.('svg')) {
          plusBtn = b;
          break;
        }
      }
    }
    if (!plusBtn) return null;
    let cur = plusBtn.parentElement;
    let bestBlock = null;
    for (let depth = 0; cur && cur !== inputArea && depth < 5; depth++, cur = cur.parentElement) {
      if (editor && cur.contains?.(editor)) break;
      const tag = (cur.tagName || '').toUpperCase();
      let display = (cur.style?.display || '').toLowerCase();
      let flexDir = (cur.style?.flexDirection || '').toLowerCase();
      if (!display && typeof window.getComputedStyle === 'function') {
        try {
          const cs = window.getComputedStyle(cur);
          display = (cs?.display || '').toLowerCase();
          flexDir = (cs?.flexDirection || '').toLowerCase();
        } catch {
          // Ignore
        }
      }
      if (display === 'contents' || tag === 'SPAN') continue;
      if ((display === 'flex' || display === 'inline-flex') && flexDir !== 'column') {
        return cur;
      }
      if (!bestBlock) bestBlock = cur;
    }
    return bestBlock;
  }

  function syncQuickMentionButton() {
    if (!isQuickMentionEnabled()) {
      quickMentionBtnEl?.remove?.();
      for (const dup of Array.from(document.querySelectorAll?.('#gxu-quick-mention-btn, .gxu-quick-mention-btn') || [])) {
        dup.remove?.();
      }
      closeQuickMentionMenu();
      return false;
    }

    const inputArea = findComposerInputArea();
    const editor = findComposerEditor();
    if (!inputArea || !editor) {
      return false;
    }

    const btn = createQuickMentionButtonDOM();
    setAttrIfChanged(
      btn,
      'title',
      uiText(
        'Quick @ tools · Click: presets · Long-press / Right-click: default preset',
        '快捷 @ 工具 · 单击选预设 · 长按 / 右键插默认预设'
      )
    );
    setAttrIfChanged(btn, 'aria-label', uiText('Quick @ tools', '快捷 @ 工具'));

    const leadingHost = inputArea.querySelector?.('.leading-actions-wrapper') || findCarbonLeadingActionsHost(inputArea, editor);
    const fallbackHost =
      leadingHost ||
      inputArea.querySelector?.('.input-buttons-wrapper-bottom') ||
      inputArea.querySelector?.('.trailing-actions-wrapper');

    if (!fallbackHost) return false;

    ownDomMutating++;
    try {
      for (const dup of Array.from(document.querySelectorAll?.('#gxu-quick-mention-btn, .gxu-quick-mention-btn') || [])) {
        if (dup !== btn) dup.remove?.();
      }
      if (leadingHost) {
        if (btn.parentElement !== leadingHost || !btn.isConnected) {
          leadingHost.appendChild(btn);
        }
      } else if (btn.parentElement !== fallbackHost || !btn.isConnected) {
        fallbackHost.insertBefore(btn, fallbackHost.firstChild || null);
      }
    } finally {
      ownDomMutating = Math.max(0, ownDomMutating - 1);
    }

    updateQuickMentionButtonState();
    return true;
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
      node === quickMentionBtnEl ||
      node === quickMentionMenuEl ||
      node.id === 'gxu-menu-export-md' ||
      node.id === 'gxu-menu-project-item' ||
      node.id === 'gxu-menu-project-remove' ||
      node.id === 'gxu-nav-connectors-item' ||
      node.id === 'gxu-quick-mention-btn' ||
      node.id === 'gxu-quick-mention-menu' ||
      node.getAttribute?.('data-gxu-connectors-row') === 'true' ||
      node.id === STYLE_ID ||
      node.getAttribute?.('data-gxu-more-folded') === 'true' ||
      node.classList?.contains?.('gxu-conv-project-dot') ||
      node.classList?.contains?.('gxu-all-proj-icon') ||
      Boolean(node.closest?.('.gxu-all-proj-icon'))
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
      projectModalBackdropEl?.contains?.(node) ||
      quickMentionBtnEl?.contains?.(node) ||
      quickMentionMenuEl?.contains?.(node)
    );
  }

  function isTransientTooltipNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (
      node.matches?.('[role="tooltip"], .cdk-describedby-message-container, .mat-mdc-tooltip-surface, mat-tooltip-component') ||
      node.closest?.('[role="tooltip"], .cdk-describedby-message-container, .mat-mdc-tooltip-surface, mat-tooltip-component')
    ) {
      return true;
    }
    const portal = node.matches?.('[data-base-ui-portal]') ? node : node.closest?.('[data-base-ui-portal]');
    if (portal && !portal.querySelector?.('[role="menu"], [role="menuitem"], [role="menuitemradio"], [role="listbox"], [role="dialog"]')) {
      return true;
    }
    return false;
  }

  let ownDomMutating = 0;

  function isProtectedMountedOwnNode(node) {
    if (!node) return false;
    if (
      node === quickMentionBtnEl ||
      node === projectsSectionEl ||
      node === badgeEl ||
      node === cardEl ||
      node === railEl ||
      node.id === 'gxu-quick-mention-btn'
    ) {
      return true;
    }
    return Boolean(quickMentionBtnEl && node.contains?.(quickMentionBtnEl));
  }

  function isRelevantClassMutationTarget(target) {
    if (!target || target.nodeType !== 1) return false;
    if (
      target === document.documentElement ||
      target === document.body ||
      target.classList?.contains?.('theme-host')
    ) {
      return true;
    }
    return Boolean(
      target.matches?.(
        `${SIDENAV_SELECTOR}, aside[data-test-id="side-nav"], sidenav-island-host, [role="menu"], [role="dialog"]`
      )
    );
  }

  function hasMenuOrPopupMutation(mutations) {
    if (!Array.isArray(mutations)) return false;
    for (const m of mutations) {
      if (m.type === 'attributes' && m.attributeName === 'aria-expanded') return true;
      if (m.type === 'childList') {
        for (const n of m.addedNodes || []) {
          if (
            n?.nodeType === 1 &&
            (n.matches?.('[role="menu"], .mat-mdc-menu-panel, [data-base-ui-portal], .cdk-overlay-pane') ||
              n.querySelector?.('[role="menu"], .mat-mdc-menu-panel'))
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  function hasExternalMutation(mutations) {
    if (!Array.isArray(mutations) || mutations.length === 0) return true;
    for (const m of mutations) {
      if (isOwnNode(m.target) || isTransientTooltipNode(m.target)) continue;
      if (m.type === 'attributes' && m.attributeName === 'class' && !isRelevantClassMutationTarget(m.target)) {
        continue;
      }
      if (m.type === 'childList') {
        const removed = Array.from(m.removedNodes || []);
        if (!ownDomMutating && removed.some((n) => isProtectedMountedOwnNode(n))) {
          return true;
        }
        const touched = [
          ...Array.from(m.addedNodes || []),
          ...removed,
        ];
        if (touched.length > 0 && touched.every((n) => isOwnNode(n) || isTransientTooltipNode(n))) {
          continue;
        }
      }
      return true;
    }
    return false;
  }

  let syncScheduled = false;
  let scrollDotsRaf = 0;
  let lastSidebarScrollAt = 0;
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
    lastRestoredModelConvKey = '';
    scheduleModelRestoreForCurrentConv(220);

    const nextAccount = getAccountIndex(lastHref);
    if (nextAccount !== prevAccount) {
      currentQuota = loadCachedQuota(nextAccount);
      loadProjectState();
      renderQuotaUI();
      refreshQuota({ force: true });
    } else if (/^\/(?:u\/\d+\/)?usage(?:\/|$)/i.test(location.pathname || '')) {
      refreshQuota({ force: true });
    }
    renderProjectsSection(false);
    scheduleAutoRenameCheck(2400);
    return true;
  }

  function scheduleUISync() {
    if (syncScheduled) return;
    const sinceScroll = Date.now() - lastSidebarScrollAt;
    if (sinceScroll < 160) {
      if (!scrollDotsRaf) {
        const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (cb) => setTimeout(cb, 16);
        scrollDotsRaf = raf(() => {
          scrollDotsRaf = 0;
          syncNativeConversationDots();
        });
      }
      syncScheduled = true;
      setTimeout(() => {
        syncScheduled = false;
        scheduleUISync();
      }, Math.max(80, 180 - sinceScroll));
      return;
    }
    syncScheduled = true;
    setTimeout(() => {
      syncScheduled = false;
      const navigated = handleUrlTransitionIfNeeded();
      syncTheme();
      trySyncQuotaFromUsagePageDom();
      mountQuotaWidget();
      mountProjectsSection();
      syncWorkspaceModeUI();
      syncTimeline();
      syncMenuExportItem();
      syncMenuProjectItem();
      syncMoreNavPopup();
      syncQuickMentionButton();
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
    startNativeTranslations();

    const acct = getAccountIndex();
    currentQuota = loadCachedQuota(acct);
    loadProjectState();

    mountQuotaWidget();
    mountProjectsSection();
    syncQuickMentionButton();
    syncWorkspaceModeUI();
    renderQuotaUI();
    syncTimeline();
    ensureHighThinkingLevel();
    refreshQuota({ force: false });
    scheduleWebDavAutoSync(2000);
    if (loadPendingNewChatProject()) ensurePendingNewChatWatcher();
    const origPushState = window.history?.pushState;
    const origReplaceState = window.history?.replaceState;
    try {
      if (typeof origPushState === 'function') {
        window.history.pushState = function (...args) {
          const ret = origPushState.apply(this, args);
          scheduleUISync();
          return ret;
        };
      }
      if (typeof origReplaceState === 'function') {
        window.history.replaceState = function (...args) {
          const ret = origReplaceState.apply(this, args);
          scheduleUISync();
          return ret;
        };
      }
    } catch {}

    let cleanedUp = false;
    const pageWin = typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window;
    const origPageFetch = typeof pageWin.fetch === 'function' ? pageWin.fetch : null;
    try {
      if (origPageFetch && !origPageFetch.__gxuQuotaTapped) {
        const tappedFetch = function (...args) {
          const p = origPageFetch.apply(this, args);
          try {
            const reqUrl = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
            if (reqUrl && /executeQuery|graphql/i.test(reqUrl)) {
              Promise.resolve(p)
                .then((res) => {
                  if (cleanedUp || !res?.ok || typeof res.clone !== 'function') return;
                  res
                    .clone()
                    .text()
                    .then((txt) => {
                      if (cleanedUp || !txt || (!txt.includes('GXU_FIVE_HOURLY') && !txt.includes('GXU_WEEKLY'))) return;
                      const parsed = parseGraphqlUsageResponse(txt);
                      if (parsed.ok) {
                        const acct = getAccountIndex();
                        parsed.accountIndex = acct;
                        currentQuota = parsed;
                        saveCachedQuota(acct, parsed);
                        renderQuotaUI();
                      }
                    })
                    .catch(() => {});
                })
                .catch(() => {});
            }
          } catch {
            // Never interfere with page fetch
          }
          return p;
        };
        tappedFetch.__gxuQuotaTapped = true;
        pageWin.fetch = tappedFetch;
      }
    } catch {
      // Ignore read-only window.fetch environments
    }

    const onAnyScroll = (e) => {
      const t = e?.target;
      if (
        t &&
        t.nodeType === 1 &&
        (t.matches?.(
          `${SIDENAV_SELECTOR}, aside[data-test-id="side-nav"], sidenav-island-host`
        ) ||
          t.closest?.(
            `${SIDENAV_SELECTOR}, aside[data-test-id="side-nav"], sidenav-island-host`
          ))
      ) {
        lastSidebarScrollAt = Date.now();
      }
    };
    document.addEventListener('scroll', onAnyScroll, { capture: true, passive: true });

    const observer = new MutationObserver((mutations) => {
      if (cleanedUp) return;
      const quickMentionDetached = isQuickMentionEnabled() && (!quickMentionBtnEl || !quickMentionBtnEl.isConnected);
      if (!quickMentionDetached && !hasExternalMutation(mutations)) return;
      if (quickMentionDetached) {
        syncQuickMentionButton();
      }
      if (hasMenuOrPopupMutation(mutations)) {
        syncMenuExportItem();
        syncMenuProjectItem();
        syncMoreNavPopup();
      }
      scheduleUISync();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'aria-expanded', 'aria-selected', 'aria-pressed', 'aria-label', 'href'],
    });
    const intervalId = setInterval(() => {
      if (!cleanedUp && !document.hidden) {
        refreshQuota({ force: false });
      }
    }, POLL_INTERVAL_MS);
    const quickMentionGuardId = setInterval(() => {
      if (!cleanedUp && !document.hidden) {
        if (isQuickMentionEnabled() && (!quickMentionBtnEl || !quickMentionBtnEl.isConnected)) {
          syncQuickMentionButton();
        }
        if (!badgeEl || !badgeEl.isConnected || badgeEl.getAttribute('data-hidden') === 'true') {
          mountQuotaWidget();
        }
      }
    }, 1200);
    const onFocusInQuickMention = () => {
      if (!cleanedUp && isQuickMentionEnabled() && (!quickMentionBtnEl || !quickMentionBtnEl.isConnected)) {
        syncQuickMentionButton();
      }
    };
    document.addEventListener('focusin', onFocusInQuickMention, true);
    const doCleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      stopNativeTranslations();
      try {
        observer.disconnect();
      } catch {
        // Ignore
      }
      clearInterval(intervalId);
      clearInterval(quickMentionGuardId);
      stopPendingNewChatWatcher();
      try {
        if (typeof origPushState === 'function') window.history.pushState = origPushState;
        if (typeof origReplaceState === 'function') window.history.replaceState = origReplaceState;
      } catch {}
      try {
        if (origPageFetch && pageWin.fetch?.__gxuQuotaTapped) pageWin.fetch = origPageFetch;
      } catch {}
      document.removeEventListener('focusin', onFocusInQuickMention, true);
      document.removeEventListener('scroll', onAnyScroll, { capture: true });
      document.removeEventListener('gxu-companion-cleanup', onExternalCleanup);
      for (const el of [
        projectsSectionEl,
        quickMentionBtnEl,
        quickMentionMenuEl,
        badgeEl,
        popoverEl,
        railEl,
        cardEl,
        projectPickerEl,
        projectActionsMenuEl,
        projectModalBackdropEl,
      ]) {
        try {
          el?.remove?.();
        } catch {}
      }
    };
    const onExternalCleanup = (e) => {
      if (e?.detail?.instanceId && e.detail.instanceId === INSTANCE_ID) return;
      doCleanup();
    };
    document.addEventListener('gxu-companion-cleanup', onExternalCleanup);
    window.__GXU_COMPANION_CLEANUP__ = doCleanup;

    document.addEventListener(
      'transitionend',
      (e) => {
        const t = e?.target;
        if (!t || !t.matches?.(`${SIDENAV_SELECTOR}, aside[data-test-id="side-nav"]`)) return;
        if (e?.propertyName && !/^(?:width|min-width|max-width|transform|margin|left|flex)/i.test(e.propertyName)) {
          return;
        }
        scheduleUISync();
      },
      true
    );

    let viewportSettleTimer = null;
    const syncViewportGeometry = () => {
      updateTimelinePosition();
      mountQuotaWidget();
      mountProjectsSection();
      if (popoverOpen) positionPopover();
    };
    const handleViewportResize = () => {
      syncViewportGeometry();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(syncViewportGeometry);
      }
      if (viewportSettleTimer) clearTimeout(viewportSettleTimer);
      viewportSettleTimer = setTimeout(() => {
        viewportSettleTimer = null;
        syncViewportGeometry();
      }, 180);
    };
    window.addEventListener('resize', handleViewportResize);
    window.visualViewport?.addEventListener?.('resize', handleViewportResize);
    if (typeof ResizeObserver === 'function' && document.documentElement) {
      try {
        const viewportRo = new ResizeObserver(handleViewportResize);
        viewportRo.observe(document.documentElement);
      } catch {
        // Ignore
      }
    }

    window.addEventListener('popstate', scheduleUISync);

    window.addEventListener('storage', (e) => {
      const acctKey = getProjectAccountKey();
      if (e?.key === STORAGE_KEYS.projectsPrefix + acctKey) {
        loadProjectState(acctKey);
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
        if (
          target &&
          !quickMentionMenuEl?.contains?.(target) &&
          !quickMentionBtnEl?.contains?.(target)
        ) {
          closeQuickMentionMenu();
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
        closeQuickMentionMenu();
        if (projectModalBackdropEl?.getAttribute('data-open') === 'true') {
          projectModalBackdropEl.setAttribute('data-open', 'false');
        }
        return;
      }
      if (isQuickMentionEnabled() && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.isComposing &&
          projectModalBackdropEl?.getAttribute('data-open') !== 'true') {
        // Shift changes e.key on many layouts; e.code still identifies the number row.
        const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
        const preset = digit && loadQuickPromptPresets()[Number(digit) - 1];
        if (preset && insertQuickPromptText(preset.text)) {
          e.preventDefault();
          e.stopPropagation();
          closeQuickMentionMenu();
        }
        return;
      }
      if (
        isQuickMentionEnabled() &&
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        /^[1-9]$/.test(String(e.key || ''))
      ) {
        const editor = findComposerEditor();
        const active = document.activeElement;
        if (editor && (!active || active === document.body || editor.contains?.(active) || findComposerInputArea()?.contains?.(active))) {
          const idx = Number(e.key) - 1;
          const preset = loadQuickMentionPresets()[idx];
          if (preset) {
            e.preventDefault();
            e.stopPropagation();
            insertQuickMentionTools(preset.tools);
          }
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
            const convKey = extractConversationKey();
            const chosenLabel = extractModelOptionLabel(radio);
            if (convKey && !isDraftConversationKey(convKey) && chosenLabel) {
              saveConvModelForConv(convKey, chosenLabel);
              lastRestoredModelConvKey = normalizeConversationId(convKey);
            }
            clearAutoHighForConv(convKey);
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
  }

  if (typeof window.__GXU_TEST_HOOK__ === 'function') {
    window.__GXU_TEST_HOOK__({
      getLanguagePreference,
      NATIVE_UI_ZH,
      translateNativeLabel,
      translateNativeRoot,
      flushNativeTranslations,
      queueNativeTranslation,
      handleNativeMutations,
      startNativeTranslations,
      stopNativeTranslations,
      setLanguagePreference,
      getAccountIndex,
      getAccountPrefix,
      getAccountEmail,
      sanitizeEmailSlug,
      getProjectAccountKey,
      buildWebDavFileUrl,
      syncProjectsWithWebDav,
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
      isReplaceNotebooksEnabled,
      setReplaceNotebooksEnabled,
      isCompactTopNavEnabled,
      setCompactTopNavEnabled,
      syncCompactTopNav,
      syncMoreNavPopup,
      openWebDavModal,
      openProjectsHeaderMenu,
      syncNativeConversationDots,
      syncMenuProjectItem,
      exportProjectsJson,
      importProjectsJson,
      loadProjectState,
      mergeProjectStates,
      PROJECT_ICONS,
      resolveProjectIconKey,
      syncQuickMentionButton,
      insertQuickMentionTools,
      loadQuickMentionPresets,
      saveQuickMentionPresets,
      openQuickMentionPresetsModal,
      renameToolAcrossQuickMentionPresets,
      parseQuickMentionPresetsText,
      loadQuickPromptPresets,
      parseQuickPromptPresetsText,
      insertQuickPromptText,
      isQuickMentionEnabled,
      setQuickMentionEnabled,
      getAttachedMentionTitles,
      openQuickMentionMenu,
      startNewChatInProject,
      loadPendingNewChatProject,
      maybeAssignPendingNewChat,
      handleUrlTransitionIfNeeded,
      trySyncQuotaFromUsagePageDom,
      findStopControl,
      isConversationRunningInSidebar,
      DEFAULT_AUTO_RENAME_MODEL,
      loadAutoRenameConfig,
      saveAutoRenameConfig,
      hasValidAutoRenameConfig,
      shouldAutoRenameTitle,
      resolveAutoRenameEndpoint,
      sanitizeGeneratedTitle,
      generateAiConversationTitle,
      renameConversationNatively,
      runAiRenameForConversation,
      openAutoRenameModal,
      normalizeModelMemoryKey,
      saveConvModelForConv,
      getSavedModelForConv,
      restoreSavedModelForCurrentConv,
      getDefaultModelPreference,
      setDefaultModelPreference,
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
