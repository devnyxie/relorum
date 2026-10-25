dev:
	colima start && docker-compose up -d && air
start:
	colima start && docker-compose up -d
stop:
	docker-compose down
clean:
	docker-compose down -v
reseed-demo:
	go run . reseed-demo
migrate:
	go run . migrate
