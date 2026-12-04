# my_scripts

Personal browser userscripts for ChatGPT Web and Gemini Web (ScriptCat / Tampermonkey).

> Coding-agent extensions, session auto-title, Windows CLI notifications, and statusline scripts live in [`nonlog/agent-extras`](https://github.com/nonlog/agent-extras).

## ChatGPT browser userscripts

| Function | Userscript | Install / update | Documentation |
| --- | --- | --- | --- |
| Compress long conversations, Turbo, tool-call folding | **ChatGPT Recent Messages** (v0.8.7) | [Install](https://raw.githubusercontent.com/nonlog/my_scripts/master/chatgpt-recent-turns.user.js) | [Recent Turns](userscripts/chatgpt-recent-turns/README.md) |
| Show a chat's project name in Recents | **ChatGPT Project Labels** (v1.0.0) | [Install](https://raw.githubusercontent.com/nonlog/my_scripts/master/chatgpt-project-labels.user.js) | [Project Labels](userscripts/chatgpt-project-labels/README.md) |

These are **two independent ScriptCat userscripts**. You can update, enable, and disable either one without affecting the other. The existing Recent Messages script keeps its original userscript identity, so v0.8.7 updates over older installs rather than creating a duplicate.

To use both features, update Recent Messages to v0.8.7 and separately install Project Labels v1.0.0. Then refresh ChatGPT.

## Gemini browser userscripts

| Function | Userscript | Install / update | Documentation |
| --- | --- | --- | --- |
| Show 5-hour & weekly usage quotas, sidebar Projects (36 native Google Luminous Symbols icons, new-chat-in-project, Replace Notebooks & WebDAV sync), right-side turn timeline, full-history Markdown export, Chinese/English UI, and Chat-only Auto Medium/High thinking level | **Gemini Companion** (v1.7.0) | [Install](https://raw.githubusercontent.com/nonlog/my_scripts/master/gemini-companion.user.js) | [Gemini Companion](userscripts/gemini-companion/README.md) |

## Repository layout

- `chatgpt-recent-turns.user.js` / `.meta.js` — conversation compression and Turbo
- `chatgpt-project-labels.user.js` / `.meta.js` — project suffixes in Recents
- `gemini-companion.user.js` / `.meta.js` — Gemini Web companion (5h/weekly quotas, Projects + WebDAV sync, timeline, Auto High)
- `userscripts/chatgpt-recent-turns/README.md` — compression documentation
- `userscripts/chatgpt-project-labels/README.md` — project-label documentation
- `userscripts/gemini-companion/README.md` — Gemini Companion documentation
- `tests/` — userscript regression checks

## Release policy

- Preserve each script's existing `@name` and `@namespace` so ScriptCat updates correctly.
- Publish the complete `.user.js` and documentation before its corresponding `.meta.js`.
- Use GitHub Actions for verification; do not build or package locally or on a VPS.