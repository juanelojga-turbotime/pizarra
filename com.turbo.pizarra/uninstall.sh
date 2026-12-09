#!/bin/bash
# Pizarra keeps its data folder on uninstall (pizarra-backend.md, section 5):
# boards are not versioned anywhere else. Delete the folder by hand if you mean it.
echo "Pizarra: the data folder was left in place." >&2
exit 0
