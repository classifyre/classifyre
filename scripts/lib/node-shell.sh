#!/usr/bin/env bash
# Host-level shell on the single k3s node without SSH: a short-lived privileged
# pod in kube-system that enters the node's namespaces. Source it, then:
#
#   node_shell_up            # start the pod and wait for it
#   on_host "df -h /"        # run a command on the node, as root
#   node_shell_down          # remove the pod (call it from an EXIT trap)

NODE_SHELL_NS="kube-system"
NODE_SHELL_POD=""

node_shell_up() {
  local node
  # A new name each time: the last one may still be shutting down.
  NODE_SHELL_POD="node-shell-$$-${RANDOM}"
  node="$(kubectl get nodes -o jsonpath='{.items[0].metadata.name}')"
  kubectl apply -f - >/dev/null <<EOF
apiVersion: v1
kind: Pod
metadata:
  name: ${NODE_SHELL_POD}
  namespace: ${NODE_SHELL_NS}
spec:
  restartPolicy: Never
  terminationGracePeriodSeconds: 0
  # The kubelet ends it even when nobody is left to delete it.
  activeDeadlineSeconds: 900
  # Under DiskPressure the kubelet evicts every ordinary pod, this one included,
  # before it ever becomes Ready. Critical pods are exempt from eviction.
  priorityClassName: system-node-critical
  hostPID: true
  nodeName: ${node}
  tolerations: [{operator: "Exists"}]
  containers:
    - name: shell
      image: busybox:1.36
      command: ["sleep", "900"]
      securityContext: { privileged: true }
EOF
  kubectl wait --for=condition=Ready "pod/${NODE_SHELL_POD}" -n "${NODE_SHELL_NS}" --timeout=120s >/dev/null
}

node_shell_down() {
  [[ -n "${NODE_SHELL_POD}" ]] || return 0
  kubectl delete pod "${NODE_SHELL_POD}" -n "${NODE_SHELL_NS}" --ignore-not-found --wait=false >/dev/null 2>&1 || true
  NODE_SHELL_POD=""
}

# Run a command in the node's root namespaces.
on_host() {
  kubectl exec "${NODE_SHELL_POD}" -n "${NODE_SHELL_NS}" -- nsenter -t 1 -m -u -i -n -p -- sh -c "$1"
}
