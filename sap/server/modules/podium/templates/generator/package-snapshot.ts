// Source package manifests after consolidation; not installed or registry-verified evidence.
export const packageSnapshot=[
  {
    "name": "@saplings/adapters",
    "version": "0.3.4",
    "dependencies": {
      "@saplings/types": "workspace:*",
      "@saplings/sdk": "^0.19.4",
      "@saplings/miner": "^0.1.0"
    }
  },
  {
    "name": "@saplings/ai",
    "version": "0.2.0",
    "dependencies": {}
  },
  {
    "name": "@saplings/catalog",
    "version": "0.18.0",
    "dependencies": {}
  },
  {
    "name": "@saplings/data-grid",
    "version": "0.4.0",
    "dependencies": {}
  },
  {
    "name": "@saplings/harbor",
    "version": "0.18.0",
    "dependencies": {
      "yaml": "^2.8.1"
    }
  },
  {
    "name": "@saplings/infra",
    "version": "0.2.3",
    "dependencies": {
      "@saplings/types": "workspace:*"
    }
  },
  {
    "name": "@saplings/kingsman",
    "version": "0.17.4",
    "dependencies": {}
  },
  {
    "name": "@saplings/middleware",
    "version": "0.18.0",
    "dependencies": {}
  },
  {
    "name": "@saplings/miner",
    "version": "0.1.0",
    "dependencies": {}
  },
  {
    "name": "@saplings/murph-appui",
    "version": "0.18.3",
    "dependencies": {
      "@saplings/uikit": "workspace:*"
    }
  },
  {
    "name": "@saplings/murphi-ui",
    "version": "1.0.0",
    "dependencies": {
      "@emotion/react": "^11.13.3",
      "@emotion/styled": "^11.13.0",
      "@saplings/uikit": "workspace:*"
    }
  },
  {
    "name": "@saplings/observability",
    "version": "0.3.3",
    "dependencies": {
      "@saplings/types": "workspace:*",
      "@opentelemetry/api": "^1.10.0"
    }
  },
  {
    "name": "@saplings/quality-browser-runtime",
    "version": "0.18.0",
    "dependencies": {
      "web-vitals": "^6.2.3"
    }
  },
  {
    "name": "@saplings/quality-contracts",
    "version": "0.17.2",
    "dependencies": {}
  },
  {
    "name": "@saplings/quality-node-diagnostics",
    "version": "0.17.8",
    "dependencies": {
      "@saplings/observability": "workspace:*"
    }
  },
  {
    "name": "@saplings/sdk",
    "version": "0.19.4",
    "dependencies": {
      "@saplings/catalog": "workspace:*",
      "@saplings/harbor": "workspace:*",
      "@saplings/kingsman": "workspace:*",
      "@saplings/middleware": "workspace:*",
      "@saplings/observability": "workspace:*",
      "@saplings/quality-contracts": "workspace:*",
      "@saplings/security": "workspace:*",
      "@saplings/types": "workspace:*",
      "@saplings/uikit": "workspace:*"
    }
  },
  {
    "name": "@saplings/security",
    "version": "0.17.6",
    "dependencies": {
      "@saplings/types": "workspace:*",
      "@saplings/catalog": "workspace:*"
    }
  },
  {
    "name": "@saplings/types",
    "version": "1.0.0",
    "dependencies": {}
  },
  {
    "name": "@saplings/uikit",
    "version": "0.2.0",
    "dependencies": {
      "@saplings/types": "workspace:*",
      "intl-messageformat": "12.2.1",
      "zod": "4.6.7",
      "@saplings/utils": "workspace:*",
      "@saplings/sdk": "workspace:^"
    }
  },
  {
    "name": "@saplings/utils",
    "version": "0.1.0",
    "dependencies": {
      "dijkstrajs": "1.0.2",
      "pngjs": "5.0.0"
    }
  }
] as const;
