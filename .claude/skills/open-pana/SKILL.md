---
name: open-pana
description: Open Pana's staging chat (https://stage.dontfuckwithsancho.com) in the Claude app's built-in browser pane and make sure Juan is signed in. Use at the start of a work session, when Juan types /open-pana, or says "open Pana", "log in to Pana", "abre Pana" or "start working". Also the first step of the ask-pana skill.
---

# Open Pana

Opens Pana in the browser pane and leaves it signed in and ready. It does not send anything to Pana.

## 1. Open the page

- Use the Claude app's built-in browser pane (`mcp__Claude_Browser__*`), never Claude in Chrome.
- Other agents (Codex and others): use your own browser tool for the same steps, with Juan's signed-in session. With no browser tool, stop here and tell Juan; `ask-pana` then gives him the questions to paste.
- First call `tabs_context`. If a tab is already on `stage.dontfuckwithsancho.com`, select it with `tabs_select` and reload it with `navigate` to the same URL. Otherwise call `preview_start` with `url: https://stage.dontfuckwithsancho.com`.
- If `tabs_context` says the pane is hidden, show it with `mcp__ccd_view__show_pane` (pane `"preview"`), so Juan can see it.

## 2. Check the sign-in

Read the page with `get_page_text` or `find` (no screenshot unless the layout is unclear). Then:

- **Signed in**: the chat is shown, with a message box. Go to step 4.
- **Sign-in page**: the URL or the page shows a login, sign-in or identity provider form. Go to step 3.
- **Anything else** (error, blank page, site refused): say in one line what you see and stop.

Name the sign-in page by the host in the URL the tools report, not by what the page calls itself.

## 3. Let Juan sign in

- Never type an email, password or code yourself, and never click "Sign in with ..." buttons for him. Signing in is Juan's.
- Tell Juan in one short line: the pane is open on the sign-in page at `<host>`, please sign in there and say "done".
- If the pane's Browser settings menu offers to import cookies, he may import them from his own browser, only for `stage.dontfuckwithsancho.com`.
- When he says it is done, read the page again (step 2). If it still shows the sign-in page, tell him once more and stop.

## 4. Report

One line: Pana is open and signed in, in the browser pane. Mention if the chat shows pending messages or reply buttons, but do not press them or read them out in full. Those are Juan's.

## Rules

- Do not type `/new` or any message here. Asking questions is the `ask-pana` skill's job.
- Never press reply buttons on pending messages, and never answer other people through Pana.
- Never sign out, change settings or act on the account beyond opening the chat.
