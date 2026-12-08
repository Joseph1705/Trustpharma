# TrustPharma — image de production (API + interface servie par l'API)
FROM node:22-alpine AS build
WORKDIR /app
COPY server/package.json server/package-lock.json server/.npmrc server/
COPY web/package.json web/package-lock.json web/.npmrc web/
COPY boutique/package.json boutique/package-lock.json boutique/.npmrc boutique/
RUN npm --prefix server ci && npm --prefix web ci && npm --prefix boutique ci
COPY server server
COPY web web
COPY boutique boutique
RUN npm --prefix web run build && npm --prefix boutique run build && npm --prefix server run build && npm --prefix server prune --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=build /app/server/package.json server/package.json
COPY --from=build /app/server/node_modules server/node_modules
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/web/dist web/dist
COPY --from=build /app/boutique/dist boutique/dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:4000/api/sante || exit 1
CMD ["node", "server/dist/index.js"]
