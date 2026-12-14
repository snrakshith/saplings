# Native smoke scenario

Install Maestro and a debug app on a simulator or emulator. Run
`maestro test maestro/welcome.yaml` from the generated workspace root. The flow
covers guest launch, help and consent navigation without a backend or credentials.
If you change the generated application ID, update the appId in the flow as well.

Authenticated device smoke tests, provider sandboxes and signed release verification
are separate acceptance requirements.
