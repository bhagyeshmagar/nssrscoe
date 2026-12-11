# Stage 1: Build Frontend + Backend via npm workspaces
FROM node:20-alpine AS builder
WORKDIR /app

COPY package*.json ./
COPY client/package*.json ./client/
COPY server/package*.json ./server/
RUN npm install

COPY client/ ./client/
COPY server/ ./server/
RUN npm run build --workspace=client && npm run build --workspace=server

# Stage 2: Production Image
FROM node:20-alpine
WORKDIR /app

COPY package*.json ./
COPY client/package*.json ./client/
COPY server/package*.json ./server/
RUN npm install --omit=dev

COPY --from=builder /app/client/dist ./client/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/server/src ./server/src
COPY --from=builder /app/server/drizzle ./server/drizzle
COPY --from=builder /app/server/drizzle.config.ts ./server/drizzle.config.ts

RUN mkdir -p /app/server/uploads && chown -R node:node /app/server/uploads

EXPOSE 3000

ENV NODE_ENV=production
ENV PORT=3000

USER node

CMD ["npm", "run", "start:prod", "--workspace=server"]
