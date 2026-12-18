FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --filter @parikshahub/admitcard-worker... --frozen-lockfile
RUN pnpm --filter @parikshahub/admitcard-worker... build
CMD ["node","workers/admitcard-worker/dist/index.js"]
