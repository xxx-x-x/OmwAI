package appgateway

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"strings"

	"video-canvas/internal/provider"
	"video-canvas/internal/provider/modelcfg"
)

type image struct {
	mime string
	data []byte
}

func (e *executor) readImage(ctx context.Context, user, id uint64, remaining int64) (image, error) {
	if e.assets == nil {
		return image{}, invalid("未配置素材读取服务")
	}
	f, err := e.assets.Open(ctx, user, id)
	if errors.Is(err, provider.ErrAssetNotFound) {
		return image{}, invalid("参考图片不存在")
	}
	if err != nil || f == nil || f.Body == nil {
		return image{}, interrupted(false)
	}
	defer f.Body.Close()
	if f.Asset == nil || f.Asset.Kind != "image" {
		return image{}, invalid("参考素材不是图片")
	}
	typ, _, _ := mime.ParseMediaType(f.Asset.MimeType)
	b, err := io.ReadAll(io.LimitReader(f.Body, remaining+1))
	if err != nil {
		return image{}, interrupted(false)
	}
	if len(b) == 0 || int64(len(b)) > remaining {
		return image{}, invalid("参考图片为空或超出大小限制")
	}
	if typ == "" {
		typ = http.DetectContentType(b)
	}
	switch typ {
	case "image/jpeg", "image/png", "image/webp", "image/gif":
		return image{typ, b}, nil
	}
	return image{}, invalid("参考图片格式不支持")
}

func (e *executor) references(ctx context.Context, kind string, in provider.SubmitInput) ([]image, error) {
	refs := modelcfg.MediaRefs(in.Input)
	if kind == "video" && len(refs) > 1 || kind == "audio" && len(refs) > 0 {
		return nil, invalid("参考图片数量不支持")
	}
	remaining := int64(20 << 20)
	images := make([]image, 0, len(refs))
	for _, ref := range refs {
		if ref.Kind != "image" {
			return nil, invalid("网关仅支持图片参考素材")
		}
		img, err := e.readImage(ctx, in.Task.UserID, ref.ID, remaining)
		if err != nil {
			return nil, err
		}
		remaining -= int64(len(img.data))
		images = append(images, img)
	}
	return images, nil
}

func (i image) dataURL() string {
	return "data:" + i.mime + ";base64," + base64.StdEncoding.EncodeToString(i.data)
}

// 仅复制协议允许的字段，避免输入覆盖模型、身份或鉴权参数。
func copyParams(dst, src map[string]any, keys ...string) {
	for _, k := range keys {
		if v := src[k]; v != nil {
			dst[k] = v
		}
	}
}

func (e *executor) request(ctx context.Context, m provider.ModelSnapshot, in provider.SubmitInput) (*http.Request, error) {
	input := in.Input
	prompt, _ := input["prompt"].(string)
	images, err := e.references(ctx, m.Kind, in)
	if err != nil {
		return nil, err
	}
	body := map[string]any{"model": m.UpstreamModel}
	var path string
	switch m.Kind {
	case "text":
		path = "/v1/chat/completions"
		system := m.Capabilities.System
		if system == "" {
			system, _ = input["system"].(string)
		}
		body["messages"] = messages(system, prompt, images)
		copyParams(body, input, "temperature", "top_p", "seed", "frequency_penalty", "presence_penalty", "reasoning_effort")
		if v := input["max_tokens"]; v != nil {
			body["max_completion_tokens"] = v
		}
	case "image":
		path = "/v1/images/generations"
		body["prompt"] = prompt
		copyParams(body, input, "size", "quality", "style", "n", "resolution", "aspect_ratio", "response_format", "output_format", "background", "seed", "watermark")
		if body["n"] == nil && input["count"] != nil {
			body["n"] = input["count"]
		}
		if len(images) > 0 {
			body["image"] = imageParam(images)
		}
	case "audio":
		path = "/v1/audio/speech"
		body["input"] = prompt
		body["voice"] = "alloy"
		copyParams(body, input, "voice", "speed", "response_format", "instructions")
		if input["response_format"] == nil && input["format"] != nil {
			body["response_format"] = input["format"]
		}
	case "video":
		path = "/v1/videos"
		body["prompt"] = prompt
		copyParams(body, input, "size", "resolution", "aspect_ratio", "seed", "watermark", "generate_audio", "negative_prompt")
		if v := input["duration"]; v != nil {
			body["seconds"] = fmt.Sprint(v)
		} else if v := input["seconds"]; v != nil {
			body["seconds"] = fmt.Sprint(v)
		}
		if len(images) > 0 {
			return multipartVideo(ctx, body, images[0])
		}
	default:
		return nil, invalid("网关不支持此模型类型")
	}
	data, err := json.Marshal(body)
	if err != nil {
		return nil, invalid("网关请求参数无效")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, path, bytes.NewReader(data))
	if err != nil {
		return nil, invalid("无法构造网关请求")
	}
	req.Header.Set("Content-Type", "application/json")
	return req, nil
}

func imageParam(images []image) any {
	if len(images) == 1 {
		return images[0].dataURL()
	}
	urls := make([]string, len(images))
	for i, img := range images {
		urls[i] = img.dataURL()
	}
	return urls
}

func messages(system, prompt string, images []image) []map[string]any {
	var msgs []map[string]any
	if system != "" {
		msgs = append(msgs, map[string]any{"role": "system", "content": system})
	}
	var content any = prompt
	if len(images) > 0 {
		parts := []map[string]any{{"type": "text", "text": prompt}}
		for _, img := range images {
			parts = append(parts, map[string]any{"type": "image_url", "image_url": map[string]string{"url": img.dataURL()}})
		}
		content = parts
	}
	return append(msgs, map[string]any{"role": "user", "content": content})
}

func multipartVideo(ctx context.Context, fields map[string]any, img image) (*http.Request, error) {
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	for k, v := range fields {
		if err := w.WriteField(k, fmt.Sprint(v)); err != nil {
			return nil, invalid("视频参数无效")
		}
	}
	h := textproto.MIMEHeader{}
	h.Set("Content-Type", img.mime)
	h.Set("Content-Disposition", `form-data; name="input_reference"; filename="reference.`+strings.TrimPrefix(img.mime, "image/")+`"`)
	part, err := w.CreatePart(h)
	if err != nil {
		return nil, invalid("视频参考图片无效")
	}
	if _, err = part.Write(img.data); err != nil || w.Close() != nil {
		return nil, invalid("写入视频参考图片失败")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "/v1/videos", &buf)
	if err != nil {
		return nil, invalid("无法构造视频请求")
	}
	req.Header.Set("Content-Type", w.FormDataContentType())
	return req, nil
}
