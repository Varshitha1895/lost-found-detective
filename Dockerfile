FROM node:22-alpine AS base

WORKDIR /app

# Install only production dependencies cleanly
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy application source
COPY src ./src
COPY public ./public

# Run as non-root user for Cloud Run security best practices
USER node

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

CMD ["node", "src/server.js"]
