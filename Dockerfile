# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV POLYHYPER_HOME=/data
RUN addgroup -S polyhyper && adduser -S polyhyper -G polyhyper
COPY package.json package-lock.json* ./
RUN npm install --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
RUN mkdir -p /data && chown -R polyhyper:polyhyper /data /app
USER polyhyper
VOLUME ["/data"]
ENTRYPOINT ["node", "dist/cli.js"]
CMD ["rewards-bot"]
