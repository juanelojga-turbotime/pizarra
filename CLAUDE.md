# Whiteboard: Claude Code

The instructions for every agent are in `AGENTS.md`. Change the rules there, not here.

@AGENTS.md

## Only for Claude Code

- Skills in `.claude/skills/` load on their own; `/open-pana` and `/ask-pana` run them by name.
- For Pana, use the Claude app's built-in browser pane (`mcp__Claude_Browser__*`), as the `open-pana` skill says.
- Start the dev server with `preview_start` and the `whiteboard-dev` entry in `.claude/launch.json`.
