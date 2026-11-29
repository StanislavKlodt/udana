FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm run build:worker && node scripts/build-csv-worker.mjs \
    && mkdir -p /run/work-automation /run/work-csv \
    && chown -R node:node /app/.next /run/work-automation /run/work-csv
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["npm", "run", "start", "--", "--hostname", "0.0.0.0"]
