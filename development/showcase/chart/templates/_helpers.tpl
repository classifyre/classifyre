{{- define "sc.labels" -}}
app.kubernetes.io/part-of: showcase-sources
app.kubernetes.io/name: {{ . }}
{{- end }}
{{- define "sc.need" -}}
{{- $v := index .root.Values.credentials .key -}}
{{- required (printf "set credentials.%s" .key) $v -}}
{{- end }}
