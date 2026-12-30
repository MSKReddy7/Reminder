FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --chown=node:node . .
USER node
RUN npm ci --workspace remainder-server --include-workspace-root && npm run generate
CMD ["sh","-c","npx prisma migrate deploy && npm start"]
