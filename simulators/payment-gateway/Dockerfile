FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --filter @parikshahub/payment-gateway... --frozen-lockfile
RUN pnpm --filter @parikshahub/payment-gateway build
EXPOSE 3010
CMD ["node","simulators/payment-gateway/dist/index.js"]
