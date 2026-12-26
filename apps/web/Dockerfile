# Build context: repository root (see docker-compose.yml)
FROM node:22-bookworm-slim AS build
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV HUSKY=0
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared packages/shared
# Needed by the root postinstall (Prisma client generation)
COPY apps/api apps/api
COPY apps/web apps/web
RUN npm ci
RUN npm run build -w @qi/web

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
