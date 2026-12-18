FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY tsconfig.json tsconfig.server.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
COPY server ./server

RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY --chown=node:node package.json package-lock.json* ./
RUN npm ci --omit=dev

COPY --chown=node:node --from=builder /app/dist ./dist

USER node
EXPOSE 8080
CMD ["node", "dist/server/index.js"]
