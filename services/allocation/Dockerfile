FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --frozen-lockfile --config.node-linker=hoisted
RUN pnpm --filter @parikshahub/allocation... build
EXPOSE 3002
CMD ["sh","-c","node deploy/migrate.mjs services/allocation/migrations && node services/allocation/dist/index.js"]
