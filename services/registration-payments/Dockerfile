FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --filter @parikshahub/registration-payments... --frozen-lockfile
RUN pnpm --filter @parikshahub/registration-payments... build
EXPOSE 3001
CMD ["node","services/registration-payments/dist/index.js"]
