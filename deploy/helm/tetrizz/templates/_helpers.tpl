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

{{- define "tetrizz.secretEnv" -}}
- name: {{ .name }}
  valueFrom:
    secretKeyRef:
      name: {{ .secret }}
      key: {{ .key }}
      optional: {{ .optional | default false }}
{{- end }}
