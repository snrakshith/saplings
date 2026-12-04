# Package-first mobile engineering tracker

Status describes code committed, not native or live-provider qualification.

| Priority | Workstream                         | Owner                              | Status                                         |
| -------- | ---------------------------------- | ---------------------------------- | ---------------------------------------------- |
| P0       | API transport and response policy  | client                             | Consumed                                       |
| P0       | Rotating refresh-token session     | client                             | Reusable lifecycle, native OIDC open           |
| P0       | Identity and verified membership   | kingsman / adapters                | Existing backend primitives, integration open  |
| P0       | Durable local records and replay   | adapters / sdk                     | SQLite consumed                                |
| P0       | PostgreSQL and distributed ingress | adapters / harbor                  | Production integration open                    |
| P0       | Native builds and Maestro          | template / testing                 | Workflows and guest smoke, unverified          |
| P0       | Secure deep links                  | client / native shell              | Open                                           |
| P1       | Encrypted queue policy             | offline                            | Consumed, bounded local queue                  |
| P1       | Async preferences and state        | state                              | Consumed                                       |
| P1       | UI theme                           | murph-appui                        | Consumed                                       |
| P1       | Localization                       | i18n                               | Greeting consumed, full catalog open           |
| P1       | Server configuration               | remote-config                      | Scoped reader consumed, admin publishing open  |
| P1       | Push and billing                   | notifications / billing / adapters | Existing local mock flows, live providers open |
| P1       | Native observability and analytics | observability / miner              | Open                                           |
| P1       | Camera, biometrics, file uploads   | storage / adapters                 | Open                                           |
| P1       | Mobile binary security and DAST    | security                           | Open                                           |
| P2       | Feature-wise UI decomposition      | murph-appui / template             | Open                                           |
| P2       | Storybook and staged rollout       | template / testing                 | Open                                           |

The template owns native bridge setup, provider configuration, navigation and product-specific
screens. Existing packages own portable business logic and platform-neutral policies.
Do not duplicate implementations to mark a tracker item complete.
