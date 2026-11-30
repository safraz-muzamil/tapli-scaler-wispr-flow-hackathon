FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --include=dev
COPY . .
ARG VITE_API_URL
ARG VITE_VOICE_URL
ENV VITE_API_URL=$VITE_API_URL VITE_VOICE_URL=$VITE_VOICE_URL
RUN npm run build

FROM nginx:alpine
ENV PORT=8080 TAPLI_API_UPSTREAM=http://api:8080
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
