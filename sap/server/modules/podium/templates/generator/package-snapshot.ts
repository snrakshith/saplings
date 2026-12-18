// Source package manifests after consolidation; not installed or registry-verified evidence.
export const packageSnapshot = [
  {
    "name": "@saplings/adapters",
    "version": "0.3.4",
    "dependencies": {
      "@saplings/types": "workspace:*",
      "@saplings/sdk": "^0.19.4",
      "@aws-sdk/client-s3": "^3.0.0",
      "@aws-sdk/client-sesv2": "^3.0.0",
      "@aws-sdk/client-sns": "^3.0.0",
      "@aws-sdk/s3-request-presigner": "^3.0.0",
      "drizzle-orm": "^0.45.2",
      "pg": "^8.0.0"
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
    "dependencies": {
      "react": "^18.2.0 || ^19.0.0"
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
    "name": "@saplings/middleware",
    "version": "0.18.0",
    "dependencies": {
      "compression": "^1.8.0",
      "multer": "^2.0.2"
    }
  },
  {
    "name": "@saplings/murph-appui",
    "version": "0.18.3",
    "dependencies": {
      "@saplings/uikit": "workspace:*",
      "react": "^19.3.0",
      "react-native": ">=0.88.0 <0.90.0"
    }
  },
  {
    "name": "@saplings/murphi-ui",
    "version": "1.0.0",
    "dependencies": {
      "@emotion/react": "^11.13.3",
      "@emotion/styled": "^11.13.0",
      "@saplings/uikit": "workspace:*",
      "react": "^18.3.0 || ^19.0.0",
      "react-dom": "^18.3.0 || ^19.0.0"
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
    "name": "@saplings/quality",
    "version": "0.1.0",
    "dependencies": {
      "@axe-core/playwright": "^4.14.1",
      "@saplings/observability": "workspace:*",
      "autocannon": "^8.0.0",
      "jiti": "^2.6.0",
      "pixelmatch": "^8.0.0",
      "playwright": "1.65.1",
      "pngjs": "^7.0.0",
      "vitest": "5.0.0",
      "web-vitals": "^6.2.3",
      "react": ">=18"
    }
  },
  {
    "name": "@saplings/sdk",
    "version": "0.19.4",
    "dependencies": {
      "@saplings/catalog": "workspace:*",
      "@saplings/middleware": "workspace:*",
      "@saplings/observability": "workspace:*",
      "@saplings/security": "workspace:*",
      "@saplings/types": "workspace:*",
      "@saplings/uikit": "workspace:*",
      "yaml": "^2.8.1",
      "@saplings/quality": "workspace:*",
      "ws": "^8.23.1",
      "socket.io": "^4.0.0"
    }
  },
  {
    "name": "@saplings/security",
    "version": "0.17.6",
    "dependencies": {
      "@saplings/types": "workspace:*",
      "@saplings/catalog": "workspace:*",
      "jws": "4.0.1",
      "lodash.includes": "4.3.0",
      "lodash.isboolean": "3.0.3",
      "lodash.isinteger": "4.0.4",
      "lodash.isnumber": "3.0.3",
      "lodash.isplainobject": "4.0.6",
      "lodash.isstring": "4.0.1",
      "lodash.once": "4.1.1",
      "ms": "2.1.3",
      "object-assign": "4.1.1",
      "semver": "7.8.6",
      "vary": "1.1.2"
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
      "react": "^18.2.0 || ^19.0.0",
      "@saplings/sdk": "workspace:^",
      "graphql": "^16.11.0",
      "sharp": "^0.35.6"
    }
  },
  {
    "name": "@saplings/utils",
    "version": "0.19.3",
    "dependencies": {
      "dijkstrajs": "1.0.2",
      "pngjs": "5.0.0",
      "depd": "~2.0.0",
      "inherits": "~2.0.4",
      "setprototypeof": "~1.2.0",
      "statuses": "~2.0.2",
      "toidentifier": "~1.0.1"
    }
  }
] as const;
