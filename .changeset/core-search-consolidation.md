---
"@saplings/uikit": minor
"@saplings/utils": minor
"@saplings/murphi-ui": patch
"@saplings/murph-appui": patch
---

Consolidate the former UI core and search workspaces into UIKit core and Utils search. Use the new subpath exports; the standalone package names are removed. Preserve the existing core and search implementations and share debounce/throttle from Utils without a cyclic dependency.
