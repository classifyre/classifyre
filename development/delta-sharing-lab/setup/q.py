import os, sys, time
os.environ.setdefault("WORKSPACE", sys.argv[1]); os.environ.setdefault("ORG", sys.argv[1])
from tw import Api
a = Api(sys.argv[2])
t = time.time()
cols, rows, state = a.query(sys.argv[3])
print(f"{len(rows)} rows in {time.time()-t:.1f}s cols={cols}")
for r in rows[:6]: print(r)
print({k: state.get(k) for k in ("masks", "rowFilters", "bytesScanned", "rowsScanned") if k in state})
