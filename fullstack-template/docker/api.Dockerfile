FROM node:22-alpine AS builder
WORKDIR /workspace
COPY package.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN npm install --no-audit --no-fund
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN npm run build -w @sapling/contracts && npm run build -w @sapling/api
RUN npm prune --omit=dev --no-audit --no-fund
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /workspace
COPY --from=builder --chown=node:node /workspace/node_modules node_modules
COPY --from=builder --chown=node:node /workspace/apps/api/dist apps/api/dist
COPY --from=builder --chown=node:node /workspace/apps/api/package.json apps/api/package.json
COPY --from=builder --chown=node:node /workspace/packages/contracts/dist packages/contracts/dist
COPY --from=builder --chown=node:node /workspace/packages/contracts/package.json packages/contracts/package.json
COPY --chown=node:node package.json package.json
USER node
EXPOSE 4000
CMD ["node","apps/api/dist/app/server.js"]
