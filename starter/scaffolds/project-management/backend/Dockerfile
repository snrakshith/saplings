# Build with context backend/ after reviewing and generating package-lock.json.
FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY authorization.mjs browser-session.mjs billing-runtime.mjs durable-runtime.mjs inbox.mjs notification-delivery.mjs project-api.mjs projects.mjs production.mjs retention.mjs telemetry.mjs ./
ENV NODE_ENV=production
USER 1000:1000
EXPOSE 3000 3001
CMD ["node", "production.mjs", "api"]
