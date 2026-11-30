# ===========================================================================
# AVA Demo Web Simulator — Single-command Docker build
# Clones the AVA-Demo frontend from GitHub and serves it via Nginx.
# ===========================================================================

# Stage 1: Clone the demo repo and build the React app
FROM node:22-alpine AS builder

RUN apk add --no-cache git

WORKDIR /app

# Clone the demo repository (Frontend only, shallow)
RUN git clone --depth 1 https://github.com/DILIP-KANNAN/AVA-Demo.git /repo

WORKDIR /repo/Frontend

# Install dependencies and build
RUN npm ci --prefer-offline --no-audit
RUN npm run build

# Stage 2: Serve the production build with Nginx
FROM nginx:1.27-alpine AS runner

RUN rm -rf /usr/share/nginx/html/*

# Copy the Nginx config from the demo repo
COPY --from=builder /repo/Frontend/nginx.conf /etc/nginx/conf.d/default.conf

# Copy built static files
COPY --from=builder /repo/Frontend/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://localhost/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
