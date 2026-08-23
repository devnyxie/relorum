FROM golang:1.26-alpine AS builder
WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .

ENV CGO_ENABLED=0
RUN go build -o /out/server .

FROM alpine:latest AS runner
WORKDIR /app

RUN apk add --no-cache ca-certificates

COPY --from=builder /out/server ./server
COPY --from=builder /app/db ./db

ENV PORT=8090
EXPOSE $PORT

CMD ["./server"]
