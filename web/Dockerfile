FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY . .
RUN pnpm install --filter @parikshahub/web... --frozen-lockfile
EXPOSE 5173
CMD ["pnpm","--filter","@parikshahub/web","dev"]
