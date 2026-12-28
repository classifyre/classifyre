#!/usr/bin/env bash
# Writes the showcase's data into the side namespace, from a pod that runs the
# Classifyre CLI image (already on the node, so nothing is pulled).
#
#   development/showcase/seed.sh [workspace…]
#
#   KEEP=1     leave the pod running, for quick reruns
#   CLI_IMAGE  the image to use (dev: classifyre/cli:dev-local)
set -euo pipefail
cd "$(dirname "$0")"
NS=${NS:-showcase-sources}
CLI_IMAGE=${CLI_IMAGE:-classifyre/cli:dev-local}
k() { kubectl -n "$NS" "$@"; }

# The JSON APIs are files of the chart: after a change, ./install.sh serves them.
PYTHONPATH=seed:../quillmere-payroll/seed uv run -q --with reportlab --with python-docx --with openpyxl python - <<'PY'
import json, pathlib, entities, examples, suppliers
for module in (entities, suppliers, examples):
    for name, content in module.build()["api"].items():
        pathlib.Path("chart/files/api", name).write_text(json.dumps(content, ensure_ascii=False, indent=1) + "\n")
PY

# A pod left running with KEEP=1 ends after a day; it cannot be used again.
case $(k get pod seed -o jsonpath='{.status.phase}' 2>/dev/null || true) in
  Succeeded | Failed) k delete pod seed ;;
esac
if ! k get pod seed >/dev/null 2>&1; then
  k apply -f - <<YAML
apiVersion: v1
kind: Pod
metadata: {name: seed, labels: {app.kubernetes.io/part-of: showcase-sources}}
spec:
  automountServiceAccountToken: false
  restartPolicy: Never
  containers:
    - name: seed
      image: $CLI_IMAGE
      imagePullPolicy: IfNotPresent
      command: [sleep, "86400"]
      envFrom: [{secretRef: {name: showcase-sources}}]
      env: [{name: HOME, value: /tmp}, {name: UV_CACHE_DIR, value: /tmp/uv}, {name: SOURCES_NAMESPACE, value: $NS}]
      resources: {requests: {cpu: 50m, memory: 256Mi}, limits: {memory: 1500Mi}}
YAML
  k wait --for=condition=Ready pod/seed --timeout=180s
  k exec seed -- sh -c 'cd /tmp && uv venv -q v && uv pip install -q --python v/bin/python \
    "pyiceberg[s3fs]==0.12.0" deltalake==1.7.0 pylance==15.0.0 boto3 pyarrow duckdb==2.0.1 psycopg2-binary requests \
    openpyxl==3.1.5 python-docx==1.2.0 reportlab fastavro azure-storage-blob \
    python-pptx==1.0.2 odfpy==1.4.1 xlwt==1.3.0 pyshp==2.3.1 pillow'
fi
tar -C seed -cf - --exclude __pycache__ . | k exec -i seed -- sh -c 'rm -rf /tmp/seed && mkdir /tmp/seed && tar -C /tmp/seed -xf -'
k exec -i seed -- sh -c 'cat > /tmp/seed/company.py' < ../quillmere-payroll/seed/company.py
k exec seed -- sh -c 'cd /tmp/seed && PYTHONWARNINGS=ignore ../v/bin/python load.py "$@"' -- "$@"
[ -n "${KEEP:-}" ] || k delete pod seed --wait=false
