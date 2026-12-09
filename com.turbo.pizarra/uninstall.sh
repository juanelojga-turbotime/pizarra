#!/bin/bash
# Whiteboard keeps its data folder on uninstall (whiteboard-backend.md, section 5):
# boards are not versioned anywhere else. Delete the folder by hand if you mean it.
echo "Whiteboard: the data folder was left in place." >&2
exit 0
