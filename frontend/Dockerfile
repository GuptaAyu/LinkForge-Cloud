# Stage 1: Build React application
FROM node:22-alpine AS builder

WORKDIR /app

# Apply available OS security updates
RUN apk upgrade --no-cache

COPY package.json package-lock.json ./

RUN npm ci

COPY . .

ARG VITE_API_BASE_URL=/api-proxy
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}

RUN npm run build


# Stage 2: Serve application using Nginx
FROM nginx:stable-alpine

# Apply available runtime security updates
RUN apk upgrade --no-cache

COPY --from=builder /app/dist /usr/share/nginx/html

COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]