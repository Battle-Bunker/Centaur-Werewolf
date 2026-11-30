"""Reads the role ids out of shared/roles.ts without running TypeScript (good enough for a cross-check)."""
import os, re
def role_ids():
    src = open(os.path.join(os.path.dirname(__file__), "../../../../shared/roles.ts")).read()
    return re.findall(r'\bid: "([a-z]+)", name:', src)
