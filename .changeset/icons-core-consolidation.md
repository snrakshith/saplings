---
"@saplings/uikit": minor
"@saplings/icons-native": patch
"@saplings/icons-web": patch
---

Move the shared 600-icon geometry catalog into UIKit core. Custom renderers now import from `@saplings/uikit/core/icons` or `@saplings/uikit/core/icons/<slug>`. The standalone geometry package is removed; web and native component entry points remain unchanged.
