# Murphi web-to-native component matrix — v0.14.0

Derived from **actual source directories** and native exported functions, not marketing lists. The uploaded Murphi archive has 39 source component directories; native code provides 38 matching names (some are native approximations), with Slider outstanding. A component marked present still requires real browser/device accessibility and regression tests.

| Component | React web | React Native | Notes |
|---|---|---|---|
| Accordion | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Alert | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| AlertDialog | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Avatar | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Badge | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Box | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Breadcrumb | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Button | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Card | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Checkbox | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| ColorShowcase | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Command | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Container | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Divider | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Drawer | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Feedback | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Input | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Kbd | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| List | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Modal | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Navbar | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Progress | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Radio | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| RadioGroup | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Rating | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Select | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Separator | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Sidebar | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Slider | Present | Not implemented natively | Requires native slider package/gesture and screen-reader control |
| Spinner | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Stack | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Switch | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Table | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Tabs | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Tag | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Textarea | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Toast | Present | Native component present | Web exports ToastProvider/useToast; native uses controlled Toast |
| Tooltip | Present | Native component present | Native implementation follows RN semantics, not DOM parity |
| Typography | Present | Native component present | Native implementation follows RN semantics, not DOM parity |

## Expansion (source status; runtime evidence pending)

| Component | Web | Native | Notes |
|---|---|---|---|
| Grid | Source present | Source present | Runtime verification pending |
| IconButton | Source present | Source present | Runtime verification pending |
| Skeleton | Source present | Source present | Runtime verification pending |
| EmptyState | Source present | Existing | Runtime verification pending |
| FormControl | Source present | Source present | Runtime verification pending |
| Popover | Source present | Source present | Platform-specific host or interaction contract; verify on device |
| Menu | Source present | Source present | Runtime verification pending |
| Pagination | Source present | Source present | Runtime verification pending |
| ScrollToTop | Source present | Source present | Platform-specific host or interaction contract; verify on device |
| MultiSelect | Source present | Source present | Runtime verification pending |
| DatePicker | Source present | Source present | Platform-specific host or interaction contract; verify on device |
| DateRangePicker | Source present | Source present | Platform-specific host or interaction contract; verify on device |
| TimePicker | Source present | Source present | Platform-specific host or interaction contract; verify on device |
| FileInput | Source present | Source present | Platform-specific host or interaction contract; verify on device |
| NumberInput | Source present | Source present | Runtime verification pending |
| PasswordInput | Source present | Source present | Runtime verification pending |
| PinInput | Source present | Source present | Runtime verification pending |
| Stepper | Source present | Source present | Runtime verification pending |
| RadialProgress | Source present | Source present | Runtime verification pending |
| AspectRatio | Source present | Source present | Runtime verification pending |

Web inventory now 59 folders; 58 matching native names, with Slider still outstanding. This supersedes the historical 39/38 inventory above.
