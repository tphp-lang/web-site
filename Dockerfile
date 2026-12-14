# TinyPHP 官网：交叉编译静态产物 + 运行时资源
# 交叉编译：tphp build main.tp -os linux -o main.bin
# 构建运行：docker build -t tinyphp-site . && docker run --rm -p 8080:8080 tinyphp-site

FROM alpine:3.20

WORKDIR /app

COPY main.bin ./
COPY view ./view/
COPY assets ./assets/
COPY doc ./doc/

RUN chmod +x /app/main.bin

EXPOSE 8080

CMD ["./main.bin"]
