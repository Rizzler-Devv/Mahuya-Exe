FROM node:22-bookworm

ENV NODE_ENV=production
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ pkg-config \
    libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev \
    && rm -rf /var/lib/apt/lists/*

COPY package.json ./
COPY vendor/facebook-api-mcp ./vendor/facebook-api-mcp
RUN npm install --omit=dev

COPY . .

EXPOSE 3000
CMD ["npm", "start"]
