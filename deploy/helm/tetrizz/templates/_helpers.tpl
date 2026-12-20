{{- define "tetrizz.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "tetrizz.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{- define "tetrizz.server.fullname" -}}
{{- printf "%s-server" (include "tetrizz.fullname" . | trunc 56 | trimSuffix "-") }}
{{- end }}

{{- define "tetrizz.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "tetrizz.selectorLabels" -}}
app.kubernetes.io/name: {{ include "tetrizz.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{- define "tetrizz.server.selectorLabels" -}}
{{ include "tetrizz.selectorLabels" . }}
app.kubernetes.io/component: server
{{- end }}

{{- define "tetrizz.labels" -}}
helm.sh/chart: {{ include "tetrizz.chart" . }}
{{ include "tetrizz.selectorLabels" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: tetrizz
{{- end }}

{{- define "tetrizz.server.labels" -}}
{{ include "tetrizz.labels" . }}
app.kubernetes.io/component: server
{{- end }}

{{- define "tetrizz.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "tetrizz.server.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/* A digest wins over a tag; without either the image of this chart version is used. */}}
{{- define "tetrizz.server.image" -}}
{{- if .Values.image.digest }}
{{- printf "%s@%s" .Values.image.repository .Values.image.digest }}
{{- else }}
{{- printf "%s:%s" .Values.image.repository (default .Chart.AppVersion .Values.image.tag) }}
{{- end }}
{{- end }}

{{/* Environment values are strings. YAML numbers arrive as floats, which print as 1e+06 from a million up. */}}
{{- define "tetrizz.settingValue" -}}
{{- if kindIs "float64" . }}{{ int64 . | toString }}{{ else }}{{ toString . }}{{ end }}
{{- end }}

{{/* Seconds the server needs to stop: the wait before it starts to stop, its own grace, and some room for the rooms to move. */}}
{{- define "tetrizz.server.stopSeconds" -}}
{{- $grace := int (default 5 (get .Values.server.config "SHUTDOWN_GRACE_SECONDS")) }}
{{- add (int .Values.server.preStopSeconds) $grace 5 }}
{{- end }}

{{/* Seconds a server may take to start: with PostgreSQL it waits for the database (DB_CONNECT_TIMEOUT_SECONDS, 120 unless set) before it listens, and then needs some room to open, migrate and listen. */}}
{{- define "tetrizz.server.startSeconds" -}}
{{- if eq .Values.database.driver "postgres" }}
{{- /* `default` would turn a 0 (no wait) into 120, so the key is looked for. */}}
{{- $wait := 120 }}
{{- if hasKey .Values.server.config "DB_CONNECT_TIMEOUT_SECONDS" }}{{ $wait = int (get .Values.server.config "DB_CONNECT_TIMEOUT_SECONDS") }}{{ end }}
{{- add $wait 20 }}
{{- else }}0{{- end }}
{{- end }}

{{- define "tetrizz.secretEnv" -}}
- name: {{ .name }}
  valueFrom:
    secretKeyRef:
      name: {{ .secret }}
      key: {{ .key }}
      optional: {{ .optional | default false }}
{{- end }}

{{- define "tetrizz.web.fullname" -}}
{{- printf "%s-web" (include "tetrizz.fullname" . | trunc 59 | trimSuffix "-") }}
{{- end }}

{{- define "tetrizz.web.selectorLabels" -}}
{{ include "tetrizz.selectorLabels" . }}
app.kubernetes.io/component: web
{{- end }}

{{- define "tetrizz.web.labels" -}}
{{ include "tetrizz.labels" . }}
app.kubernetes.io/component: web
{{- end }}

{{/* Same rule as the server image: a digest wins over a tag; without either, the image of this chart version. */}}
{{- define "tetrizz.web.image" -}}
{{- if .Values.web.image.digest }}
{{- printf "%s@%s" .Values.web.image.repository .Values.web.image.digest }}
{{- else }}
{{- printf "%s:%s" .Values.web.image.repository (default .Chart.AppVersion .Values.web.image.tag) }}
{{- end }}
{{- end }}

{{/* The most pods the server can have at once: what the autoscaler may reach, or the fixed count. */}}
{{- define "tetrizz.server.maxPods" -}}
{{- if .Values.autoscaling.server.enabled }}{{ .Values.autoscaling.server.maxReplicas }}{{ else }}{{ .Values.replicaCount }}{{ end }}
{{- end }}

{{- define "tetrizz.web.maxPods" -}}
{{- if .Values.autoscaling.web.enabled }}{{ .Values.autoscaling.web.maxReplicas }}{{ else }}{{ .Values.web.replicaCount }}{{ end }}
{{- end }}

{{/* The rules every route sends to the room server: the socket, the API and the health check. Never /metrics, never /readyz. */}}
{{- define "tetrizz.ingressPath" -}}
- path: {{ .path }}
  pathType: {{ .type }}
  backend:
    service:
      name: {{ .service }}
      port:
        number: {{ .port }}
{{- end }}

{{/* The CloudNativePG Cluster. Its name is kept short: the operator adds -rw, -r, -ro and an instance number to it. */}}
{{- define "tetrizz.postgres.fullname" -}}
{{- printf "%s-postgres" (include "tetrizz.fullname" . | trunc 41 | trimSuffix "-") }}
{{- end }}

{{/* The name the Barman Cloud plugin is known by, in the Cluster's `plugins` and `externalClusters` and in the ScheduledBackup. */}}
{{- define "tetrizz.postgres.backupPlugin" -}}barman-cloud.cloudnative-pg.io{{- end }}

{{/* The ObjectStore the Cluster archives to and restores from: the one the owner named, or the one this chart makes (named like the Cluster). */}}
{{- define "tetrizz.postgres.objectStore" -}}
{{- default (include "tetrizz.postgres.fullname" .) .Values.database.cnpg.backup.existingObjectStore }}
{{- end }}

{{/* The folder of the bucket the Cluster writes its copies to: backup.serverName, or the Cluster's own name (the plugin's default). */}}
{{- define "tetrizz.postgres.archiveName" -}}
{{- default (include "tetrizz.postgres.fullname" .) .Values.database.cnpg.backup.serverName }}
{{- end }}

{{/* The folder a restore reads: recovery.serverName, or the Cluster's own name (a reinstall under the same name). */}}
{{- define "tetrizz.postgres.recoverySource" -}}
{{- default (include "tetrizz.postgres.fullname" .) .Values.database.cnpg.recovery.serverName }}
{{- end }}

{{- define "tetrizz.postgres.labels" -}}
{{ include "tetrizz.labels" . }}
app.kubernetes.io/component: database
{{- end }}

{{/* Where the server reads DATABASE_URL: the Secret the operator makes (<cluster>-app, key uri), or the one the owner names. */}}
{{- define "tetrizz.database.secretName" -}}
{{- if .Values.database.cnpg.enabled }}{{ include "tetrizz.postgres.fullname" . }}-app{{ else }}{{ .Values.database.existingSecret }}{{ end }}
{{- end }}

{{- define "tetrizz.database.secretKey" -}}
{{- if .Values.database.cnpg.enabled }}uri{{ else }}{{ .Values.database.secretKey }}{{ end }}
{{- end }}

{{/* The in-chart Valkey: a Deployment and a Service named <fullname>-valkey. */}}
{{- define "tetrizz.valkey.fullname" -}}
{{- printf "%s-valkey" (include "tetrizz.fullname" . | trunc 56 | trimSuffix "-") }}
{{- end }}

{{- define "tetrizz.valkey.selectorLabels" -}}
{{ include "tetrizz.selectorLabels" . }}
app.kubernetes.io/component: valkey
{{- end }}

{{- define "tetrizz.valkey.labels" -}}
{{ include "tetrizz.labels" . }}
app.kubernetes.io/component: valkey
{{- end }}

{{- define "tetrizz.valkey.image" -}}
{{- if .Values.backplane.valkey.image.digest }}
{{- printf "%s@%s" .Values.backplane.valkey.image.repository .Values.backplane.valkey.image.digest }}
{{- else }}
{{- printf "%s:%s" .Values.backplane.valkey.image.repository .Values.backplane.valkey.image.tag }}
{{- end }}
{{- end }}

{{/* maxmemory in MiB: three quarters of the pod's memory, the rest is for the process itself and its buffers. */}}
{{- define "tetrizz.valkey.maxMemoryMb" -}}
{{- div (mul 3 (int .Values.backplane.valkey.memoryMb)) 4 }}
{{- end }}

{{/* The SQLite lite mode (database.driver sqlite): the data volume, the backup volume and the backup CronJob. */}}
{{- define "tetrizz.sqlite.dataClaim" -}}
{{- if .Values.database.sqlite.storage.existingClaim }}{{ .Values.database.sqlite.storage.existingClaim }}{{ else }}{{ printf "%s-sqlite" (include "tetrizz.fullname" . | trunc 56 | trimSuffix "-") }}{{ end }}
{{- end }}

{{/* Kept to 50 characters: the name of a CronJob has 11 more added to it for each Job. */}}
{{- define "tetrizz.sqlite.backup.fullname" -}}
{{- printf "%s-sqlite-backup" (include "tetrizz.fullname" . | trunc 34 | trimSuffix "-") }}
{{- end }}

{{- define "tetrizz.sqlite.backupClaim" -}}
{{- if .Values.database.sqlite.backup.storage.existingClaim }}{{ .Values.database.sqlite.backup.storage.existingClaim }}{{ else }}{{ include "tetrizz.sqlite.backup.fullname" . }}{{ end }}
{{- end }}

{{/* The ConfigMap with the backup and restore scripts. */}}
{{- define "tetrizz.sqlite.tools.fullname" -}}
{{- printf "%s-sqlite-tools" (include "tetrizz.fullname" . | trunc 46 | trimSuffix "-") }}
{{- end }}

{{- define "tetrizz.sqlite.labels" -}}
{{ include "tetrizz.labels" . }}
app.kubernetes.io/component: database
{{- end }}

{{- define "tetrizz.sqlite.backup.selectorLabels" -}}
{{ include "tetrizz.selectorLabels" . }}
app.kubernetes.io/component: sqlite-backup
{{- end }}

{{- define "tetrizz.sqlite.backup.labels" -}}
{{ include "tetrizz.labels" . }}
app.kubernetes.io/component: sqlite-backup
{{- end }}

{{/* podSecurityContext plus the group that may write the volume; a fsGroup set in podSecurityContext wins. */}}
{{- define "tetrizz.sqlite.podSecurityContext" -}}
{{- $ctx := deepCopy .Values.podSecurityContext }}
{{- if not (hasKey $ctx "fsGroup") }}{{- $_ := set $ctx "fsGroup" (int .Values.database.sqlite.storage.fsGroup) }}{{- end }}
{{- if not (hasKey $ctx "fsGroupChangePolicy") }}{{- $_ := set $ctx "fsGroupChangePolicy" "OnRootMismatch" }}{{- end }}
{{- toYaml $ctx }}
{{- end }}

{{/* The fewest server pods the chart is set to run: what the autoscaler may drop to, or the fixed count. */}}
{{- define "tetrizz.server.minPods" -}}
{{- if .Values.autoscaling.server.enabled }}{{ .Values.autoscaling.server.minReplicas }}{{ else }}{{ .Values.replicaCount }}{{ end }}
{{- end }}

{{/* Where the ServiceMonitor, the PodMonitor and the PrometheusRule go: the namespace your Prometheus watches, or the release's. */}}
{{- define "tetrizz.monitoring.namespace" -}}
{{- default .Release.Namespace .Values.monitoring.namespace }}
{{- end }}

{{/* The `job` label of the room server's series. A ServiceMonitor gives the name of the Service unless told otherwise. */}}
{{- define "tetrizz.monitoring.job" -}}
{{- default (include "tetrizz.server.fullname" .) .Values.monitoring.prometheusRule.job }}
{{- end }}

{{/* Every monitoring object needs the server's /metrics: stop with a message instead of a Prometheus that finds nothing. */}}
{{- define "tetrizz.monitoring.needMetrics" -}}
{{- if not .Values.metrics.enabled }}{{ fail (printf "%s needs metrics.enabled=true: the server answers /metrics only then" .what) }}{{ end }}
{{- end }}
