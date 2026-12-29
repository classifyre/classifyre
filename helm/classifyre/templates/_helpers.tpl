{{- define "classifyre.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "classifyre.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- $name := default .Chart.Name .Values.nameOverride -}}
{{- if contains $name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "classifyre.commonLabels" -}}
app.kubernetes.io/name: {{ include "classifyre.name" . }}
helm.sh/chart: {{ include "classifyre.chart" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- with .Values.commonLabels }}
{{ toYaml . }}
{{- end }}
{{- end -}}

{{- define "classifyre.selectorLabels" -}}
app.kubernetes.io/name: {{ include "classifyre.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "classifyre.api.fullname" -}}
{{- printf "%s-api" (include "classifyre.fullname" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "classifyre.web.fullname" -}}
{{- printf "%s-web" (include "classifyre.fullname" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "classifyre.worker.fullname" -}}
{{- printf "%s-worker" (include "classifyre.fullname" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "classifyre.sqlGateway.fullname" -}}
{{- printf "%s-sql-gateway" (include "classifyre.fullname" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "classifyre.queryWorker.fullname" -}}
{{- printf "%s-query-worker" (include "classifyre.fullname" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- /* The query worker runs where query Jobs would: it needs the CLI image. */ -}}
{{- /* Never empty or 0: the CLI would stop every BigQuery query. */}}
{{- define "classifyre.bigqueryMaxBytesBilled" -}}
{{- $bytes := int64 .Values.api.cliJobs.query.bigqueryMaxBytesBilled }}
{{- if lt $bytes 1 }}
{{- fail "api.cliJobs.query.bigqueryMaxBytesBilled must be a whole number of bytes, at least 1: BigQuery queries always have a limit." }}
{{- end }}
{{- $bytes }}
{{- end -}}

{{- define "classifyre.queryWorker.enabled" -}}
{{- if and .Values.queryWorker.enabled .Values.api.cliJobs.enabled -}}true{{- end -}}
{{- end -}}

{{- define "classifyre.queryWorker.tokenSecretName" -}}
{{- .Values.queryWorker.token.existingSecret | default (printf "%s-query-worker-token" (include "classifyre.fullname" .)) -}}
{{- end -}}

{{- define "classifyre.queryWorker.tokenSecretKey" -}}
{{- .Values.queryWorker.token.existingKey | default "token" -}}
{{- end -}}

{{- /*
The query-worker token as a file, for the worker and every pod that sends it
queries. Mounted rather than set in the environment: no copy sits in a
process's environment, and a new Secret reaches running pods (both sides read
the file again when it changes) without a restart, also when a GitOps render
generates a new one.
*/ -}}
{{- define "classifyre.queryWorker.tokenDir" -}}/var/run/classifyre/query-worker{{- end -}}

{{- define "classifyre.queryWorker.tokenFile" -}}
{{- printf "%s/%s" (include "classifyre.queryWorker.tokenDir" .) (include "classifyre.queryWorker.tokenSecretKey" .) -}}
{{- end -}}

{{- define "classifyre.queryWorker.tokenMount" -}}
{{- if include "classifyre.queryWorker.enabled" . }}
- name: query-worker-token
  mountPath: {{ include "classifyre.queryWorker.tokenDir" . }}
  readOnly: true
{{- end }}
{{- end -}}

{{- define "classifyre.queryWorker.tokenVolume" -}}
{{- if include "classifyre.queryWorker.enabled" . }}
- name: query-worker-token
  secret:
    secretName: {{ include "classifyre.queryWorker.tokenSecretName" . }}
    # Read by a non-root uid that may have no fsGroup (the API); the token
    # only goes to pods that send queries or run them.
    defaultMode: 0444
    items:
      - key: {{ include "classifyre.queryWorker.tokenSecretKey" . }}
        path: {{ include "classifyre.queryWorker.tokenSecretKey" . }}
{{- end }}
{{- end -}}

{{- /* The Secret with the SQL gateway's certificate (tls.crt, tls.key, ca.crt). */ -}}
{{- define "classifyre.sqlGateway.tlsSecret" -}}
{{- .Values.sqlGateway.tls.existingSecret | default (printf "%s-sql-tls" (include "classifyre.fullname" .)) -}}
{{- end -}}


{{- define "classifyre.postgres.fullname" -}}
{{- printf "%s-postgres" (include "classifyre.fullname" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "classifyre.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (printf "%s-api" (include "classifyre.fullname" .)) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "default" .Values.serviceAccount.name -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.databaseHost" -}}
{{- if eq .Values.postgres.mode "cnpg" -}}
{{- printf "%s-rw" .Values.postgres.cnpg.clusterName -}}
{{- else if eq .Values.postgres.mode "embedded" -}}
{{- include "classifyre.postgres.fullname" . -}}
{{- else -}}
{{- .Values.postgres.external.host -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.databasePort" -}}
{{- if eq .Values.postgres.mode "cnpg" -}}
5432
{{- else if eq .Values.postgres.mode "embedded" -}}
{{- .Values.postgres.embedded.port | toString -}}
{{- else -}}
{{- .Values.postgres.external.port | toString -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.databaseName" -}}
{{- if eq .Values.postgres.mode "cnpg" -}}
{{- .Values.postgres.cnpg.database -}}
{{- else if eq .Values.postgres.mode "embedded" -}}
{{- .Values.postgres.embedded.database -}}
{{- else -}}
{{- .Values.postgres.external.database -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.databaseUser" -}}
{{- if eq .Values.postgres.mode "cnpg" -}}
{{- .Values.postgres.cnpg.user -}}
{{- else if eq .Values.postgres.mode "embedded" -}}
{{- .Values.postgres.embedded.username -}}
{{- else -}}
{{- .Values.postgres.external.username -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.databaseSecretName" -}}
{{- if eq .Values.postgres.mode "cnpg" -}}
{{- default (printf "%s-app" .Values.postgres.cnpg.clusterName) .Values.postgres.cnpg.bootstrapSecretName -}}
{{- else if eq .Values.postgres.mode "embedded" -}}
{{- default (printf "%s-db" (include "classifyre.fullname" .)) .Values.postgres.embedded.existingSecret -}}
{{- else -}}
{{- default (printf "%s-db" (include "classifyre.fullname" .)) .Values.postgres.external.existingSecret -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.databasePasswordKey" -}}
{{- if eq .Values.postgres.mode "cnpg" -}}
password
{{- else if eq .Values.postgres.mode "embedded" -}}
{{- default "password" .Values.postgres.embedded.existingSecretPasswordKey -}}
{{- else -}}
{{- default "password" .Values.postgres.external.existingSecretPasswordKey -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.databaseSslMode" -}}
{{- if and .Values.postgres.connection .Values.postgres.connection.sslMode -}}
{{- .Values.postgres.connection.sslMode -}}
{{- else -}}
{{- .Values.postgres.external.sslMode | default "disable" -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.apiMaskedConfigSecretName" -}}
{{- if .Values.api.maskedConfigEncryption.existingSecret -}}
{{- .Values.api.maskedConfigEncryption.existingSecret -}}
{{- else -}}
{{- default (printf "%s-api-secrets" (include "classifyre.fullname" .)) .Values.api.maskedConfigEncryption.secretName -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.apiMaskedConfigSecretKey" -}}
{{- default "CLASSIFYRE_MASKED_CONFIG_KEY" .Values.api.maskedConfigEncryption.secretKey -}}
{{- end -}}

{{- define "classifyre.apiInternalKeySecretName" -}}
{{- if .Values.api.internalApiKey.existingSecret -}}
{{- .Values.api.internalApiKey.existingSecret -}}
{{- else -}}
{{- default (printf "%s-api-internal-key" (include "classifyre.fullname" .)) .Values.api.internalApiKey.secretName -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.apiInternalKeySecretKey" -}}
{{- default "CLASSIFYRE_INTERNAL_KEY" .Values.api.internalApiKey.secretKey -}}
{{- end -}}

{{/*
True when an internal API key is available to mount. Empty string (falsey)
when the operator has explicitly turned generation off and supplied no value,
in which case the API leaves the internal-only restriction disabled.
*/}}
{{- define "classifyre.apiInternalKeyEnabled" -}}
{{- if or .Values.api.internalApiKey.existingSecret .Values.api.internalApiKey.value .Values.api.internalApiKey.autoGenerate -}}
true
{{- end -}}
{{- end -}}

{{/*
Resolved OTLP endpoint. Empty string when telemetry is disabled or no endpoint configured.
*/}}
{{- define "classifyre.otelEndpoint" -}}
{{- if .Values.telemetry.enabled -}}
{{- .Values.telemetry.otlpEndpoint -}}
{{- end -}}
{{- end -}}

{{/*
Name of the instance-ID ConfigMap.
*/}}
{{- define "classifyre.instanceIdConfigMapName" -}}
{{- if .Values.telemetry.instanceId.existingConfigMap -}}
{{- .Values.telemetry.instanceId.existingConfigMap -}}
{{- else -}}
{{- printf "%s-instance-id" (include "classifyre.fullname" .) -}}
{{- end -}}
{{- end -}}

{{/*
S3 endpoint URL of the scan logs. Empty string means AWS S3 (SDK auto-resolves).
*/}}
{{- define "classifyre.s3Endpoint" -}}
{{- .Values.logStorage.endpoint -}}
{{- end -}}

{{/*
Name of the Kubernetes Secret holding S3 access-key-id and secret-access-key.
*/}}
{{- define "classifyre.s3SecretName" -}}
{{- if .Values.logStorage.existingSecret -}}
  {{- .Values.logStorage.existingSecret -}}
{{- else -}}
  {{- printf "%s-s3-credentials" (include "classifyre.fullname" .) -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.s3SecretAccessKeyIdKey" -}}
{{- .Values.logStorage.existingSecretAccessKeyIdKey -}}
{{- end -}}

{{- define "classifyre.s3SecretSecretAccessKeyKey" -}}
{{- .Values.logStorage.existingSecretSecretAccessKeyKey -}}
{{- end -}}

{{/*
Shared OTel environment variables injected into API, web, and CLI job containers.
Renders nothing when telemetry is disabled.
*/}}
{{- define "classifyre.telemetryEnv" -}}
{{- if .Values.telemetry.enabled -}}
- name: OTEL_EXPORTER_OTLP_ENDPOINT
  value: {{ include "classifyre.otelEndpoint" . | quote }}
- name: OTEL_EXPORTER_OTLP_PROTOCOL
  value: {{ .Values.telemetry.otlpProtocol | quote }}
- name: DEPLOY_ENV
  value: {{ .Values.telemetry.deployEnv | quote }}
{{- if .Values.telemetry.instanceId.enabled }}
- name: CLASSIFYRE_INSTANCE_ID
  valueFrom:
    configMapKeyRef:
      name: {{ include "classifyre.instanceIdConfigMapName" . }}
      key: {{ .Values.telemetry.instanceId.configMapKey }}
      optional: true
{{- end }}
{{- else -}}
- name: TELEMETRY_DISABLED
  value: "1"
{{- end -}}
{{- end -}}

{{/*
Shared runtime environment variables for API-image containers (API and worker
deployments): DB connection, masked-config key, embedding config, user-supplied
env, object storage, and telemetry. Both deployments run the exact same image and
process (`startCommand`), so they must see identical env aside from SERVICE_ROLE,
which each deployment sets on its own after including this block.
*/}}
{{- define "classifyre.migrationInitContainer" -}}
- name: prisma-migrate
  image: {{ .Values.api.image.repository }}:{{ .Values.api.image.tag | default .Chart.AppVersion }}
  imagePullPolicy: {{ .Values.api.image.pullPolicy }}
  {{- with .Values.api.migration.containerSecurityContext }}
  securityContext:
    {{- include "classifyre.securityContext" (dict "context" . "root" $) | nindent 4 }}
  {{- end }}
  command:
    - /bin/sh
    - -lc
  args:
    - >-
      set -eu;
      {{- if .Values.api.workingDir }}
      cd {{ .Values.api.workingDir | quote }};
      {{- end }}
      if [ -d "/app/node_modules" ] && [ ! -e "/node_modules" ]; then
        ln -s /app/node_modules /node_modules;
      fi;
      if [ -z "${DATABASE_URL:-}" ] || [ "${DATABASE_URL}" = "postgresql://postgres@127.0.0.1:5432/classifyre" ]; then
        export DATABASE_URL="postgresql://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:${DB_PORT}/${DB_NAME}?sslmode=${DB_SSLMODE}";
      fi;
      export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=768}";
      {{ .Values.api.migration.script }}
  resources:
    requests:
      cpu: 100m
      memory: 256Mi
    limits:
      cpu: "1"
      memory: 1Gi
  env:
    - name: DB_HOST
      value: {{ include "classifyre.databaseHost" . | quote }}
    - name: DB_PORT
      value: {{ include "classifyre.databasePort" . | quote }}
    - name: DB_NAME
      value: {{ include "classifyre.databaseName" . | quote }}
    - name: DB_USER
      value: {{ include "classifyre.databaseUser" . | quote }}
    - name: DB_SSLMODE
      value: {{ include "classifyre.databaseSslMode" . | quote }}
    - name: DB_PASSWORD
      valueFrom:
        secretKeyRef:
          name: {{ include "classifyre.databaseSecretName" . }}
          key: {{ include "classifyre.databasePasswordKey" . }}
    - name: CLASSIFYRE_MASKED_CONFIG_KEY
      valueFrom:
        secretKeyRef:
          name: {{ include "classifyre.apiMaskedConfigSecretName" . }}
          key: {{ include "classifyre.apiMaskedConfigSecretKey" . }}
    # It upgrades the control database and every tenant's.
    {{- include "classifyre.tenantDatabases.env" . | nindent 4 }}
    {{- if and (eq .Values.postgres.mode "external") .Values.postgres.external.existingSecret .Values.postgres.external.existingSecretUrlKey }}
    - name: DATABASE_URL
      valueFrom:
        secretKeyRef:
          name: {{ include "classifyre.databaseSecretName" . }}
          key: {{ .Values.postgres.external.existingSecretUrlKey }}
    {{- end }}
{{- end -}}

{{- /*
  Shared container env for every API-image workload.

  Takes a dict rather than the bare root context so the caller can say which
  role it is rendering: the worker has its own memory limit and therefore needs
  its own JS heap cap. `$root` is captured before the `with`, because inside it
  `$` refers to the dict, not the chart root.
*/ -}}
{{- define "classifyre.api.env" -}}
{{- $role := .role | default "api" -}}
{{- $root := .root -}}
{{- with $root -}}
- name: DB_HOST
  value: {{ include "classifyre.databaseHost" . | quote }}
- name: DB_PORT
  value: {{ include "classifyre.databasePort" . | quote }}
- name: DB_NAME
  value: {{ include "classifyre.databaseName" . | quote }}
- name: DB_USER
  value: {{ include "classifyre.databaseUser" . | quote }}
- name: DB_SSLMODE
  value: {{ include "classifyre.databaseSslMode" . | quote }}
- name: DB_PASSWORD
  valueFrom:
    secretKeyRef:
      name: {{ include "classifyre.databaseSecretName" . }}
      key: {{ include "classifyre.databasePasswordKey" . }}
- name: CLASSIFYRE_MASKED_CONFIG_KEY
  valueFrom:
    secretKeyRef:
      name: {{ include "classifyre.apiMaskedConfigSecretName" . }}
      key: {{ include "classifyre.apiMaskedConfigSecretKey" . }}
{{- if include "classifyre.apiInternalKeyEnabled" . }}
{{- /* Restricts the CLI write-back endpoints to jobs this pod launched, and
     exempts those jobs from the demo-mode read-only guard. The API forwards it
     into each CLI job's environment. */}}
- name: CLASSIFYRE_INTERNAL_KEY
  valueFrom:
    secretKeyRef:
      name: {{ include "classifyre.apiInternalKeySecretName" . }}
      key: {{ include "classifyre.apiInternalKeySecretKey" . }}
{{- end }}
- name: CLASSIFYRE_AUTO_MIGRATE
  value: {{ ternary "false" "true" .Values.api.migration.enabled | quote }}
{{- /* ── Postgres pooling + transient-failure retries ──────────
     Sizing lives in `.Values.api.database`; both the API and the worker read
     the same values so a namespace pool behaves identically wherever it is
     opened. */}}
- name: PRISMA_POOL_MAX
  value: {{ .Values.api.database.poolMax | quote }}
- name: PRISMA_INTERACTIVE_POOL_MAX
  value: {{ .Values.api.database.interactivePoolMax | quote }}
- name: JOB_QUEUE_POOL_MAX
  value: {{ .Values.api.database.jobQueuePoolMax | quote }}
- name: PRISMA_MAX_RESIDENT
  value: {{ .Values.api.database.maxResidentNamespaces | quote }}
- name: PRISMA_CONNECTION_TIMEOUT_MS
  value: {{ .Values.api.database.connectionTimeoutMs | quote }}
- name: PRISMA_IDLE_TIMEOUT_MS
  value: {{ .Values.api.database.idleTimeoutMs | quote }}
- name: PRISMA_TX_MAX_WAIT_MS
  value: {{ .Values.api.database.transactionMaxWaitMs | quote }}
- name: PRISMA_TX_TIMEOUT_MS
  value: {{ .Values.api.database.transactionTimeoutMs | quote }}
- name: DB_RETRY_ATTEMPTS
  value: {{ .Values.api.database.retryAttempts | quote }}
- name: MAX_CONCURRENT_NAMESPACE_JOBS
  value: {{ .Values.worker.maxConcurrentNamespaceJobs | quote }}
- name: NAMESPACE_JOB_SLOT_TIMEOUT_MS
  value: {{ mul (int .Values.worker.namespaceJobSlotTimeoutSeconds) 1000 | quote }}
- name: NAMESPACE_RETENTION_DAYS
  value: {{ .Values.api.namespaceRetentionDays | quote }}
- name: WEBHOOK_TARGET_POLICY
  value: {{ .Values.api.webhooks.targetPolicy | quote }}
- name: WEBHOOK_DELIVERY_CONCURRENCY
  value: {{ .Values.api.webhooks.deliveryConcurrency | quote }}
- name: WEBHOOK_LOG_RETENTION_DAYS
  value: {{ .Values.api.webhooks.logRetentionDays | quote }}
- name: DOMAIN_EVENT_RETENTION_DAYS
  value: {{ .Values.api.webhooks.eventRetentionDays | quote }}
{{- with .Values.api.webhooks.publicUrl }}
- name: CLASSIFYRE_PUBLIC_URL
  value: {{ . | quote }}
{{- end }}
{{- if not (hasKey .Values.api.env "CLASSIFYRE_INTERNAL_API_URL") }}
- name: CLASSIFYRE_INTERNAL_API_URL
  value: "http://{{ include "classifyre.api.fullname" . }}.{{ .Release.Namespace }}.svc.cluster.local:{{ .Values.api.service.port }}"
{{- end }}
{{- /* ── Node heap + backpressure ─────────────────────────────
     Node's default old-space cap (~512 MB) ignores the container memory
     limit, so the process OOM-crashes far below its granted memory. Raise the
     cap and set the Fastify under-pressure heap guard just below it (85%), so
     the CLI ingestion endpoints shed with 503 (CLI retries → no lost batches)
     before V8 hard-crashes. Each entry below is skipped when the same name is
     set via `.Values.api.env` (spread after this block): appending a second
     same-named entry does NOT override — the API server rejects the resulting
     strategic-merge patch ("doesn't match $setElementOrder"). */}}
{{- $heapMb := int .Values.api.maxOldSpaceSizeMb }}
{{- if and (eq $role "worker") .Values.worker.maxOldSpaceSizeMb }}
{{- $heapMb = int .Values.worker.maxOldSpaceSizeMb }}
{{- end }}
{{- if and (eq $role "sql") .Values.sqlGateway.maxOldSpaceSizeMb }}
{{- $heapMb = int .Values.sqlGateway.maxOldSpaceSizeMb }}
{{- end }}
{{- if not (hasKey .Values.api.env "NODE_OPTIONS") }}
- name: NODE_OPTIONS
  value: "--max-old-space-size={{ $heapMb }}"
{{- end }}
{{- if not (hasKey .Values.api.env "UNDER_PRESSURE_MAX_HEAP_USED_BYTES") }}
- name: UNDER_PRESSURE_MAX_HEAP_USED_BYTES
  value: {{ div (mul $heapMb 1024 1024 85) 100 | quote }}
{{- end }}
{{- /* under-pressure's OTHER threshold is total process RSS, and its library
     default is a flat 1 GB that knows nothing about this pod's limit. That
     default cannot coexist with a heap cap above it: the JS heap alone grows
     past 1 GB, isUnderPressure() latches true for the life of the process, and
     CliBackpressureGuard then 503s every CLI ingestion call for ever — scans
     fail with "Server is under load" on an API that is nowhere near its limit.
     Measured on a 4Gi API pod: VmRSS 1558 MB against the 1024 MB default.
     Size it against the memory limit instead, so it fires as the real backstop
     it is meant to be — just before the cgroup OOM-kills the pod. */}}
{{- $roleValues := ternary .Values.worker .Values.api (eq $role "worker") }}
{{- if eq $role "sql" }}{{- $roleValues = .Values.sqlGateway }}{{- end }}
{{- $limitMb := "" }}
{{- if $roleValues.resources }}{{- if $roleValues.resources.limits }}
{{- $limitMb = include "classifyre.memQuantityMb" ($roleValues.resources.limits.memory | default "") }}
{{- end }}{{- end }}
{{- /* Derived from the memory limit by default so it follows the limit
     automatically; an explicit maxRssMb still wins. 0.875 leaves the guard
     firing just under the cgroup ceiling rather than during healthy work. */}}
{{- $rssMb := 0 }}
{{- if $roleValues.maxRssMb }}
{{- $rssMb = int $roleValues.maxRssMb }}
{{- else if $limitMb }}
{{- $rssMb = div (mul (int $limitMb) 875) 1000 }}
{{- else }}
{{- $rssMb = int .Values.api.maxRssMbFallback }}
{{- end }}
{{- /* The bug this whole block exists to prevent: a heap cap at or above the
     RSS guard means the JS heap alone latches isUnderPressure() true for the
     life of the process, and every CLI ingestion call 503s for ever. Fail the
     render rather than ship an instance whose scans cannot succeed. */}}
{{- if ge $heapMb $rssMb }}
{{- fail (printf "%s: maxOldSpaceSizeMb (%d MB) must be below the RSS guard (%d MB), or the JS heap alone trips under-pressure and every CLI ingestion endpoint returns 503 permanently. Raise resources.limits.memory, or lower the heap cap." $role $heapMb $rssMb) }}
{{- end }}
{{- if not (hasKey .Values.api.env "UNDER_PRESSURE_MAX_RSS_BYTES") }}
- name: UNDER_PRESSURE_MAX_RSS_BYTES
  value: {{ mul $rssMb 1024 1024 | quote }}
{{- end }}
{{- if and (eq .Values.postgres.mode "external") .Values.postgres.external.existingSecret .Values.postgres.external.existingSecretUrlKey }}
- name: DATABASE_URL
  valueFrom:
    secretKeyRef:
      name: {{ include "classifyre.databaseSecretName" . }}
      key: {{ .Values.postgres.external.existingSecretUrlKey }}
{{- end }}
- name: EMBEDDING_ENABLED
  value: {{ .Values.api.embedding.enabled | quote }}
{{- if .Values.api.embedding.enabled }}
- name: EMBEDDING_PROVIDER
  value: {{ .Values.api.embedding.provider | quote }}
- name: EMBEDDING_MODEL
  value: {{ .Values.api.embedding.model | quote }}
- name: EMBEDDING_MODEL_REVISION
  value: {{ .Values.api.embedding.revision | quote }}
- name: EMBEDDING_DIMENSIONS
  value: {{ .Values.api.embedding.dimensions | quote }}
- name: EMBEDDING_POOLING
  value: {{ .Values.api.embedding.pooling | quote }}
- name: EMBEDDING_NORMALIZE
  value: {{ .Values.api.embedding.normalize | quote }}
- name: EMBEDDING_DTYPE
  value: {{ .Values.api.embedding.dtype | quote }}
- name: EMBEDDING_DEVICE
  value: {{ .Values.api.embedding.device | quote }}
- name: EMBEDDING_ALLOW_REMOTE_MODELS
  value: {{ .Values.api.embedding.allowRemoteModels | quote }}
{{- with .Values.api.embedding.localModelPath }}
- name: EMBEDDING_LOCAL_MODEL_PATH
  value: {{ . | quote }}
{{- end }}
- name: EMBEDDING_CACHE_DIR
  value: {{ .Values.api.embedding.cacheDir | quote }}
- name: EMBEDDING_BATCH_SIZE
  value: {{ .Values.api.embedding.batchSize | quote }}
- name: EMBEDDING_RETRY_SECONDS
  value: {{ .Values.api.embedding.retrySeconds | quote }}
- name: EMBEDDING_AUTO_BACKFILL
  value: {{ .Values.api.embedding.autoBackfill | quote }}
- name: EMBEDDING_IMAGES
  value: {{ .Values.api.embedding.images | quote }}
- name: EMBEDDING_AUDIO
  value: {{ .Values.api.embedding.audio | quote }}
- name: EMBEDDING_WORKER_CONCURRENCY
  value: {{ .Values.api.embedding.workerConcurrency | quote }}
- name: EMBEDDING_MAX_PARALLEL_CALLS
  value: {{ .Values.api.embedding.maxParallelCalls | quote }}
- name: EMBEDDING_HNSW_M
  value: {{ .Values.api.embedding.hnsw.m | quote }}
- name: EMBEDDING_HNSW_EF_CONSTRUCTION
  value: {{ .Values.api.embedding.hnsw.efConstruction | quote }}
- name: EMBEDDING_HNSW_EF_SEARCH
  value: {{ .Values.api.embedding.hnsw.efSearch | quote }}
{{- with .Values.api.embedding.external.baseUrl }}
- name: EMBEDDING_BASE_URL
  value: {{ . | quote }}
{{- end }}
{{- with .Values.api.embedding.external.existingSecret }}
- name: EMBEDDING_API_KEY
  valueFrom:
    secretKeyRef:
      name: {{ . }}
      key: {{ $root.Values.api.embedding.external.apiKeyKey }}
{{- end }}
{{- end }}
{{- range $key, $value := .Values.api.env }}
- name: {{ $key }}
  value: {{ $value | quote }}
{{- end }}
- name: POD_NAMESPACE
  valueFrom:
    fieldRef:
      fieldPath: metadata.namespace
{{- /* Outside cliJobs.enabled: a query the API runs itself needs the limits
     too. It hands them on to query Jobs; the query worker has its own. int64:
     a large number would render as 1e+10, which is no limit the CLI can read. */}}
{{- with int64 (.Values.api.cliJobs.query.snowflakeMaxEstimatedBytes | default 0) }}
- name: CLASSIFYRE_QUERY_SNOWFLAKE_MAX_ESTIMATED_BYTES
  value: {{ . | quote }}
{{- end }}
- name: CLASSIFYRE_QUERY_BIGQUERY_MAX_BYTES_BILLED
  value: {{ include "classifyre.bigqueryMaxBytesBilled" . | quote }}
{{- if .Values.api.cliJobs.enabled }}
- name: K8S_JOBS_ENABLED
  value: {{ ternary "1" "0" .Values.api.cliJobs.enabled | quote }}
- name: K8S_JOBS_NAMESPACE
  value: {{ default .Release.Namespace .Values.api.cliJobs.namespace | quote }}
{{- if .Values.api.cliJobs.kubeApiCaCertPath }}
{{- /* Trust the cluster CA so the k8s client can create CLI Jobs over TLS
       against self-signed API servers (e.g. k3d/k3s). Node reads this at
       startup and merges it into its trust store. */}}
- name: NODE_EXTRA_CA_CERTS
  value: {{ .Values.api.cliJobs.kubeApiCaCertPath | quote }}
{{- end }}
- name: K8S_CLI_JOB_TEMPLATE_PATH
  value: /etc/classifyre/cli-job-template/job-template.json
- name: K8S_CLI_JOB_WAIT_TIMEOUT_SECONDS
  value: {{ .Values.api.cliJobs.waitTimeoutSeconds | quote }}
- name: K8S_CLI_JOB_POLL_INTERVAL_MS
  value: {{ .Values.api.cliJobs.pollIntervalMs | quote }}
- name: K8S_CLI_JOB_CLEANUP_POLICY
  value: {{ .Values.api.cliJobs.cleanupPolicy | quote }}
- name: K8S_CLI_JOB_WORKDIR
  value: {{ .Values.api.cliJobs.workDir | quote }}
{{- if include "classifyre.queryWorker.enabled" . }}
{{- /* SQL queries go to the warm query worker first (both the API and the SQL
     gateway run them); a Job runs what it cannot take. Without the worker the
     API keeps its own per-person default, sized for one Job per query. */}}
- name: QUERY_MAX_ACTIVE_PER_PERSON
  value: {{ .Values.queryWorker.maxActivePerPerson | quote }}
- name: QUERY_MAX_ACTIVE_PER_WORKSPACE
  value: {{ .Values.queryWorker.maxActivePerWorkspace | quote }}
- name: QUERY_MAX_OVERFLOW_JOBS_PER_WORKSPACE
  value: {{ .Values.queryWorker.maxOverflowJobsPerWorkspace | quote }}
- name: QUERY_WORKER_URL
  value: {{ printf "http://%s:%v" (include "classifyre.queryWorker.fullname" .) .Values.queryWorker.port | quote }}
- name: QUERY_WORKER_TOKEN_FILE
  value: {{ include "classifyre.queryWorker.tokenFile" . | quote }}
- name: QUERY_WORKER_OVERFLOW
  value: {{ .Values.queryWorker.overflow | quote }}
{{- end }}
# The folders a query's local sources may lie in (session.check_local_root):
# the mounted ones, and no other.
- name: K8S_CLI_QUERY_LOCAL_ROOTS
  value: {{ include "classifyre.localFolders.mountPaths" . | quote }}
{{- with .Values.api.cliJobs.query }}
- name: K8S_CLI_QUERY_JOB_MEMORY
  value: {{ .memory | quote }}
- name: K8S_CLI_QUERY_JOB_CPU
  value: {{ .cpu | quote }}
- name: K8S_CLI_QUERY_JOB_MAX_SPILL
  value: {{ .maxSpill | quote }}
- name: K8S_CLI_QUERY_JOB_DISK_REQUEST
  value: {{ .ephemeralStorageRequest | quote }}
- name: K8S_CLI_QUERY_JOB_DISK
  value: {{ .ephemeralStorageLimit | quote }}
{{- $queryPriority := include "classifyre.priorityClassName" (dict "name" .priorityClassName "root" $.root) }}
{{- if $queryPriority }}
- name: K8S_CLI_QUERY_JOB_PRIORITY_CLASS
  value: {{ $queryPriority | quote }}
{{- end }}
{{- end }}
{{- with .Values.api.cliJobs.workflow }}
- name: K8S_CLI_WORKFLOW_JOB_MEMORY
  value: {{ .memory | quote }}
- name: K8S_CLI_WORKFLOW_JOB_CPU_REQUEST
  value: {{ .cpuRequest | quote }}
- name: K8S_CLI_WORKFLOW_JOB_CPU
  value: {{ .cpu | quote }}
- name: K8S_CLI_WORKFLOW_JOB_DISK_REQUEST
  value: {{ .ephemeralStorageRequest | quote }}
- name: K8S_CLI_WORKFLOW_JOB_DISK
  value: {{ .ephemeralStorageLimit | quote }}
- name: WORKFLOW_TIMEOUT_SECONDS
  value: {{ .timeoutSeconds | quote }}
- name: WORKFLOW_MAX_TABLE_BYTES
  value: {{ int64 .maxTableBytes | quote }}
- name: WORKFLOW_READ_TIMEOUT_SECONDS
  value: {{ .readTimeoutSeconds | quote }}
{{- end }}
{{- if .Values.api.cliJobs.huggingFace.existingSecret }}
- name: HF_TOKEN_INSTANCE_SET
  value: "1"
{{- end }}
{{- end }}
{{- /* ── Email (docs: Deployment → Email). Only the worker sends, so only it
     gets the server and the password; the API just says that there is one. ── */}}
{{- if and .Values.email.enabled (ne $role "sql") }}
{{- $emailSecret := .Values.email.auth.existingSecret | default (printf "%s-email" (include "classifyre.fullname" .)) }}
{{- with .Values.email }}
- name: EMAIL_ENABLED
  value: "true"
{{- if eq $role "worker" }}
- name: EMAIL_HOST
  value: {{ .host | quote }}
- name: EMAIL_PORT
  value: {{ .port | quote }}
- name: EMAIL_SECURITY
  value: {{ .security | quote }}
- name: EMAIL_FROM
  value: {{ .from | quote }}
{{- with .replyTo }}
- name: EMAIL_REPLY_TO
  value: {{ . | quote }}
{{- end }}
{{- if or .auth.existingSecret .auth.username }}
{{- $own := not .auth.existingSecret }}
- name: EMAIL_USERNAME
  valueFrom:
    secretKeyRef:
      name: {{ $emailSecret }}
      key: {{ ternary "username" .auth.existingSecretUsernameKey $own }}
- name: EMAIL_PASSWORD
  valueFrom:
    secretKeyRef:
      name: {{ $emailSecret }}
      key: {{ ternary "password" .auth.existingSecretPasswordKey $own }}
{{- end }}
{{- if .ca.existingSecret }}
- name: EMAIL_CA
  valueFrom:
    secretKeyRef:
      name: {{ .ca.existingSecret }}
      key: {{ .ca.key }}
{{- end }}
{{- end }}
{{- end }}
{{- end }}
{{- /* ── S3 storage of scan logs ──────────────────────────── */}}
- name: S3_CONFIGURED
  value: {{ .Values.logStorage.enabled | quote }}
{{- if .Values.logStorage.enabled }}
- name: S3_BUCKET
  value: {{ .Values.logStorage.bucket | quote }}
- name: S3_LOG_PREFIX
  value: {{ .Values.logStorage.prefix | quote }}
- name: S3_REGION
  value: {{ .Values.logStorage.region | quote }}
- name: S3_FORCE_PATH_STYLE
  value: {{ .Values.logStorage.forcePathStyle | quote }}
{{- $s3Endpoint := include "classifyre.s3Endpoint" . }}
{{- if $s3Endpoint }}
- name: S3_ENDPOINT
  value: {{ $s3Endpoint | quote }}
{{- end }}
- name: S3_ACCESS_KEY_ID
  valueFrom:
    secretKeyRef:
      name: {{ include "classifyre.s3SecretName" . }}
      key: {{ include "classifyre.s3SecretAccessKeyIdKey" . }}
- name: S3_SECRET_ACCESS_KEY
  valueFrom:
    secretKeyRef:
      name: {{ include "classifyre.s3SecretName" . }}
      key: {{ include "classifyre.s3SecretSecretAccessKeyKey" . }}
{{- end }}
{{- include "classifyre.telemetryEnv" . | nindent 0 }}
{{- include "classifyre.iam.env" . | nindent 0 }}
{{- include "classifyre.tenantDatabases.env" . | nindent 0 }}
- name: IAM_DIRECTORY_SIGN_IN_MAX_AGE_HOURS
  value: {{ .Values.iam.directorySignInMaxAgeHours | int | quote }}
- name: IAM_API_CLIENT_ID
  value: classifyre-api
- name: IAM_API_CLIENT_SECRET
  valueFrom:
    secretKeyRef:
      name: {{ include "classifyre.iam.secretName" . }}
      key: api-client-secret
{{- if .Values.sqlGateway.enabled }}
{{- /* What the app says about SQL connections (every role: the API answers it). The gateway's own pod sets SQL_GATEWAY_ENABLED itself. */}}
{{- if ne $role "sql" }}
- name: SQL_GATEWAY_ENABLED
  value: "true"
{{- end }}
- name: SQL_GATEWAY_PUBLIC_HOST
  value: {{ .Values.sqlGateway.publicHost | quote }}
- name: SQL_GATEWAY_PUBLIC_PORT
  value: {{ .Values.sqlGateway.publicPort | quote }}
{{- if not (kindIs "invalid" .Values.sqlGateway.directTls) }}
- name: SQL_GATEWAY_DIRECT_TLS
  value: {{ .Values.sqlGateway.directTls | quote }}
{{- else if .Values.sqlGateway.traefik.enabled }}
{{- /* Traefik knows the PostgreSQL protocol, also on 443. */}}
- name: SQL_GATEWAY_DIRECT_TLS
  value: "false"
{{- end }}
- name: SQL_GATEWAY_TLS_ENABLED
  value: {{ .Values.sqlGateway.tls.enabled | quote }}
{{- if .Values.sqlGateway.tls.enabled }}
- name: SQL_GATEWAY_TLS_CA_FILE
  value: /etc/classifyre/sql-tls/ca.crt
{{- end }}
{{- end }}
{{- with .Values.api.extraEnv }}
{{- toYaml . | nindent 0 }}
{{- end }}
{{- end -}}
{{- end -}}

{{/*
Mounted folders (`api.localFolders`), rendered as JSON fragments for the CLI
job template.

A folder-backed source — the "Mounted Folder" type, or a CUSTOM notebook's
`ctx.folder(...)` — reads a path on the machine that runs the scan. In the
all-in-one image that is the container, and a bind mount is enough. In
Kubernetes it is the CLI job pod, so the
data has to be mounted into that pod, and these two helpers are what put it
there. Each entry becomes one volume plus one volumeMount, so an operator
declares the corpus once and every scan, notebook run and connection test sees
it at the same path.

Only CLI job pods get these mounts: the API and worker never open the folder,
they only store and hand on the path the user typed.
*/}}
{{- /* api.localFolders mount paths, comma-separated (empty: none). */ -}}
{{- define "classifyre.localFolders.mountPaths" -}}
{{- $paths := list -}}
{{- range .Values.api.localFolders }}{{- $paths = append $paths .mountPath -}}{{- end -}}
{{- join "," $paths -}}
{{- end }}

{{- define "classifyre.localFolders.volumeMountsJson" -}}
{{- range $i, $folder := .Values.api.localFolders }}
{{- if $i }},{{ end }}
{"name": "local-folder-{{ $folder.name }}", "mountPath": {{ $folder.mountPath | quote }}, "readOnly": {{ ne $folder.readOnly false }}}
{{- end }}
{{- end }}

{{- define "classifyre.localFolders.volumesJson" -}}
{{- range $i, $folder := .Values.api.localFolders }}
{{- if $i }},{{ end }}
{{ merge (dict "name" (printf "local-folder-%s" $folder.name)) (omit $folder "name" "mountPath" "readOnly") | toJson }}
{{- end }}
{{- end }}

{{/*
Convert a Kubernetes memory quantity ("2Gi", "512Mi", "1G") to whole MB.

Exists so the memory-derived env knobs below have ONE source of truth. Before
this, `resources.limits.memory`, `maxOldSpaceSizeMb` and `maxRssMb` were three
independent numbers an operator had to keep in agreement by hand, and the
consequence of forgetting was not a crash but a subtle misbehaviour: an RSS
guard sized for a smaller pod sheds every CLI ingestion request with 503 while
the API sits at a third of its limit.

Fractional quantities ("1.5Gi") and unrecognised units return an empty string,
so callers fall back to their explicit value rather than silently computing a
wrong one from a truncated integer.
*/}}
{{- define "classifyre.memQuantityMb" -}}
{{- $q := . | toString -}}
{{- if regexMatch "^[0-9]+Gi$" $q -}}
{{- mul (trimSuffix "Gi" $q | int) 1024 -}}
{{- else if regexMatch "^[0-9]+Mi$" $q -}}
{{- trimSuffix "Mi" $q | int -}}
{{- else if regexMatch "^[0-9]+G$" $q -}}
{{- div (mul (trimSuffix "G" $q | int) 1000000000) 1048576 -}}
{{- else if regexMatch "^[0-9]+M$" $q -}}
{{- div (mul (trimSuffix "M" $q | int) 1000000) 1048576 -}}
{{- end -}}
{{- end -}}

{{/*
PriorityClass is cluster-scoped, so a fixed name collides across releases
sharing the cluster (e.g. `classifyre` prod and a `preview-develop`): whichever
release deploys second gets rejected with an ownership-metadata error because
Helm won't adopt an object annotated for another release. Prefixing with
.Release.Name gives each release its own object while the numeric `value`
(the thing that actually governs preemption) stays whatever values.yaml says,
so relative priority across releases on the same node is unchanged.

Usage: {{ include "classifyre.priorityClassServiceName" . }}
*/}}
{{- define "classifyre.priorityClassServiceName" -}}
{{- printf "%s-%s" .Release.Name .Values.priorityClasses.serviceName -}}
{{- end -}}

{{- define "classifyre.priorityClassBatchName" -}}
{{- printf "%s-%s" .Release.Name .Values.priorityClasses.batchName -}}
{{- end -}}

{{- define "classifyre.priorityClassInteractiveName" -}}
{{- printf "%s-%s" .Release.Name .Values.priorityClasses.interactiveName -}}
{{- end -}}

{{/*
A pod or container security context. On OpenShift (`openshift.enabled`) the
fixed user and group IDs are left out: the platform gives every namespace its
own range and refuses pods that ask for an ID outside it.

Usage: {{ include "classifyre.securityContext" (dict "context" .Values.api.podSecurityContext "root" $) }}
*/}}
{{- define "classifyre.securityContext" -}}
{{- $context := .context | default dict -}}
{{- if .root.Values.openshift.enabled -}}
{{- $context = omit $context "runAsUser" "runAsGroup" "fsGroup" "supplementalGroups" -}}
{{- end -}}
{{- toYaml $context -}}
{{- end -}}

{{/*
Resolve a pod's priorityClassName, refusing to name a class this release has
not created.

Referencing a missing PriorityClass is not a soft failure: the API server
rejects the pod outright with `no PriorityClass with name ... was found`, the
ReplicaSet reports FailedCreate, and the Deployment sits at 0 replicas. Applied
to Postgres that is a database outage produced entirely by a rendering mistake.

It is an easy mistake to make, because the two halves live in different files:
the class names default to the chart's own in values.yaml, while
`priorityClasses.create` is commonly flipped off in an environment overlay. A
values file that turns creation off while leaving the defaults alone renders a
dangling reference.

So: a name matching the chart's own default (`priorityClasses.serviceName` /
`.batchName`) is resolved to the actual release-scoped object name only when
this release is creating the classes; otherwise it renders as nothing (no
priorityClassName on the pod). Any other name is assumed to be externally
managed (a platform-wide class) and is passed through untouched.

Usage: {{ include "classifyre.priorityClassName" (dict "name" .Values.api.priorityClassName "root" .) }}
*/}}
{{- define "classifyre.priorityClassName" -}}
{{- $name := .name | default "" -}}
{{- $pc := .root.Values.priorityClasses -}}
{{- if eq $name $pc.serviceName -}}
{{- if $pc.create -}}{{- include "classifyre.priorityClassServiceName" .root -}}{{- end -}}
{{- else if eq $name $pc.batchName -}}
{{- if $pc.create -}}{{- include "classifyre.priorityClassBatchName" .root -}}{{- end -}}
{{- else if eq $name $pc.interactiveName -}}
{{- if $pc.create -}}{{- include "classifyre.priorityClassInteractiveName" .root -}}{{- end -}}
{{- else -}}
{{- $name -}}
{{- end -}}
{{- end -}}

{{- /*
Identity and access management (docs/prd/IAM-access-management.md §9). The
identity server is named `iam` in every resource and value of this chart.
*/ -}}
{{- define "classifyre.iam.fullname" -}}
{{- printf "%s-iam" (include "classifyre.fullname" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "classifyre.iam.secretName" -}}
{{- if .Values.iam.existingSecret -}}
{{- .Values.iam.existingSecret -}}
{{- else -}}
{{- include "classifyre.iam.fullname" . -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.iam.path" -}}
{{- .Values.iam.path | trimSuffix "/" -}}
{{- end -}}

{{- define "classifyre.iam.appUrl" -}}
{{- if .Values.iam.appUrl -}}
{{- .Values.iam.appUrl | trimSuffix "/" -}}
{{- else -}}
{{- $scheme := ternary "https" "http" (gt (len .Values.ingress.tls) 0) -}}
{{- printf "%s://%s" $scheme .Values.ingress.host -}}
{{- end -}}
{{- end -}}

{{- /* Public URL people reach the identity server at. Always the web app's
     own address plus the proxied `/iam` path — the same way `/api` lives
     wherever the web app is, with no separate host to configure. Tokens
     carry it as their issuer. */ -}}
{{- define "classifyre.iam.publicUrl" -}}
{{- printf "%s%s" (include "classifyre.iam.appUrl" .) (include "classifyre.iam.path" .) -}}
{{- end -}}

{{- /* In-cluster URL for the API: keys, token checks and membership lookups. */ -}}
{{- define "classifyre.iam.internalUrl" -}}
{{- printf "http://%s:8080%s" (include "classifyre.iam.fullname" .) (include "classifyre.iam.path" .) -}}
{{- end -}}

{{- /* In-cluster URL of the identity server the web's `/iam/[...path]` route proxies to. */ -}}
{{- define "classifyre.iam.serviceUrl" -}}
{{- printf "http://%s:8080%s" (include "classifyre.iam.fullname" .) (include "classifyre.iam.path" .) -}}
{{- end -}}

{{- /* ConfigMap key of a theme file: its path under files/iam/theme, with
     `/` (not allowed in keys) as `__`. */ -}}
{{- define "classifyre.iam.themeKey" -}}
{{- trimPrefix "files/iam/theme/" . | replace "/" "__" -}}
{{- end -}}

{{- /* A short hash of every theme file: changes whenever the theme does. */ -}}
{{- define "classifyre.iam.themeHash" -}}
{{- $all := "" -}}
{{- range $path, $_ := .Files.Glob "files/iam/theme/**" -}}
{{- $all = printf "%s%s=%s;" $all $path ($.Files.Get $path | sha256sum) -}}
{{- end -}}
{{- $all | sha256sum | trunc 10 -}}
{{- end -}}

{{- /* Where each theme file lands under /opt/keycloak/themes/classifyre.
     Files under shared/ (fonts, logo, brand styles) go into the resources
     of every theme type, so the ConfigMap holds them once. */ -}}
{{- define "classifyre.iam.themeItems" -}}
{{- range $path, $_ := .Files.Glob "files/iam/theme/**" }}
{{- $rel := trimPrefix "files/iam/theme/" $path }}
{{- if hasPrefix "shared/" $rel }}
{{- range $type := list "login" "admin" "account" }}
- key: {{ include "classifyre.iam.themeKey" $path }}
  path: {{ printf "%s/resources/%s" $type (trimPrefix "shared/" $rel) }}
{{- end }}
{{- else }}
- key: {{ include "classifyre.iam.themeKey" $path }}
  path: {{ $rel }}
{{- end }}
{{- end }}
{{- end -}}

{{- define "classifyre.iam.issuerUrl" -}}
{{- printf "%s/realms/%s" (include "classifyre.iam.publicUrl" .) .Values.iam.realm -}}
{{- end -}}

{{- define "classifyre.iam.dbHost" -}}
{{- if eq .Values.iam.database.mode "external" -}}
{{- .Values.iam.database.external.host -}}
{{- else -}}
{{- include "classifyre.databaseHost" . -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.iam.dbPort" -}}
{{- if eq .Values.iam.database.mode "external" -}}
{{- .Values.iam.database.external.port | toString -}}
{{- else -}}
{{- include "classifyre.databasePort" . -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.iam.dbName" -}}
{{- if eq .Values.iam.database.mode "external" -}}
{{- .Values.iam.database.external.database -}}
{{- else -}}
{{- .Values.iam.database.name -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.iam.dbUser" -}}
{{- if eq .Values.iam.database.mode "external" -}}
{{- .Values.iam.database.external.username -}}
{{- else -}}
{{- .Values.iam.database.username -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.iam.dbSecretName" -}}
{{- if eq .Values.iam.database.mode "external" -}}
{{- .Values.iam.database.external.existingSecret -}}
{{- else if .Values.iam.database.existingSecret -}}
{{- .Values.iam.database.existingSecret -}}
{{- else if eq .Values.postgres.mode "cnpg" -}}
{{- printf "%s-db" (include "classifyre.iam.fullname" .) -}}
{{- else -}}
{{- include "classifyre.iam.secretName" . -}}
{{- end -}}
{{- end -}}

{{- define "classifyre.iam.dbPasswordKey" -}}
{{- if eq .Values.iam.database.mode "external" -}}
{{- .Values.iam.database.external.existingSecretPasswordKey -}}
{{- else -}}
password
{{- end -}}
{{- end -}}

{{- /* Environment the API and the web share to find the identity server.
     The API talks to it directly in-cluster (JWKS, admin lookups); the web
     also proxies browsers to it (route `/iam/[...path]`), so it gets the
     service URL too. */ -}}
{{- /* With sign-in the API works on the control database and one database
     per tenant (docs/prd/TEN §4.1). API pods and the migration init container
     need the same values; the web app does not. */ -}}
{{- define "classifyre.tenantDatabases.env" -}}
- name: CLASSIFYRE_CONTROL_DATABASE
  value: {{ .Values.iam.controlDatabase | quote }}
- name: CLASSIFYRE_TENANT_DATABASE_KEY
  valueFrom:
    secretKeyRef:
      name: {{ include "classifyre.iam.secretName" . }}
      key: tenant-database-key
{{- end -}}

{{- define "classifyre.iam.env" -}}
- name: IAM_ISSUER_URL
  value: {{ include "classifyre.iam.issuerUrl" . | quote }}
{{- if .Values.iam.dynamicHostname }}
- name: IAM_ISSUER_ANY_HOST
  value: "true"
{{- end }}
- name: IAM_INTERNAL_URL
  value: {{ include "classifyre.iam.internalUrl" . | quote }}
- name: IAM_SERVICE_URL
  value: {{ include "classifyre.iam.serviceUrl" . | quote }}
- name: IAM_REALM
  value: {{ .Values.iam.realm | quote }}
- name: IAM_APP_URL
  value: {{ include "classifyre.iam.appUrl" . | quote }}
- name: IAM_BOOTSTRAP_TENANT
  value: {{ .Values.iam.bootstrap.tenant.alias | quote }}
- name: IAM_EXPOSE_ADMIN_CONSOLE
  value: {{ .Values.iam.exposeAdminConsole | quote }}
- name: IAM_REALM_CONSOLE
  value: {{ .Values.iam.realmConsole | quote }}
{{- end -}}

{{/*
Ports DNS answers on. OpenShift's DNS pods listen on 5353 behind the Service's
53, and its network plugin checks policies against the pod's port.
*/}}
{{- define "classifyre.networkPolicy.dnsPorts" -}}
{{- $ports := list -}}
{{- range (ternary (list 53 5353) (list 53) .Values.openshift.enabled) -}}
{{- $ports = concat $ports (list (dict "protocol" "UDP" "port" .) (dict "protocol" "TCP" "port" .)) -}}
{{- end -}}
{{- toYaml $ports -}}
{{- end }}

{{/*
Who may reach the API and web from outside the namespace, as JSON: the selector
from the values, or OpenShift's router. Empty: nobody.
*/}}
{{- define "classifyre.networkPolicy.ingressNamespaceSelector" -}}
{{- if .Values.networkPolicy.ingressNamespaceSelector -}}
{{- .Values.networkPolicy.ingressNamespaceSelector | toJson -}}
{{- else if .Values.openshift.enabled -}}
{{- dict "matchLabels" (dict "network.openshift.io/policy-group" "ingress") | toJson -}}
{{- end -}}
{{- end }}
