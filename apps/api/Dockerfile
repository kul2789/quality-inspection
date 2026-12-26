# Build context: repository root (see docker-compose.yml)
FROM node:22-bookworm-slim AS build
# Prisma's engines need OpenSSL
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV HUSKY=0
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY apps/web/package.json apps/web/
# postinstall builds packages/shared and generates the Prisma client
RUN npm ci
RUN npm run build -w @qi/api

FROM node:22-bookworm-slim
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
# node_modules includes the Prisma CLI, which runs the migrations on start.
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/packages/shared/package.json packages/shared/
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/package.json /app/apps/api/prisma.config.ts apps/api/
COPY --from=build /app/apps/api/prisma apps/api/prisma
COPY --from=build /app/apps/api/dist apps/api/dist
# Photos for the demo inspections added to an empty database on first start
COPY samples samples
WORKDIR /app/apps/api
EXPOSE 3000
# Migrate + seed (both idempotent), then start.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/db/seed.js && node dist/server.js"]
