"""Presence files (pizarra-backend.md, section 9). Step 2 only needs to name and
remove them; step 3 writes and reads them."""
import os

from core import db

SAFE = frozenset("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-")


def file_name(caller_id):
    """The caller id if it is safe as a file name, else the caller id in hex."""
    if caller_id and all(c in SAFE for c in caller_id):
        return caller_id + ".json"
    return caller_id.encode("utf-8").hex() + ".json"


def board_folder(board_id):
    return os.path.join(db.data_dir(), "presence", board_id)


def remove(board_id, caller_id):
    """Drop one person's presence file on a board, if there is one."""
    if not caller_id:
        return
    try:
        os.remove(os.path.join(board_folder(board_id), file_name(caller_id)))
    except FileNotFoundError:
        pass
