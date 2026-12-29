# syntax=docker/dockerfile:1

# The app, built and run the same way on every computer. The Node version is exact and packages come from the lock
# file. The Worker runs in workerd, the runtime Cloudflare itself uses, with the database in a volume at /data.

FROM node:26.14.0-trixie-slim AS packages
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# docker compose run --rm test
FROM packages AS source
COPY . .
CMD ["npm", "run", "check"]

FROM source AS build
RUN npm run build

FROM node:26.14.0-trixie-slim AS app
WORKDIR /app
# Nothing in the container needs the internet once it is built: no usage reports, no location lookup.
ENV WRANGLER_SEND_METRICS=false CLOUDFLARE_CF_FETCH_ENABLED=false WRANGLER_WRITE_LOGS=false
# workerd refuses to start without a list of certificate authorities, and the slim image has none.
RUN apt-get update && apt-get install --yes --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
  && mkdir /data && chown node:node /data
COPY --from=packages /app/node_modules node_modules
COPY --from=build --chown=node:node /app/dist dist
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --start-period=60s --start-interval=1s --timeout=5s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8787/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node_modules/.bin/wrangler", "dev", "--config", "dist/worker/wrangler.json", "--ip", "0.0.0.0", "--port", "8787", "--persist-to", "/data"]
