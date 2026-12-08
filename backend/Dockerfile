FROM alpine:3.22

ARG PB_VERSION=0.40.6
# Impostato da BuildKit (amd64, arm64, ...).
ARG TARGETARCH

RUN apk add --no-cache ca-certificates unzip wget \
    && wget -q "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" -O /tmp/pb.zip \
    && unzip /tmp/pb.zip pocketbase -d /pb \
    && rm /tmp/pb.zip \
    && apk del unzip wget

COPY pb_migrations /pb/pb_migrations
COPY entrypoint.sh /pb/entrypoint.sh
RUN chmod +x /pb/entrypoint.sh

WORKDIR /pb
EXPOSE 8090
VOLUME /pb/pb_data

ENTRYPOINT ["/pb/entrypoint.sh"]
