FROM node:24-bookworm AS build
WORKDIR /app
COPY package*.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci --include=dev
COPY client/ client/
ARG VITE_APP_TIMEZONE=Asia/Kolkata
RUN VITE_APP_TIMEZONE="$VITE_APP_TIMEZONE" npm run build --workspace client

FROM nginx:stable-alpine
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/client/dist/ /usr/share/nginx/html/
EXPOSE 80
