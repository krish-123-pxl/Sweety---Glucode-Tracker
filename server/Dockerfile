FROM node:24-bookworm
WORKDIR /app
COPY package*.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci --include=dev
COPY server/ server/
RUN npm run build --workspace server && chown -R node:node server/src/generated
WORKDIR /app/server
USER node
EXPOSE 3000
CMD ["sh", "-c", "npm run db:deploy && exec node dist/index.js"]
