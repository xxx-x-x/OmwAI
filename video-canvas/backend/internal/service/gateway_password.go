package service

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"

	"video-canvas/internal/pkg/errcode"
)

// 每次登录读取当前公钥，遵守 New API 的加密开关和密钥轮换，不在加密失败时降级。
func (g *GatewayAuth) passwordFields(ctx context.Context, password string) (map[string]string, error) {
	var info struct {
		Enabled   *bool  `json:"enabled"`
		ID        string `json:"kid"`
		PublicKey string `json:"public_key"`
	}
	if err := g.request(ctx, "user/login/encryption-key", "", nil, &info); err != nil {
		return nil, err
	}
	if info.Enabled == nil {
		return nil, errcode.ErrInternal
	}
	if !*info.Enabled {
		return map[string]string{"password": password}, nil
	}
	block, _ := pem.Decode([]byte(info.PublicKey))
	if block == nil || info.ID == "" {
		return nil, errcode.ErrInternal
	}
	parsed, err := x509.ParsePKIXPublicKey(block.Bytes)
	publicKey, ok := parsed.(*rsa.PublicKey)
	if err != nil || !ok || publicKey.N.BitLen() < 2048 {
		return nil, errcode.ErrInternal
	}
	var key [32]byte
	rand.Read(key[:])
	wrapped, err := rsa.EncryptOAEP(sha256.New(), rand.Reader, publicKey, key[:], []byte("password-v2"))
	if err != nil {
		return nil, errcode.ErrInternal
	}
	aesBlock, err := aes.NewCipher(key[:])
	if err != nil {
		return nil, errcode.ErrInternal
	}
	gcm, err := cipher.NewGCMWithRandomNonce(aesBlock)
	if err != nil {
		return nil, errcode.ErrInternal
	}
	sealed := gcm.Seal(nil, nil, []byte(password), []byte("password-v2:"+info.ID))
	encode := base64.StdEncoding.EncodeToString
	return map[string]string{"encryption_key_id": info.ID, "password_encrypted": "v2." + encode(wrapped) + "." + encode(sealed[:12]) + "." + encode(sealed[12:])}, nil
}
