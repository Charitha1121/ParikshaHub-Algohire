FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --frozen-lockfile --config.node-linker=hoisted
RUN pnpm --filter @parikshahub/shared build && pnpm --filter @parikshahub/payment-gateway build
EXPOSE 3010
CMD ["node","simulators/payment-gateway/dist/index.js"]
