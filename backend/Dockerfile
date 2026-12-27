ARG NODE_VERSION=22.14.0
FROM node:${NODE_VERSION}-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
USER node
EXPOSE 4000
CMD ["node", "server.js"]
