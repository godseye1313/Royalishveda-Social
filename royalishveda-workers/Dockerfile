FROM node:20-alpine

# ffmpeg required for media compression (Instagram/TikTok size limits)
RUN apk add --no-cache ffmpeg

WORKDIR /app

# Install dependencies first (Docker layer cache)
COPY package.json ./
RUN npm install --omit=dev

# Copy source
COPY . .

# Cloud Run injects PORT env var
EXPOSE 8080

CMD ["node", "server.js"]
