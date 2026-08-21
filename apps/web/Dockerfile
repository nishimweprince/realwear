FROM node:22.18.0-alpine AS build
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci
COPY apps/web apps/web
ARG VITE_API_URL=/api/v1
ARG VITE_MEDIA_PROVIDER=livekit
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_MEDIA_PROVIDER=$VITE_MEDIA_PROVIDER
RUN npm run build --workspace @consultation/web

FROM nginx:1.29.1-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html
EXPOSE 80
