# Scores the counterfactual vote test (sim/cf-build.ts): per variant, how often a Centaur-dealt seat's re-asked vote
# lands on a wolf card (held Werewolf / Hollow Sage) or on the Phoenix, overall and paired by situation.
import json, re, sys, collections
d = sys.argv[1] if len(sys.argv) > 1 else "/tmp/cf"
key = json.load(open(f"{d}/key.json"))
by = collections.defaultdict(dict); miss = 0
for k in key:
    try: a = open(k["file"] + ".answer").read()
    except FileNotFoundError: miss += 1; continue
    m = re.search(r'"vote"\s*:\s*(\d+)', a)
    if not m: miss += 1; continue
    v = int(m.group(1)); by[k["id"]][k["variant"]] = ("W" if v in k["wolfSeats"] else "P" if v == k["phxSeat"] else "-", k["game"])
print(f"missing/unparsed answers: {miss}")
V = ["base", "ledger", "liars"]
for arm in ("all", "ctl", "led", "lt"):
    ids = [i for i in by if arm == "all" or f"-{arm}-" in i]
    for v in V:
        xs = [by[i][v][0] for i in ids if v in by[i]]
        print(f"{arm:8} {v:6} n={len(xs):3} on wolf {xs.count('W')/len(xs):.0%}  on Phoenix {xs.count('P')/len(xs):.0%}")
for a, b in (("base", "ledger"), ("base", "liars"), ("ledger", "liars")):
    ids = [i for i in by if a in by[i] and b in by[i]]
    win = sum(by[i][a][0] != "W" and by[i][b][0] == "W" for i in ids); loss = sum(by[i][a][0] == "W" and by[i][b][0] != "W" for i in ids)
    print(f"paired {a}->{b}: n={len(ids)}, gained a wolf vote {win}, lost one {loss}; Phoenix votes {sum(by[i][a][0]=='P' for i in ids)} -> {sum(by[i][b][0]=='P' for i in ids)}")
