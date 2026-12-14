{{- define "saplings.apiImage" -}}
{{- $image := required "api.image must be an approved digest-pinned image" .Values.api.image -}}
{{- if not (regexMatch "^.+@sha256:[a-f0-9]{64}$" $image) -}}{{ fail "api.image must be digest pinned" }}{{- end -}}
{{- $image -}}
{{- end -}}
{{- define "saplings.webImage" -}}
{{- $image := required "web.image must be an approved digest-pinned image" .Values.web.image -}}
{{- if not (regexMatch "^.+@sha256:[a-f0-9]{64}$" $image) -}}{{ fail "web.image must be digest pinned" }}{{- end -}}
{{- $image -}}
{{- end -}}
{{- define "saplings.runtimeEnv" -}}
envFrom:
  - secretRef:
      name: {{ required "existingRuntimeSecret required" .Values.existingRuntimeSecret | quote }}
env:
  - { name: NODE_ENV, value: production }
  - { name: SAPLINGS_STARTER_PROFILE, value: durable }
  - { name: SAPLINGS_SANDBOX, value: 'false' }
  - { name: SAPLINGS_DEPLOYMENT_ENVIRONMENT, value: {{ .Values.environment | quote }} }
  - { name: SAPLINGS_SIGNING_KEY_FILE, value: /run/starter/signing-key.pem }
  - { name: PORT, value: '3000' }
{{- end -}}
{{- define "saplings.runtimeSecurity" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities: { drop: [ALL] }
{{- end -}}
