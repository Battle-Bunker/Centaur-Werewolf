# Summary of the deduction-aid A/B games (sim/runs/da2, da3): winners per arm and how Centaur-team seats voted.
import json, glob, os, re, sys
WOLFISH = {"Werewolf", "Hollow Sage"}  # cards that count as Werewolves in Pyre Eight
rows = []
for d in sorted(glob.glob("sim/runs/da*/da-*/game.json")):
    g = json.load(open(d))
    if g["errors"]: continue
    arm = "ledger" if "led" in g["label"] else "ledger+liars" if "-lt-" in g["label"] else "control"
    seats = g["seatsResult"]
    held = {s["seat"]: s["held"] for s in seats}
    cent = [s for s in seats if s["team"] == "Centaur team"]
    def target(s): m = re.search(r"seat (\d+)", s["votedFor"] or ""); return int(m.group(1)) if m else None
    good = sum(1 for s in cent if target(s) is not None and held[target(s)] in WOLFISH)
    phx = sum(1 for s in cent if target(s) is not None and held[target(s)] == "Phoenix")
    wolf_out = any(s["eliminated"] and s["held"] in WOLFISH for s in seats)
    rows.append((arm, g["label"], g["winningTeam"] + ("+pyre" if g["pyreWon"] else ""), len(cent), good, phx, wolf_out))
for r in rows: print(*r)
for arm in ("control", "ledger", "ledger+liars"):
    rs = [r for r in rows if r[0] == arm]
    if not rs: continue
    n = len(rs); c = sum(r[2].startswith("centaur") for r in rs); w = sum(r[2].startswith("werewolf") for r in rs); p = sum("pyre" in r[2] for r in rs)
    v = sum(r[3] for r in rs); gv = sum(r[4] for r in rs); pv = sum(r[5] for r in rs); wo = sum(r[6] for r in rs)
    print(f"{arm}: {n} games, Centaurs {c}, Werewolves {w}, Pyre {p}; a wolf eliminated in {wo}; Centaur-team votes on a wolf card {gv}/{v} ({gv/v:.0%}), on the Phoenix {pv}")
