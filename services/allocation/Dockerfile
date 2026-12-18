FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --filter @parikshahub/allocation... --frozen-lockfile
RUN pnpm --filter @parikshahub/allocation... build
EXPOSE 3002
CMD ["node","services/allocation/dist/index.js"]
