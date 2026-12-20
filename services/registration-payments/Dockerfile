FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --frozen-lockfile --config.node-linker=hoisted
RUN pnpm --filter @parikshahub/registration-payments... build
EXPOSE 3001
CMD ["sh","-c","node deploy/migrate.mjs services/registration-payments/migrations && node services/registration-payments/dist/index.js"]
