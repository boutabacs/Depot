# Backend Node (Express) - utilisé par les instances app-1 et app-2
FROM node:20-slim

WORKDIR /app

# Dépendances d'abord (mise en cache des couches)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Code applicatif
COPY . .

ENV NODE_ENV=production
EXPOSE 5000

CMD ["node", "server.js"]
