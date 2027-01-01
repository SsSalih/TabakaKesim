FROM mcr.microsoft.com/dotnet/aspnet:9.0-alpine
RUN apk add --no-cache tzdata
WORKDIR /uygulama
COPY yayin/ ./
ENTRYPOINT ["dotnet", "TabakaKesim.dll"]
