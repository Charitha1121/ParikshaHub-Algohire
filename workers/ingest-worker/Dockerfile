FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --filter @parikshahub/ingest-worker... --frozen-lockfile
RUN pnpm --filter @parikshahub/ingest-worker... build
CMD ["node","workers/ingest-worker/dist/index.js"]
