package config

import (
	"os"
	"strings"
)

// GatewayBilling 仅在网关地址和服务密钥均已配置时关闭本地模型计费。
func GatewayBilling() bool {
	return strings.TrimSpace(os.Getenv("OMWAI_GATEWAY_URL")) != "" && len(os.Getenv("OMWAI_SERVICE_SECRET")) >= 32
}
