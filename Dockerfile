FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /home/node/app
RUN chown node:node /home/node/app
COPY --chown=node:node package*.json ./
COPY --chown=node:node apps/mobile/package.json apps/mobile/
COPY --chown=node:node apps/server/package.json apps/server/
COPY --chown=node:node packages packages
USER node
RUN --mount=type=cache,target=/home/node/.npm,uid=1000,gid=1000 npm ci --workspace remainder-server --include-workspace-root --no-audit
COPY --chown=node:node . .
RUN npm run generate
CMD ["sh","-c","npx prisma migrate deploy && npm start"]
