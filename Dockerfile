# ---- Stage 1: Build Frontend & Backend ----
FROM node:24-slim AS builder

ARG NPM_REGISTRY=https://registry.npmmirror.com
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --registry=${NPM_REGISTRY}

COPY . .
RUN npm run build

# ---- Stage 2: Production Runtime ----
FROM node:24-slim AS runner

ARG NPM_REGISTRY=https://registry.npmmirror.com
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
ENV DATA_DIR=/app/data

COPY package.json package-lock.json* ./
RUN npm install --omit=dev --registry=${NPM_REGISTRY} && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server

RUN mkdir -p /app/data/uploads /app/data/generated /app/data/masks

EXPOSE 3001

CMD ["node", "dist-server/index.js"]
