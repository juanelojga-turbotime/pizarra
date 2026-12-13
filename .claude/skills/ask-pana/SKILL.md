---
name: ask-pana
description: Ask Pana (the personal AI agent behind Whiteboard's trick platform) a question in its staging chat. Use whenever a platform fact about Pana, tricks, Backstage, sharing, the host or the design system is missing and Pana must be asked, or when Juan says "ask Pana", "check with Pana" or "pregúntale a Pana". Always starts a fresh chat with /new first.
---

# Ask Pana

Pana is a personal AI agent. Whiteboard is a trick that runs on it. Pana knows the platform and can read its own server code, so it is the source for platform facts. Asking it is slow and noisy, so ask only what is missing, ask it well, and write the answer down at once.

## 1. Before asking

1. Read `docs/pana-platform.md`, especially section 7 ("Not known yet"), section 8 ("Asking Pana") and the Log. If the answer is already there, use it and do not ask.
2. Write the questions down first. Each one:
   - is closed: answerable with yes or no (or a number, a name, a path) plus one line;
   - names the exact thing: the SDK call, env variable, manifest field, route or file, as `docs/pana-platform.md` names it;
   - says why it matters for Whiteboard in a few words, if that helps Pana check the right code.
   Keep it to about 3 to 8 questions per session. Group related ones; split unrelated topics into separate sessions (each starting with `/new`).
3. Use the words from `GLOSSARY.md` (trick, Host, Guest, Board version, Release, ...).

## 2. Open Pana

- Follow the `open-pana` skill (`.claude/skills/open-pana/SKILL.md`): it opens the built-in browser pane on `https://stage.dontfuckwithsancho.com` and makes sure Juan is signed in. Never type credentials yourself.
- No browser tool (some agents have none): give Juan the questions, ready to paste after `/new`, and write the answers Juan pastes back into the docs as section 6 says.
- Read the page with `read_page` / `find` / `get_page_text`; take screenshots only when the layout is unclear.

## 3. Always start with `/new`

Every question session starts in a fresh chat, so old context does not leak into the answer and pending messages from others are not touched.

1. Click the chat's message box, type `/new` and press Enter.
2. **Wait until it finishes** before typing anything else. It is done when all of these hold:
   - the new, empty conversation is shown (no old messages in view);
   - no loading or "thinking" indicator is left, and the message box is enabled and empty again.
   Check with `read_page` or `find` (for the message box and any spinner), using `computer` `wait` of 2 to 3 seconds between checks. Give up after about 60 seconds and tell Juan what you see.
3. Only then send the question message.

## 4. The question message

Send one message with this shape:

```
Questions only, don't build, change or send anything.

Context: I'm working on Whiteboard (com.turbo.pizarra), the whiteboard trick. <one line on what we are deciding>.

1. <closed question>
2. <closed question>
...

For each: answer yes or no (or the value) plus one line. Say for each what you verified (code, shipped trick, files) and what you could not verify.
```

Rules:
- The first line is always "Questions only, don't build, change or send anything."
- English, plain words, short sentences.
- Do not paste secrets, tokens or personal data of anyone.
- Never ask Pana to share a trick, message someone, install, push or merge. Those need Juan's OK in this chat first.

## 5. Wait for the answer

- Pana can take minutes, especially when it reads code. Poll with `computer` `wait` (up to 10 s each) and `get_page_text` / `read_page`, until the reply has stopped growing and no working indicator is left. Do not send anything while it is still answering.
- If Pana asks for permission, offers to build, or shows reply buttons: do not press them. Bring it to Juan.
- Never press reply buttons on other pending messages, and never answer other people through Pana. Those are Juan's decisions.
- If an answer is vague, send one short follow-up in the same chat ("questions only" again). Do not start a long back-and-forth.

## 6. Write it down straight away

In `docs/pana-platform.md`:

1. Put each answer in the right section (not only in section 7), with the date and time and a confidence mark:
   - **Confirmed**: Pana checked code, shipped tricks or its files, or we saw it ourselves.
   - **Stated**: Pana said it without saying how it checked.
   - **Unverified**: Pana could not confirm it.
   - **Observed**: seen in the staging app, not asked.
2. Remove or strike (`~~...~~`) the item in section 7 when it is answered; add new open questions there.
3. Add a Log line at the top of the Log: `- <d Mon YYYY>, <time>: Pana answered <n> questions on <topic> (section <n>). <the one finding that matters most>.`
4. Update "Last updated" at the top of the file.
5. If an answer changes behaviour or a decision, flag which of `whiteboard-product.md`, `whiteboard-tech.md`, `whiteboard-backend.md`, `whiteboard-frontend.md` or `whiteboard-plan.md` it touches, and ask Juan before changing them.

## 7. Report to Juan

Short: each question with Pana's answer in one line and its confidence mark, what was written where, and anything that needs his decision. Do not commit unless Juan asks.
