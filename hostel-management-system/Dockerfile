FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY backend ./backend
COPY frontend/dist ./frontend/dist
ENV NODE_ENV=production PORT=3000 HMS_DB=/data/hms.db
VOLUME /data
EXPOSE 3000
# Set HMS_JWT_SECRET at run time:  docker run -e HMS_JWT_SECRET=... -p 3000:3000 -v hms:/data hms
CMD ["sh", "-c", "node --disable-warning=ExperimentalWarning backend/db/seed.js && node --disable-warning=ExperimentalWarning backend/src/server.js"]
