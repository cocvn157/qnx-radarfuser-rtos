# QnxRadarFuser — QNX SDP 8.0 Target Build (aarch64le & x86_64)
# Requires sourced QNX SDP 8.0 environment: source ~/qnx800/qnxsdp-env.sh

CC       ?= qcc
VARIANT  ?= gcc_ntoaarch64le
CFLAGS   := -V$(VARIANT) -O2 -Wall -Wextra -std=c11
LDFLAGS  := -V$(VARIANT) -lm -pthread

TARGET   := radarfuser_qnx
SRCS     := radarfuser_qnx.c
USEMSG   := radarfuser.use

.PHONY: all aarch64 x86_64 clean

all: $(TARGET)

$(TARGET): $(SRCS) $(USEMSG)
	$(CC) $(CFLAGS) $(SRCS) -o $(TARGET) $(LDFLAGS)
	-usemsg $(TARGET) $(USEMSG)

aarch64:
	$(MAKE) VARIANT=gcc_ntoaarch64le

x86_64:
	$(MAKE) VARIANT=gcc_ntox86_64

clean:
	rm -f $(TARGET) *.o
