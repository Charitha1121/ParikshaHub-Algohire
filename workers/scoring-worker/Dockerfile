FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --filter @parikshahub/scoring-worker... --frozen-lockfile
RUN pnpm --filter @parikshahub/scoring-worker... build
CMD ["node","workers/scoring-worker/dist/index.js"]
