# =============================================================================
#  Image "web" : compile les DEUX frontends (Vite) puis les sert via nginx.
#  Contexte de build = racine du dépôt (accès à front-end/ et dashboard/).
# =============================================================================

# ---- Étape 1 : build des frontends -----------------------------------------
FROM node:20-slim AS build
WORKDIR /src

# Vite fige VITE_API_URL au moment du build. On utilise un chemin RELATIF :
# nginx relaie /api/ vers le load balancer (lb:8080). Le meme bundle fonctionne
# donc depuis n'importe quelle machine (http://localhost, http://192.168.x.x...)
# sans recompilation ni dependance a une adresse IP particuliere.
ARG VITE_API_URL=/api/v1

COPY front-end/package.json front-end/package-lock.json front-end/
RUN cd front-end && npm ci

COPY dashboard/package.json dashboard/package-lock.json dashboard/
RUN cd dashboard && npm ci

COPY front-end front-end
COPY dashboard dashboard

RUN cd front-end && VITE_API_URL="$VITE_API_URL" npm run build \
 && cd ../dashboard && VITE_API_URL="$VITE_API_URL" npm run build

# ---- Étape 2 : nginx + fichiers statiques ----------------------------------
# Variante Debian (pas -alpine) : la variante alpine est inexploitable sur ce
# moteur Docker ("exec format error", couche corrompue).
FROM nginx:1.27

COPY docker/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/front-end/dist  /usr/share/nginx/html/shop
COPY --from=build /src/dashboard/dist  /usr/share/nginx/html/admin

EXPOSE 80 8081
