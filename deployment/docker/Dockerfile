FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY device-integration/package.json device-integration/package.json
RUN npm ci

FROM dependencies AS build
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV DATABASE_URL=mysql://build:build@127.0.0.1:3306/build
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN npm run build

FROM build AS migration
CMD ["npm", "run", "db:deploy", "--workspace", "backend"]

FROM build AS production-dependencies
RUN npm prune --omit=dev

FROM node:22-bookworm-slim AS production-base
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY device-integration/package.json device-integration/package.json
COPY --from=build /app/device-integration/dist device-integration/dist

FROM production-base AS backend-runtime
ENV PORT=4000
COPY --from=build /app/backend/dist backend/dist
EXPOSE 4000
CMD ["node", "backend/dist/server.js"]

FROM production-base AS frontend-runtime
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --from=build /app/frontend/.next frontend/.next
COPY --from=build /app/frontend/public frontend/public
COPY --from=build /app/frontend/next.config.ts frontend/next.config.ts
EXPOSE 3000
CMD ["npm", "run", "start", "--workspace", "frontend"]
