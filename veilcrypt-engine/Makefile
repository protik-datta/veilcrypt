CC = cc
CPPFLAGS += -Iinclude -D_FORTIFY_SOURCE=2
CFLAGS ?= -O2 -g
CFLAGS += -Wall -Wextra -fstack-protector-strong -fPIE
LDLIBS += -lssl -lcrypto
ifeq ($(shell uname -s),Linux)
LDFLAGS += -pie -Wl,-z,relro,-z,now
endif

TARGET = build/veilcrypt
SRCS = src/main.c src/file_io.c src/keyderive.c src/crypto.c src/format.c
OBJS = $(SRCS:src/%.c=build/%.o)

all: $(TARGET)

$(TARGET): $(OBJS)
	$(CC) $(CFLAGS) $(LDFLAGS) -o $@ $(OBJS) $(LDLIBS)

build/%.o: src/%.c $(wildcard include/*.h)
	@mkdir -p build
	$(CC) $(CPPFLAGS) $(CFLAGS) -c $< -o $@

test: $(TARGET)
	bash tests/run_tests.sh

sanitize:
	$(MAKE) clean
	$(MAKE) CPPFLAGS='-Iinclude' CFLAGS='-O1 -g -Wall -Wextra -fstack-protector-strong -fPIE -fsanitize=address,undefined -fno-omit-frame-pointer' LDFLAGS='-fsanitize=address,undefined' test

clean:
	rm -rf build

.PHONY: all clean test sanitize
