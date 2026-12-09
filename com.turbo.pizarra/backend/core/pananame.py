"""The display name of the host's own Pana, for the editor glow's label.

The platform keeps a Pana's name in the `name:` line of the frontmatter of
YOU.md, in the Pana user's folder (MANO_USER_DIR, else HOME). Only the host's
Pana is found this way: a guest's Pana lives on another box and names itself
with presence.name. Nothing found answers "", and the screen falls back to
"<person>'s Pana".
"""
import os

_cache = {}


def from_frontmatter(text):
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return ""
    for line in lines[1:40]:
        if line.strip() == "---":
            break
        key, sep, value = line.partition(":")
        if sep and key.strip() == "name":
            value = value.strip().strip("\"'").strip()
            return " ".join(value.split())[:40]
    return ""


def host(environ=None):
    env = os.environ if environ is None else environ
    folder = env.get("MANO_USER_DIR") or env.get("HOME") or ""
    if not folder:
        return ""
    path = os.path.join(folder, "YOU.md")
    try:
        st = os.stat(path)
        key = (path, st.st_mtime_ns)
        if key not in _cache:
            with open(path, encoding="utf-8") as f:
                _cache.clear()
                _cache[key] = from_frontmatter(f.read(8192))
        return _cache[key]
    except (OSError, ValueError):
        return ""


def own(caller, environ=None):
    """The caller's Pana's name when this box can know it: the host's only."""
    return host(environ) if caller.get("role") == "owner" else ""
