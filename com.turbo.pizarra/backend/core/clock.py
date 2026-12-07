"""The one clock of the back end. Tests patch now() here (pizarra-backend.md,
section 15), so presence freshness can be tested without sleeping."""
import time


def now():
    return time.time()
