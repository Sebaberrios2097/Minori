FROM node:24-bookworm-slim AS frontend-build
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_ANDROID_RELEASE_REPOSITORY
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api-build
WORKDIR /src
COPY api/Minori.Api/Minori.Api.csproj api/Minori.Api/packages.lock.json ./api/Minori.Api/
RUN dotnet restore api/Minori.Api/Minori.Api.csproj --locked-mode
COPY api/Minori.Api/ ./api/Minori.Api/
RUN dotnet publish api/Minori.Api/Minori.Api.csproj -c Release --no-restore -o /out

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS app
WORKDIR /app
COPY --from=api-build /out/ ./
COPY --from=frontend-build /src/frontend/dist/ ./wwwroot/
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
USER $APP_UID
CMD ["dotnet","/app/Minori.Api.dll","--migrate-and-run"]
