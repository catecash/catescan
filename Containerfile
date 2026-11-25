FROM node:24-alpine
WORKDIR /app
COPY server.mjs ./
COPY public/ ./public/
USER 65534:65534
ENV HOST=127.0.0.1
CMD ["node", "server.mjs"]
