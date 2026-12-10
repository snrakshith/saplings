# SSR integration guide

Use the host framework's Emotion SSR integration and the same initial theme and IDs on server and client. Browser globals belong in effects or event handlers. Keep portal overlays closed until mounted on the client. Avoid assuming that native modules can run in Node or that React Native Web preview proves device parity. Run renderToStaticMarkup, hydration and StrictMode regressions with both supported web React versions.
