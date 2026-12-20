FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --frozen-lockfile --config.node-linker=hoisted
RUN pnpm --filter @parikshahub/scanning-scoring... build
EXPOSE 3003
CMD ["sh","-c","node deploy/migrate.mjs services/scanning-scoring/migrations && node services/scanning-scoring/dist/index.js"]
