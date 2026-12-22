package appgateway

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"mime"
	"net/http"
	"strings"

	"video-canvas/internal/provider"
	"video-canvas/internal/provider/modelcfg"
)

func textOutputs(resp *http.Response) ([]provider.Output, error) {
	var body struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
			Reason string `json:"finish_reason"`
		} `json:"choices"`
		Usage *struct {
			Prompt     int `json:"prompt_tokens"`
			Completion int `json:"completion_tokens"`
		} `json:"usage"`
		Error json.RawMessage `json:"error"`
	}
	if err := decode(resp, &body, 5<<20, true); err != nil {
		return nil, err
	}
	if len(body.Choices) == 0 {
		return nil, statusError(0, body.Error)
	}
	c := body.Choices[0]
	if c.Reason == "content_filter" {
		return nil, &provider.Error{Class: provider.ClassModeration, Message: "内容未通过审核"}
	}
	if strings.TrimSpace(c.Message.Content) == "" {
		return nil, invalid("网关未返回文本")
	}
	out := provider.Output{Type: provider.OutputText, MediaType: "text", Text: c.Message.Content}
	if u := body.Usage; u != nil && u.Prompt >= 0 && u.Completion >= 0 {
		out.Usage = &modelcfg.Usage{InputTokens: u.Prompt, OutputTokens: u.Completion}
	}
	return []provider.Output{out}, nil
}

func (e *executor) save(ctx context.Context, in provider.SaveGeneratedInput) (provider.Output, error) {
	if e.saver == nil {
		return provider.Output{}, invalid("未配置产物存储服务")
	}
	a, url, err := e.saver.SaveGenerated(ctx, in)
	if err != nil || a == nil || a.ID == 0 {
		if in.Kind == "image" {
			return provider.Output{}, invalid("保存生成图片失败")
		}
		return provider.Output{}, interrupted(in.Kind == "audio")
	}
	return provider.Output{Type: provider.OutputAsset, MediaType: in.Kind, AssetID: a.ID, AssetURL: url, Mime: a.MimeType, Width: a.Width, Height: a.Height, DurationMs: a.DurationMs}, nil
}

func (e *executor) binary(ctx context.Context, t provider.TaskRef, kind string, resp *http.Response) ([]provider.Output, error) {
	typ, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	if typ == "application/json" {
		var body struct {
			Error json.RawMessage `json:"error"`
		}
		if err := decode(resp, &body, 64<<10, kind == "audio"); err != nil {
			return nil, err
		}
		return nil, statusError(0, body.Error)
	}
	if typ == "" || typ == "application/octet-stream" {
		if kind == "video" {
			typ = "video/mp4"
		} else {
			typ = "audio/mpeg"
		}
	}
	if !strings.HasPrefix(typ, kind+"/") {
		return nil, invalid("网关产物类型错误")
	}
	out, err := e.save(ctx, provider.SaveGeneratedInput{UserID: t.UserID, TaskID: t.ID, Kind: kind, MimeType: typ, Body: resp.Body})
	if err != nil {
		return nil, err
	}
	return []provider.Output{out}, nil
}

type imageResult struct {
	URL    string `json:"url"`
	Base64 string `json:"b64_json"`
}

func (e *executor) imageOutputs(ctx context.Context, t provider.TaskRef, resp *http.Response) ([]provider.Output, error) {
	var body struct {
		Data  []imageResult   `json:"data"`
		Error json.RawMessage `json:"error"`
	}
	if err := decode(resp, &body, 64<<20, true); err != nil {
		return nil, err
	}
	if len(body.Data) == 0 {
		return nil, statusError(0, body.Error)
	}
	// 和宿主图片协议一致，整批校验通过后再入库，避免坏响应留下部分素材。
	outputs := make([]provider.Output, len(body.Data))
	inline := make(map[int]image)
	for i, item := range body.Data {
		if allowedURL(item.URL) {
			outputs[i] = provider.Output{Type: provider.OutputURL, MediaType: "image", URL: item.URL}
			continue
		}
		if len(inline) >= 10 {
			return nil, invalid("内联图片过多")
		}
		img, err := decodeImage(item)
		if err != nil {
			return nil, err
		}
		inline[i] = img
	}
	for i := range outputs {
		img, ok := inline[i]
		if !ok {
			continue
		}
		out, err := e.save(ctx, provider.SaveGeneratedInput{UserID: t.UserID, TaskID: t.ID, Kind: "image", MimeType: img.mime, Body: bytes.NewReader(img.data)})
		if err != nil {
			return nil, err
		}
		outputs[i] = out
	}
	return outputs, nil
}

func decodeImage(item imageResult) (image, error) {
	data := item.Base64
	if data == "" {
		if !strings.HasPrefix(item.URL, "data:") {
			return image{}, blocked()
		}
		data = item.URL
	}
	if strings.HasPrefix(data, "data:") {
		header, content, ok := strings.Cut(data, ",")
		if !ok || !strings.HasPrefix(header, "data:image/") || !strings.HasSuffix(header, ";base64") {
			return image{}, invalid("图片数据格式错误")
		}
		data = content
	}
	if len(data) > base64.StdEncoding.EncodedLen(12<<20) {
		return image{}, invalid("图片超过大小上限")
	}
	b, err := base64.StdEncoding.DecodeString(data)
	if err != nil || len(b) == 0 {
		return image{}, invalid("图片解码失败")
	}
	typ := http.DetectContentType(b)
	if typ != "image/png" && typ != "image/jpeg" && typ != "image/webp" {
		return image{}, invalid("图片格式不受支持")
	}
	return image{mime: typ, data: b}, nil
}
