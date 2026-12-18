FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --filter @parikshahub/scanning-scoring... --frozen-lockfile
RUN pnpm --filter @parikshahub/scanning-scoring... build
EXPOSE 3003
CMD ["node","services/scanning-scoring/dist/index.js"]
